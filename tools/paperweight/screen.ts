/** The big screen: keeps the game, runs the bouts, and hangs up every fighter at the end. */
import { changes, type Ink } from '../../src/drawing/ink.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { cutOut, type Cutout } from './cutout.ts';
import { abandoned, blows, boutOn, canStart, FEWEST, here, initial, isWork, PACES, playerAt, recordOf, reduce, resting, TITLES, voters, waitingFor, winnerOf, type Config, type Corner, type Event, type Fighter, type State } from './game.ts';
import { TUNE } from './music.ts';
import { BELT_MS, blowAt, drawRing, LANDS, type Head, type Scene } from './ring.ts';
import { play } from './sound.ts';
import { clock, endTitle, PACE_TEXT, plan, readSettings, recordText, resultText, workText } from './text.ts';
import { choiceFor, readFromPhone, viewFor } from './wire.ts';

const SETTINGS_KEY = 'plokmin:paperweight';
const TICK_MS = 100;
/** The last seconds can be heard. */
const HURRY_S = 5;
/** How soon the second press has to follow to stop a game. */
const SURE_MS = 4000;

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  /** The time as the game knows it, which stands still while the lobby's host has the menu open. */
  let lost = 0;
  let stoppedAt: number | null = null;
  const time = () => (stoppedAt ?? Date.now()) - lost;
  let state = initial(readSettings(localStorage.getItem(SETTINGS_KEY)), time());

  function act(event: Event): void {
    const before = state;
    state = reduce(state, event, time());
    if (event.k !== 'tick' || state.turn !== before.turn) changed(before);
  }

  // ---------- Phones ----------

  /** What each phone was last told, so it only hears news. */
  const told = new Map<number, { view: string; turn: number }>();

  /** `again` is for a phone that has just connected and may know nothing. */
  function tellPhone(seat: number, again = false): void {
    const view = viewFor(state, seat);
    // The clock runs by itself on the phone, and what it wrote is already there.
    const key = JSON.stringify({ ...view, left: 0, mine: '' });
    const last = told.get(seat);
    if (!again && last?.view === key) return;
    told.set(seat, { view: key, turn: state.turn });
    phones.tell(seat, view);
    const tellInk = (which: 'mine' | Corner, ink: Ink) => {
      for (const piece of changes([], ink)) phones.tell(seat, { k: 'ink', turn: state.turn, which, ...piece });
    };
    if (again && view.k === 'draw') tellInk('mine', state.drafts[playerAt(state, seat)]!.ink);
    if (again || last?.turn !== state.turn) choiceFor(state, seat).forEach((ink, corner) => tellInk(corner as Corner, ink));
  }

  const phoneState = $('#phone-state');
  const phones = new Phones({
    storageKey: 'plokmin:paperweight:room',
    hash: 'draw',
    music: TUNE,
    seats: MOST_SEATS,
    keepSeats: true,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      act({ k: 'join', seat, name: playerName(seat) });
      tellPhone(seat, true);
    },
    left: (seat) => {
      told.delete(seat);
      const name = state.people[seat]?.name;
      act({ k: 'leave', seat });
      if (name && !resting(state)) toast(`${name} dropped out. Their phone will reconnect by itself.`);
    },
    game: (seat, data) => {
      const msg = readFromPhone(data);
      if (msg?.k === 'start') begin();
      else if (msg) act({ ...msg, seat });
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: (_players, options) => {
      const { config } = state;
      act({ k: 'config', change: { titles: TITLES.find((v) => v === options.titles) ?? config.titles, pace: PACES.find((v) => v === options.pace) ?? config.pace } });
      begin();
    },
    action: (id) => id === 'hurry' && act({ k: 'hurry' }),
    pause: (on) => {
      if (on) stoppedAt = Date.now();
      else if (stoppedAt !== null) {
        lost += Date.now() - stoppedAt;
        stoppedAt = null;
      }
      act({ k: 'tick' });
      // Phones count down by themselves, so theirs have to stop too.
      for (const seat of phones.taken) {
        const view = viewFor(state, seat);
        if ('left' in view) phones.tell(seat, on ? { ...view, left: null } : view);
      }
    },
  });
  const styles = getComputedStyle(stage);
  const colours = Array.from({ length: MOST_SEATS }, (_, seat) => styles.getPropertyValue(`--player-${seat + 1}`).trim());

  // After a reload the seats are still taken, so expect their phones back, and free the seats of those that don't come.
  for (let seat = 0; seat < MOST_SEATS; seat++) {
    if (!phones.isKept(seat)) continue;
    state = reduce(state, { k: 'join', seat, name: playerName(seat) }, time());
    state = reduce(state, { k: 'leave', seat }, time());
  }

  // ---------- The ring ----------

  const ring = $<HTMLCanvasElement>('#ring');
  new ResizeObserver(() => {
    const sharp = Math.min(devicePixelRatio, 2);
    ring.width = Math.round(ring.clientWidth * sharp);
    ring.height = Math.round(ring.clientHeight * sharp);
    if (ring.width) paintRing();
  }).observe(ring);
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  const cut = new WeakMap<Fighter, Cutout | null>();
  function cutoutOf(fighter: Fighter | null): Cutout | null {
    if (!fighter) return null;
    if (!cut.has(fighter)) cut.set(fighter, cutOut(fighter.ink));
    return cut.get(fighter)!;
  }

  /** Everybody who isn't in the ring, with a hand up once they have done what is asked. */
  function crowd(): Head[] {
    const working = isWork(state);
    const waiting = new Set(waitingFor(state));
    const seats = state.phase === 'bout' ? voters(state) : state.players.map((p) => p.seat);
    return seats.map((seat) => {
      const person = state.people[seat];
      return { name: person?.name ?? '', colour: colours[seat]!, up: working && !waiting.has(seat), gone: person?.gone !== null };
    });
  }
  function scene(): Scene {
    const bout = boutOn(state);
    return {
      beat: bout && state.beat,
      ms: time() - state.since,
      fighters: bout ? [cutoutOf(bout.corners[0]), cutoutOf(bout.corners[1])] : [null, null],
      blows: bout && state.beat === 'fight' ? blows(bout).map((b) => ({ ...b, name: state.people[b.seat]?.name ?? '', colour: colours[b.seat]! })) : [],
      winner: bout && winnerOf(bout),
      final: bout?.final ?? false,
      crowd: crowd(),
      calm: still.matches,
    };
  }
  /** What can be heard in this beat, and how much of it has been. */
  let heard = { turn: -1, count: 0 };
  function paintRing(): void {
    if (resting(state)) return;
    const s = scene();
    drawRing(ring, s);
    const cues: [number, () => void][] =
      s.beat === 'entrance' ? LANDS.flatMap((at, i): [number, () => void][] => (s.fighters[i] ? [[at, () => land(i)]] : []))
      : s.beat === 'fight' ? s.blows.map((_, n) => [blowAt(n), () => hit(n)])
      : s.beat === 'result' && s.final ? [[BELT_MS, () => play('belt')]]
      : [];
    if (heard.turn !== state.turn) heard = { turn: state.turn, count: 0 };
    while (heard.count < cues.length && s.ms >= cues[heard.count]![0]) cues[heard.count++]![1]();
  }
  const middle = $('#middle');
  const nameplates = [$('#name-0'), $('#name-1')];
  function land(corner: number): void {
    play('land');
    nameplates[corner]!.hidden = false;
  }
  function hit(n: number): void {
    play('punch', n);
    const landed = blows(boutOn(state)!).slice(0, n + 1);
    middle.textContent = [0, 1].map((c) => landed.filter((b) => b.corner === c).length).join('–');
  }
  function frame(): void {
    if (resting(state)) return void (running = false);
    if (!phones.paused) paintRing();
    requestAnimationFrame(frame);
  }
  let running = false;

  // ---------- Words over it ----------

  const timeText = $('#time');
  let lastSecond = 0;
  function showTime(): void {
    timeText.hidden = !isWork(state) || state.ends === null;
    if (timeText.hidden) return;
    const left = Math.max(0, state.ends! - time());
    timeText.textContent = clock(left);
    timeText.classList.toggle('is-short', left < 10_000);
    const second = Math.ceil(left / 1000);
    if (second !== lastSecond && second > 0 && second <= HURRY_S) play('hurry');
    lastSecond = second;
  }

  function showWork(): void {
    const on = state.phase === 'write' || state.phase === 'draw';
    $('#work').hidden = !on;
    if (!on) return;
    const { step, title, text } = workText(state);
    $('#work-step').textContent = step;
    $('#work-title').textContent = title;
    $('#work-text').textContent = text;
  }

  function showBout(): void {
    const bout = boutOn(state);
    $('#bout').hidden = !bout;
    middle.hidden = !bout || (state.beat !== 'fight' && state.beat !== 'vote');
    if (!bout) return nameplates.forEach((n) => (n.hidden = true));
    const over = state.beat === 'result' ? resultText(bout, state.players) : null;
    stage.dataset.beat = state.beat;
    const by = bout.title.by === null ? '' : `A title by ${state.players[bout.title.by]!.name}`;
    $('#bout-step').textContent = over ? `World champion of ${bout.title.words}` : `${bout.final ? 'The final, for the belt' : `Bout ${state.at + 1} of ${state.bouts.length}`} · World champion of`;
    $('#bout-title').textContent = over?.title ?? bout.title.words;
    $('#bout-detail').textContent = over?.detail ?? (state.beat === 'title' ? by : '');
    // In the entrance they appear as the fighters land.
    const shown = state.beat === 'vote' || state.beat === 'fight';
    nameplates.forEach((plate, corner) => {
      const fighter = bout.corners[corner];
      plate.textContent = fighter?.name ?? '';
      if (state.beat !== 'entrance') plate.hidden = !shown || !fighter;
    });
    if (state.beat === 'vote') {
      const all = voters(state).length;
      middle.textContent = `${all - waitingFor(state).length} of ${all} voted`;
    }
    // The blows count it up from here.
    if (state.beat === 'fight' && heard.turn !== state.turn) middle.textContent = '0–0';
    middle.classList.toggle('is-score', state.beat === 'fight');
  }

  function showCrew(): void {
    const on = isWork(state);
    $('#crew').replaceChildren(...(on ? crowd().map(({ name, up, gone }) => h('li', { className: up ? 'is-done' : '' }, `${name}: ${up ? 'ready' : gone ? 'reconnecting' : 'not yet'}`)) : []));
  }

  // ---------- The end ----------

  function portrait(fighter: Fighter): HTMLElement {
    const c = cutoutOf(fighter);
    const box = h('span', { className: 'portrait', role: 'img', ariaLabel: fighter.name });
    if (c) box.append(c.picture);
    return box;
  }
  function showEnd(): void {
    const on = state.phase === 'end';
    const box = $('#end');
    if (on && box.hidden) {
      const { champions, players, bouts } = state;
      const final = bouts.at(-1);
      const all = state.drawn.flat().filter((f) => f !== null);
      const best = champions.flatMap((p) => (final?.corners.find((f) => f?.by === p) ? [final.corners.find((f) => f?.by === p)!] : []));
      $('#end-title').textContent = endTitle(champions.map((p) => players[p]!.name));
      $('#champions').replaceChildren(
        ...best.map((f) => h('figure', { dataset: { player: String(players[f.by]!.seat + 1) } }, portrait(f), h('figcaption', {}, h('strong', {}, f.name), h('span', {}, `by ${players[f.by]!.name}`)))),
      );
      $('#card').replaceChildren(
        ...all.filter((f) => !best.includes(f)).map((f) => h('li', { dataset: { player: String(players[f.by]!.seat + 1) } }, portrait(f), h('strong', {}, f.name), h('span', {}, `${players[f.by]!.name} · ${recordText(recordOf(state, f))}`))),
      );
      play('cheer');
    }
    box.hidden = !on;
    $<HTMLButtonElement>('#again').disabled = !canStart(state);
  }

  // ---------- Between games ----------

  function showPanel(): void {
    $('#panel').hidden = state.phase !== 'idle';
    $<HTMLSelectElement>('#titles').value = state.config.titles;
    $<HTMLSelectElement>('#pace').value = state.config.pace;
    const { title, text } = plan(state);
    $('#panel-title').textContent = title;
    $('#panel-text').textContent = text;
    $<HTMLButtonElement>('#start').disabled = !canStart(state);
    $('#joined').replaceChildren(
      ...state.people.flatMap((p, seat) => (p ? [h('li', { className: p.gone === null ? '' : 'is-gone', dataset: { player: String(seat + 1) } }, p.name)] : [])),
    );
  }

  function changed(before: State): void {
    const { phase, turn, beat } = state;
    if (turn !== before.turn) {
      const bout = boutOn(state);
      if (phase === 'write' || phase === 'draw') play('step');
      else if (bout && beat === 'title') play('bell');
      else if (bout && beat === 'result') {
        play('cheer');
        if (winnerOf(bout) !== null && !bout.corners.includes(null)) play('crumple');
      }
    } else if (isWork(state) && waitingFor(state).length < waitingFor(before).length) play('in');
    stage.dataset.phase = phase;
    $('#stop').hidden = phase === 'idle';
    ring.hidden = resting(state);
    const n = here(state).length;
    phoneState.textContent = ['No phones yet', '1 phone connected'][n] ?? `${n} phones connected`;
    phoneState.classList.toggle('badge-accent', n > 0);
    showPanel();
    showWork();
    showBout();
    showTime();
    showCrew();
    showEnd();
    for (const seat of phones.taken) tellPhone(seat);
    phones.report(!resting(state), state.champions.map((p) => state.players[p]!.seat));
    if (!running && !resting(state)) {
      running = true;
      requestAnimationFrame(frame);
    }
  }

  // ---------- Commands ----------

  let stopAsked = 0;
  /** There the host starts the games. */
  const inLobby = () => document.documentElement.dataset.lobby !== undefined;
  /** On a button, Enter and Space press that button. */
  const onButton = () => !!document.activeElement?.closest('button, a');
  function begin(): void {
    if (canStart(state)) act({ k: 'start', seed: crypto.getRandomValues(new Int32Array(1))[0]! });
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

  installPalette(
    [
      { id: 'start', title: 'Start the game', enabled: () => resting(state) && !inLobby(), run: () => {
        unlockSound();
        if (!canStart(state)) throw new Error(`It takes ${FEWEST}: two to draw, and one to judge`);
        begin();
      } },
      { id: 'stop', title: 'Stop, and back to the setup', enabled: () => state.phase !== 'idle', run: () => {
        // Everyone's drawings go with it, so one stray key isn't enough.
        const sure = state.phase === 'end' || Date.now() - stopAsked < SURE_MS;
        stopAsked = sure ? 0 : Date.now();
        if (!sure) return 'Once more to stop. Tonight’s fighters will be gone.';
        act({ k: 'stop' });
      } },
      { id: 'hurry', title: 'Don’t wait any longer: go on with whatever there is', enabled: () => !resting(state), run: () => act({ k: 'hurry' }) },
      choice('titles', 'Who comes up with the titles', TITLES),
      choice('pace', 'How long everyone gets', PACES),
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
  $('#pace').replaceChildren(...PACES.map((p) => h('option', { value: p }, PACE_TEXT[p])));
  void document.fonts.load('40px "League Gothic"');

  setInterval(() => {
    if (phones.paused) return;
    act({ k: 'tick' });
    showTime();
    for (const seat of abandoned(state)) {
      phones.release(seat);
      act({ k: 'free', seat });
    }
  }, TICK_MS);
  changed(state);
}
