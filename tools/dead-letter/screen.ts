/** The big screen: keeps the game, moves the planchette, and shows what came of it. */
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import type { Command } from '../../src/shared/commands.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { Sharpness } from '../../src/shared/sharpness.ts';
import { FEEL } from './board.ts';
import { comSitter, Sitter } from './com.ts';
import { feelText, loadFeel, resetFeel, setFeel, SLIDERS } from './feel.ts';
import { abandoned, canStart, FEWEST, fingerOf, here, initial, isRight, nameOf, PACES, reduce, resting, REVEAL, ROUNDS, shownAt, spelling, telling, unrest, winners, type Config, type Event, type State } from './game.ts';
import { TUNE } from './music.ts';
import { mountPhone, type Tape } from './phone.ts';
import { Desk, type Scene } from './scene.ts';
import { play, scrape } from './sound.ts';
import { say, stampParts, type StampParts } from './stamp.ts';
import { frameAt } from './table.ts';
import { claimText, clock, list, notice, PACE_TEXT, plan, points } from './text.ts';
import { moveOf, readFromPhone, viewFor, type FromPhone } from './wire.ts';

const SETTINGS_KEY = 'plokmin:dead-letter';
/** While nothing is drawn, such as in a tab at the back. */
const TICK_MS = 100;
/** How often phones hear where the planchette is. */
const MOVE_MS = 33;
const HURRY_S = 5;
/** How soon the second press has to follow to stop a game. */
const SURE_MS = 4000;
const COMPANY = ['Agnes', 'Ambrose', 'Mabel', 'Otto'];

function readSettings(stored: string | null): Config {
  let all: Partial<Config> = {};
  try {
    all = (JSON.parse(stored ?? '{}') ?? {}) as Partial<Config>;
  } catch {
    // Somebody else's, or none yet.
  }
  return { rounds: ROUNDS.find((r) => r === all.rounds) ?? '5', pace: PACES.find((p) => p === all.pace) ?? 'normal' };
}

export function startScreen(): void {
  $('#screen').hidden = false;
  loadFeel();
  const stage = $('.stage');
  const room = $('.room');
  /** The time as the game knows it, which stands still while the lobby's host has the menu open. */
  let lost = 0;
  let stoppedAt: number | null = null;
  const time = () => (stoppedAt ?? performance.now()) - lost;
  let state = initial(readSettings(localStorage.getItem(SETTINGS_KEY)), time());
  /** Somebody playing with computers, on this device. Phones that join meanwhile wait for the end. */
  let solo: { hand: ReturnType<typeof mountPhone>; coms: Sitter[] } | null = null;

  function act(event: Event): void {
    const before = state;
    state = reduce(state, event, time());
    const letGo = state.off !== before.off || (before.off !== null && before.now < before.off.until && state.now >= before.off.until);
    if (event.k === 'finger') return;
    if (event.k !== 'tick' || state.turn !== before.turn || letGo) changed(before);
  }

  // ---------- Phones ----------

  /** What each phone was last told, so it only hears news. */
  const told = new Map<Seat, string>();
  /** The newest word of each finger: older ones can still be on their way. */
  const newest = new Map<Seat, number>();
  function tellPhone(seat: Seat): void {
    const view = viewFor(state, seat);
    const key = JSON.stringify({ ...view, left: 0 });
    if (told.get(seat) === key) return;
    told.set(seat, key);
    if (solo) solo.hand.hear(view);
    else phones.tell(seat, view);
  }
  function hear(seat: Seat, msg: FromPhone): void {
    switch (msg.k) {
      case 'finger':
      case 'lift':
        if (msg.n <= (newest.get(seat) ?? -1)) return;
        newest.set(seat, msg.n);
        return act({ k: 'finger', seat, at: msg.k === 'lift' ? null : { x: msg.x, y: msg.y } });
      case 'start':
        return void (resting(state) && begin());
      default:
        return act({ ...msg, seat });
    }
  }

  const phoneState = $('#phone-state');
  const phones = new Phones({
    storageKey: 'plokmin:dead-letter:room',
    hash: 'sitter',
    music: TUNE,
    seats: MOST_SEATS,
    keepSeats: true,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      told.delete(seat);
      newest.delete(seat);
      if (solo) return;
      act({ k: 'join', seat, name: playerName(seat) });
      tellPhone(seat);
    },
    left: (seat) => {
      if (solo) return;
      const name = state.people[seat]?.name;
      act({ k: 'leave', seat });
      if (name && !resting(state)) toast(`${name} dropped out. Their phone will reconnect by itself.`);
    },
    game: (seat, data) => {
      const msg = solo ? null : readFromPhone(data);
      if (msg && (msg.k !== 'claim' || phones.isCom(seat))) hear(seat, msg);
    },
    com: comSitter(() => state),
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: (_players, options) => {
      const { config } = state;
      act({ k: 'config', change: { rounds: ROUNDS.find((v) => v === options.rounds) ?? config.rounds, pace: PACES.find((v) => v === options.pace) ?? config.pace } });
      begin();
    },
    action: (id) => id === 'hurry' && act({ k: 'hurry' }),
    pause: (on) => {
      if (on) stoppedAt = performance.now();
      else if (stoppedAt !== null) {
        lost += performance.now() - stoppedAt;
        stoppedAt = null;
      }
      // Phones count down by themselves, so theirs have to stop too.
      for (const seat of phones.taken) {
        const view = viewFor(state, seat);
        if (view.k === 'table') phones.tell(seat, on ? { ...view, left: null } : view);
      }
    },
  });
  const styles = getComputedStyle(stage);
  const colours = Array.from({ length: MOST_SEATS }, (_, seat) => styles.getPropertyValue(`--player-${seat + 1}`).trim());

  /** Everybody with a phone, as they are now. After a reload the seats are still taken, so their phones are expected back. */
  function seatPhones(): void {
    for (let seat = 0; seat < MOST_SEATS; seat++) {
      if (!phones.isKept(seat)) continue;
      state = reduce(state, { k: 'join', seat, name: playerName(seat) }, time());
      if (!phones.taken.includes(seat)) state = reduce(state, { k: 'leave', seat }, time());
    }
  }

  // ---------- Alone ----------

  function sitAlone(): void {
    if (solo) return;
    told.clear();
    newest.clear();
    const hand = mountPhone($('#hand'), (msg) => (hear(0, msg), true), () => {
      if (state.now - state.since < REVEAL.tape) return null;
      return showing();
    });
    solo = { hand, coms: COMPANY.map(() => new Sitter('normal')) };
    state = { ...initial(state.config, time()), asked: state.asked };
    ['You', ...COMPANY].forEach((name, seat) => (state = reduce(state, { k: 'join', seat, name }, time())));
    $('#hand').hidden = false;
    room.dataset.alone = '';
  }
  function getUp(): void {
    if (!solo) return;
    solo.hand.stop();
    solo = null;
    told.clear();
    newest.clear();
    $('#hand').hidden = true;
    delete room.dataset.alone;
    state = { ...initial(state.config, time()), asked: state.asked };
    seatPhones();
  }

  // ---------- The picture ----------

  const scene = $<HTMLCanvasElement>('#scene');
  const desk = new Desk(scene);
  const sharp = new Sharpness();
  function resize(): void {
    const ratio = sharp.ratio();
    scene.width = Math.round(scene.clientWidth * ratio);
    scene.height = Math.round(scene.clientHeight * ratio);
  }
  new ResizeObserver(() => {
    resize();
    paint();
  }).observe(scene);
  void document.fonts.load('900 27px "Besley Variable"').then(() => (desk.refresh(), paint()));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const rub = scrape();

  /** The letter that says the most, and who did what to it. */
  function showing(): Tape | null {
    const w = state.word;
    const slot = w && state.phase === 'reveal' ? telling(w) : null;
    const frames = slot === null ? null : w!.tape[slot];
    return frames?.length ? { frames, truth: w!.truth[slot!]!, got: w!.got[slot!]!, who: w!.circle.map((seat) => ({ name: nameOf(state, seat), colour: colours[seat]!, fake: w!.fakes.includes(seat) })) } : null;
  }
  function paint(): void {
    const w = state.word;
    const age = state.now - state.since;
    const shown = state.phase === 'reveal' && age >= REVEAL.tape ? showing() : null;
    const frame = shown && frameAt(shown.frames, age - REVEAL.tape);
    const s: Scene = {
      letters: w && (spelling(state) || state.phase === 'reveal') ? w.letters : null,
      at: state.phase === 'reveal' ? { x: 0, y: 0 } : shownAt(state),
      rest: state.phase === 'slide' ? Math.min(1, state.glide.rest / FEEL.rest) : 0,
      unrest: unrest(state),
      // Between letters nobody has to hold on, but the hands stay.
      hands: spelling(state) ? w!.circle.map((seat) => ({ colour: colours[seat]!, on: state.phase === 'stamp' || fingerOf(state, seat) ? 1 : 0 })) : [],
      threads: frame ? { ...shown, frame } : null,
      calm: still.matches,
      t: state.now,
    };
    desk.draw(s);
  }

  let lastMove = 0;
  let quiet = true;
  function frame(): void {
    requestAnimationFrame(frame);
    if (phones.paused || resting(state)) {
      if (!quiet) rub(260, 0);
      quiet = true;
      return;
    }
    quiet = false;
    if (solo) solo.coms.forEach((com, i) => com.think(state, i + 1).forEach((msg) => hear(i + 1, msg)));
    act({ k: 'tick' });
    if (sharp.keepUp()) resize();
    paint();
    const speed = state.phase === 'slide' ? Math.hypot(state.glide.v.x, state.glide.v.y) : 0;
    rub(speed, unrest(state));
    everyFrame();
    if (!spelling(state) || state.now - lastMove < MOVE_MS) return;
    lastMove = state.now;
    const move = moveOf(state);
    if (solo) solo.hand.hear(move);
    else for (const seat of phones.taken) phones.tell(seat, move, 'fast');
  }

  // ---------- Words and stamps over it ----------

  const people = new Map<Seat, StampParts & { seals: HTMLElement }>();
  function showPeople(): void {
    const seats = state.phase === 'end' ? here(state) : (state.word?.circle ?? []);
    const ul = $('#people');
    ul.hidden = state.phase === 'idle';
    if (ul.dataset.seats !== seats.join()) {
      ul.dataset.seats = seats.join();
      people.clear();
      for (const seat of seats) {
        const seals = h('span', { className: 'seals' });
        const parts = stampParts(seat, 'li');
        parts.el.append(seals);
        people.set(seat, { ...parts, seals });
      }
      ul.replaceChildren(...[...people.values()].map((p) => p.el));
    }
    const best = state.phase === 'end' ? winners(state) : [];
    const unmasked = state.phase === 'reveal' && state.now - state.since >= REVEAL.who;
    for (const [seat, { el, name, note, mark, seals }] of people) {
      const person = state.people[seat];
      say(name, nameOf(state, seat));
      el.classList.toggle('is-gone', person?.gone !== null);
      const off = state.off?.seat === seat && state.now < state.off.until;
      const fake = unmasked && state.word!.fakes.includes(seat);
      const voted = state.phase === 'accuse' && state.votes[seat] !== undefined;
      say(mark, fake ? 'Fake' : off ? 'Hands off' : voted ? 'Voted' : best.includes(seat) ? 'First class' : '');
      const claim = state.phase === 'accuse' ? state.claims[seat] : undefined;
      const gain = state.gains[seat] ?? 0;
      say(note, claim ? claimText(claim) : unmasked ? `${gain ? `+${gain}` : 'Nothing'}, now ${person?.points ?? 0}` : state.phase === 'end' ? points(person?.points ?? 0) : state.phase === 'accuse' ? '' : spelling(state) && state.round ? points(person?.points ?? 0) : '');
      const from = unmasked ? Object.entries(state.votes).flatMap(([who, on]) => (on === seat ? [who] : [])) : [];
      if (seals.childElementCount !== from.length) seals.replaceChildren(...from.map((who, i) => h('span', { className: 'seal', dataset: { player: String(Number(who) + 1) }, style: `animation-delay: ${i * 90}ms` })));
    }
  }

  const word = $('#word');
  function showLetter(): void {
    const w = state.word;
    const box = $('#letter');
    box.hidden = !w || resting(state);
    if (!w || box.hidden) return;
    say($('#step'), `Word ${state.round + 1} of ${state.config.rounds}`);
    say($('#ask'), w.ask);
    const over = state.phase === 'reveal';
    const key = `${state.round} ${w.got} ${over} ${state.phase === 'slide'}`;
    if (word.dataset.key !== key) {
      const before = Number(word.dataset.length ?? 0);
      word.dataset.key = key;
      word.dataset.length = String(w.got.length);
      word.ariaLabel = w.got || 'Nothing yet';
      if (word.childElementCount !== w.truth.length || before > w.got.length) word.replaceChildren(...[...w.truth].map(() => h('span', { className: 'slot' })));
      [...word.children].forEach((slot, i) => {
        const c = w.got[i];
        slot.classList.toggle('is-now', state.phase === 'slide' && i === w.got.length);
        if (c && !slot.firstChild) slot.append(h('b', {}, c));
        if (over && c !== w.truth[i] && !slot.classList.contains('is-wrong')) {
          slot.classList.add('is-wrong');
          slot.append(h('i', {}, w.truth[i]!));
        }
      });
    }
    const { title, text } = notice(state, REVEAL.who);
    say($('#notice'), title);
    say($('#detail'), text);
    box.dataset.tone = (state.off && state.now < state.off.until) || (over && !isRight(w)) ? 'alarm' : 'plain';
  }

  const timeText = $('#time');
  let lastSecond = 0;
  let unmasked = false;
  /** What follows the clock rather than a step. */
  function everyFrame(): void {
    const left = state.phase === 'accuse' && state.ends !== null ? state.ends - state.now : null;
    say(timeText, left === null ? '' : clock(left));
    timeText.classList.toggle('is-short', left !== null && left < 10_000);
    const second = left === null ? 0 : Math.ceil(left / 1000);
    if (second !== lastSecond && second > 0 && second <= HURRY_S) play('hurry');
    lastSecond = second;
    const now = state.phase === 'reveal' && state.now - state.since >= REVEAL.who;
    if (now && !unmasked) {
      play('who');
      showPeople();
      showLetter();
    }
    unmasked = now;
  }

  function showPanel(): void {
    $('#panel').hidden = state.phase !== 'idle' || solo !== null;
    $<HTMLSelectElement>('#rounds').value = state.config.rounds;
    $<HTMLSelectElement>('#pace').value = state.config.pace;
    const { title, text } = plan(state);
    $('#panel-title').textContent = title;
    $('#panel-text').textContent = text;
    $<HTMLButtonElement>('#start').disabled = !canStart(state);
    $('#joined').replaceChildren(...state.people.flatMap((p, seat) => (p ? [h('li', { className: p.gone === null ? '' : 'is-gone', dataset: { player: String(seat + 1) } }, p.name)] : [])));
  }

  function changed(before: State): void {
    const { phase, turn } = state;
    if (turn !== before.turn) {
      if (phase === 'touch') play('paper');
      else if (phase === 'stamp') play('stamp');
      else if (phase === 'accuse') play('bell');
      else if (phase === 'reveal') play(isRight(state.word!) ? 'right' : 'wrong');
      else if (phase === 'end') play('end');
    } else if (state.off && state.off !== before.off) play('off');
    else if (Object.keys(state.votes).length > Object.keys(before.votes).length) play('vote');
    stage.dataset.phase = phase;
    $('#stop').hidden = phase === 'idle' && !solo;
    const n = phones.taken.length;
    phoneState.textContent = ['No phones yet', '1 phone connected'][n] ?? `${n} phones connected`;
    phoneState.classList.toggle('badge-accent', n > 0);
    showPanel();
    showPeople();
    showLetter();
    const end = $('#end-title');
    end.hidden = $('.end-buttons').hidden = phase !== 'end';
    if (phase === 'end') end.textContent = winners(state).length ? `${list(winners(state).map((seat) => nameOf(state, seat)))} won` : 'The spirits won';
    for (const seat of solo ? [0] : phones.taken) tellPhone(seat);
    if (resting(state)) paint();
    phones.report(!resting(state), phase === 'end' ? winners(state) : [], state.people.map((p) => p?.points ?? 0));
  }

  // ---------- Commands ----------

  let stopAsked = 0;
  /** There the host starts the games. */
  const inLobby = () => phones.inLobby;
  /** On a button, Enter and Space press that button. */
  const onButton = () => !!document.activeElement?.closest('button, a, summary, input, select');
  function begin(): void {
    const real = solo ? 1 : phones.taken.filter((seat) => !phones.isCom(seat)).length;
    if (canStart(state)) act({ k: 'start', seed: crypto.getRandomValues(new Int32Array(1))[0]!, alone: real < 2 });
  }
  function choice<K extends keyof Config>(key: K, title: string, options: readonly Config[K][]) {
    return {
      id: key,
      title,
      args: `<${options.join(' | ')}>`,
      enabled: () => resting(state),
      run: (a: string) => {
        const value = options.find((o) => o === a.toLowerCase());
        if (value === undefined) throw new Error(`Choose ${options.join(', ')}`);
        act({ k: 'config', change: { [key]: value } });
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.config));
      },
    };
  }
  /** What the phone's page can do, for the one in the hand of somebody alone. */
  const inHand = (id: string): Command | undefined => solo?.hand.commands.find((c) => c.id === id);
  const handCommand = (id: string, title: string, args: string): Command => ({ id, title, args, enabled: (...context) => inHand(id)?.enabled?.(...context) ?? false, run: (...given) => inHand(id)?.run(...given) });

  installPalette(
    [
      { id: 'start', title: 'Start the game', enabled: () => resting(state) && !inLobby(), run: () => {
        unlockSound();
        if (!canStart(state)) throw new Error(`It takes ${FEWEST}: a fake, and two who aren’t. Or practise alone.`);
        begin();
      } },
      { id: 'alone', title: 'Practise alone, with four computers', enabled: () => resting(state) && !inLobby(), run: () => {
        unlockSound();
        sitAlone();
        begin();
      } },
      { id: 'stop', title: 'Stop, and back to the setup', enabled: () => state.phase !== 'idle' || solo !== null, run: () => {
        // One stray key isn't enough to end everybody's evening.
        const sure = solo !== null || state.phase === 'end' || Date.now() - stopAsked < SURE_MS;
        stopAsked = sure ? 0 : Date.now();
        if (!sure) return 'Once more to stop';
        act({ k: 'stop' });
        getUp();
        changed(state);
      } },
      { id: 'hurry', title: 'Don’t wait any longer: go on with whatever there is', enabled: () => !resting(state), run: () => act({ k: 'hurry' }) },
      choice('rounds', 'How many words', ROUNDS),
      choice('pace', 'How long you can argue', PACES),
      handCommand('let-go', 'Make somebody let go for three seconds', '<name>'),
      handCommand('vote', 'Say who was pushing', '<name | nobody>'),
      { id: 'feel', title: 'Tune the feel of the planchette', args: `<${SLIDERS.map((s) => s.id).join(' | ')}> <number>`, run: (a) => {
        const [id, value] = a.split(/\s+/);
        const slider = SLIDERS.find((s) => s.id === id);
        if (!slider || !value || !(Number(value) >= slider.min && Number(value) <= slider.max)) throw new Error(slider ? `From ${slider.min} to ${slider.max}` : `Choose ${SLIDERS.map((s) => s.id).join(', ')}, and a number`);
        setFeel(slider.id, Number(value));
        showSliders();
        return `${slider.name}: ${value}`;
      } },
      { id: 'copy-feel', title: 'Copy the numbers of the feel', run: async () => {
        await navigator.clipboard.writeText(feelText());
        return 'Copied. Paste them into the chat.';
      } },
      { id: 'reset-feel', title: 'The usual feel again', run: () => {
        resetFeel();
        showSliders();
        return 'Back to normal';
      } },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that lets a phone join', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on a phone.';
      } },
    ],
    {
      when: (c) => c === (resting(state) ? 'resting' : 'playing') && !onButton(),
      keymap: [
        { key: 'enter', run: 'start', when: 'resting' },
        { key: 'right', run: 'hurry', when: 'playing' },
        { key: 'escape', run: 'stop' },
      ],
    },
  );
  $('#rounds').replaceChildren(...ROUNDS.map((r) => h('option', { value: r }, r)));
  $('#pace').replaceChildren(...PACES.map((p) => h('option', { value: p }, PACE_TEXT[p])));

  function showSliders(): void {
    $('#sliders').replaceChildren(
      ...SLIDERS.map(({ id, name, min, max, step }) => {
        const out = h('output', {}, String(FEEL[id]));
        const input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
        input.value = String(FEEL[id]);
        input.addEventListener('input', () => {
          setFeel(id, Number(input.value));
          out.textContent = input.value;
        });
        return h('label', {}, h('span', {}, name), input, out);
      }),
    );
  }
  showSliders();

  setInterval(() => {
    if (phones.paused) return;
    if (resting(state) || document.hidden) act({ k: 'tick' });
    for (const seat of solo ? [] : abandoned(state)) {
      phones.release(seat);
      act({ k: 'free', seat });
    }
  }, TICK_MS);
  seatPhones();
  changed(state);
  requestAnimationFrame(frame);
}
