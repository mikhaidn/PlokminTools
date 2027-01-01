/** The big screen: keeps the game, shows how far everyone is, and turns the pages of the reveal. */
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { abandoned, allRounds, canStart, favourite, gotThrough, here, holder, initial, lastRound, lineIsOver, PACES, presenter, reduce, STARTS, waitingFor, WAYS, wordsAt, type Config, type Event, type Page, type Player, type State } from './game.ts';
import { changes, type Ink } from '../../src/drawing/ink.ts';
import { TUNE } from './music.ts';
import { mountPad } from './pad.ts';
import { fit, paint, replay } from '../../src/drawing/paint.ts';
import { buzz, play } from './sound.ts';
import { caption, clock, PACE_TEXT, plan, progress, readSettings, STAMP_TEXT, stepTitle, turnText } from './text.ts';
import { givenInk, readFromPhone, taskFor, viewFor, type FromPhone } from './wire.ts';

const SETTINGS_KEY = 'plokmin:crossed-lines';
const TICK_MS = 200;
/** The last seconds can be heard. */
const HURRY_S = 5;
/** How soon the second press has to follow to stop a game. */
const SURE_MS = 4000;
const PEOPLE = [2, 3, 4, 5, 6, 7, 8];

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY), handheld);
  /** The time as the game knows it, which stands still while the lobby's host has the menu open. */
  let lost = 0;
  let stoppedAt: number | null = null;
  const time = () => (stoppedAt ?? Date.now()) - lost;
  let state = initial(settings.config, time());
  const around = () => state.config.way === 'around';
  const names = () => state.players.map((p) => p.name);

  function act(event: Event): void {
    const before = state;
    state = reduce(state, event, time());
    if (event.k !== 'tick' || state.turn !== before.turn) changed(before);
  }

  // ---------- Phones ----------

  /** What each phone was last told, so it only hears news. */
  const told = new Map<number, { view: string; turn: number }>();
  const playerAt = (seat: number) => state.players.findIndex((p) => p.seat === seat);

  function tellInk(seat: number, which: 'given' | 'mine', ink: Ink): void {
    for (const piece of changes([], ink)) phones.tell(seat, { k: 'ink', turn: state.turn, which, ...piece });
  }
  /** `again` is for a phone that has just connected and may know nothing. */
  function tellPhone(seat: number, again = false): void {
    const view = viewFor(state, seat);
    // The clock runs by itself on the phone, and what it wrote is already there.
    const key = JSON.stringify({ ...view, left: 0, mine: '' });
    const last = told.get(seat);
    if (!again && last?.view === key) return;
    told.set(seat, { view: key, turn: state.turn });
    phones.tell(seat, view);
    if (view.k !== 'task' || (!again && last?.turn === state.turn)) return;
    const player = playerAt(seat);
    tellInk(seat, 'given', givenInk(state, player));
    if (again) tellInk(seat, 'mine', state.drafts[player]!.ink);
  }

  const phoneState = $('#phone-state');
  const phones = new Phones({
    storageKey: 'plokmin:crossed-lines:room',
    hash: 'play',
    music: TUNE,
    seats: MOST_SEATS,
    keepSeats: true,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      // Somebody scanned the code, so they aren't passing one phone around after all.
      if (around() && state.phase === 'idle') act({ k: 'config', change: { way: 'each' } });
      act({ k: 'join', seat, name: playerName(seat) });
      tellPhone(seat, true);
    },
    left: (seat) => {
      told.delete(seat);
      const player = playerAt(seat);
      act({ k: 'leave', seat });
      if (player >= 0 && state.phase === 'play' && !around()) toast(`${names()[player]} dropped out. Their phone will reconnect by itself.`);
    },
    game: (seat, data) => {
      const msg = readFromPhone(data);
      if (msg) heard(seat, msg);
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: (_players, options) => {
      const { config } = state;
      act({ k: 'config', change: { way: 'each', start: STARTS.find((v) => v === options.first) ?? config.start, pace: PACES.find((v) => v === options.pace) ?? config.pace } });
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
        if (view.k === 'task') phones.tell(seat, on ? { ...view, left: null } : view);
      }
    },
  });

  // After a reload the seats are still taken, so expect their phones back, and free the seats of those that don't come.
  for (let seat = 0; seat < MOST_SEATS; seat++) {
    if (!phones.isKept(seat)) continue;
    state = reduce(state, { k: 'join', seat, name: playerName(seat) }, time());
    state = reduce(state, { k: 'leave', seat }, time());
  }

  function heard(seat: number, msg: FromPhone): void {
    if (around()) return;
    if (msg.k === 'start') return begin();
    const player = playerAt(seat);
    if (player < 0) return;
    if (msg.k === 'next') {
      const turner = presenter(state);
      if (turner === null || turner === player) act(msg);
    } else act({ ...msg, player });
  }

  // ---------- One phone that goes around ----------

  const desk = $('#desk');
  const cover = $('#cover');
  const pad = mountPad($('#desk-pad'), (msg) => {
    if (msg.k === 'ink' || msg.k === 'words' || msg.k === 'done') act({ ...msg, player: holder(state, 0) });
    return true;
  });
  /** The turn whose player has said they're holding the phone. */
  let uncovered = 0;
  function showDesk(): void {
    const active = around() && state.phase === 'play';
    const player = holder(state, 0);
    // Whoever draws their own words is still holding it.
    if (active && state.step && uncovered === state.turn - 1 && player === holder(state, 0, state.step - 1)) uncovered = state.turn;
    const covered = state.turn !== uncovered;
    desk.hidden = !active;
    stage.toggleAttribute('data-desk', active && !covered);
    if (!active) return pad.hide();
    cover.hidden = !covered;
    const { name, seat } = state.players[player]!;
    cover.dataset.player = String(seat + 1);
    $('#cover-title').textContent = state.step ? `Pass it to ${name}` : `${state.past.length ? `Round ${state.past.length + 1}: ` : ''}${name} starts`;
    $('#cover-text').textContent = state.step ? 'No peeking, everyone else.' : 'Everyone else, look away.';
    if (covered) return pad.hide();
    pad.show(taskFor(state, player)!);
  }
  function uncover(): void {
    uncovered = state.turn;
    showDesk();
    for (const piece of changes([], givenInk(state, holder(state, 0)))) pad.ink({ k: 'ink', turn: state.turn, which: 'given', ...piece });
  }

  // ---------- Everyone at work ----------

  const timeText = $('#time');
  const cordClock = $('#cord-clock');
  let length = 0;
  let lastSecond = 0;
  function showTime(): void {
    if (state.phase !== 'play' || state.ends === null) return;
    const left = Math.max(0, state.ends - time());
    timeText.textContent = clock(left);
    timeText.classList.toggle('is-short', left < 10_000);
    cordClock.style.setProperty('--left', String(Math.min(1, left / length)));
    const second = Math.ceil(left / 1000);
    if (second !== lastSecond && second > 0 && second <= HURRY_S) play('hurry');
    lastSecond = second;
  }

  function showWork(): void {
    const working = state.phase === 'play' && !around();
    $('#work').hidden = !working;
    if (!working) return;
    $('#work-title').textContent = stepTitle(state);
    $('#work-step').textContent = progress(state, 'Page', state.step, state.steps);
    timeText.hidden = cordClock.hidden = state.ends === null;
    const waiting = new Set(waitingFor(state));
    $('#crew').replaceChildren(
      ...state.players.map(({ seat, name }, p) => {
        const gone = state.people[seat]?.gone !== null;
        const done = !waiting.has(p);
        return h('li', { className: `crew-slip${done ? ' is-done' : ''}${gone ? ' is-gone' : ''}`, dataset: { player: String(seat + 1) } }, h('strong', {}, name), h('span', {}, done ? 'Passed on' : gone ? 'Reconnecting…' : 'Still at it'));
      }),
    );
    showTime();
  }

  // ---------- The reveal ----------

  /** Built for this line; pages are added as they turn. */
  let strip: { game: number; line: number; pages: number } | null = null;
  let game = 0;
  const stripBox = $('#strip');

  function slip(page: Page, at: number, animate: boolean, players: readonly Player[] = state.players): HTMLElement {
    const stamps = h('div', { className: 'marks' });
    const seat = page.by === null ? null : players[page.by]!.seat;
    const body = 'ink' in page ? h('canvas', { className: 'paper', role: 'img', ariaLabel: `A drawing by ${players[page.by!]!.name}` }) : h('p', { className: 'hand' }, page.words);
    if (body instanceof HTMLCanvasElement && 'ink' in page) {
      const { ink } = page;
      if (animate) replay(body, ink);
      else fit(body, () => paint(body, ink));
    }
    return h('figure', { className: `slip ${'ink' in page ? 'is-drawing' : 'is-words'}`, dataset: seat === null ? {} : { player: String(seat + 1) } }, h('figcaption', {}, caption(page, at, players.map((p) => p.name))), body, stamps);
  }
  function mark(on: HTMLElement, page: Page, players: readonly Player[] = state.players): number {
    const box = on.querySelector('.marks')!;
    const all = Object.entries(page.stamps);
    const added = all.length - box.childElementCount;
    box.replaceChildren(...all.map(([p, s]) => h('span', { className: 'mark', dataset: { stamp: s }, title: players[Number(p)]?.name ?? '' }, STAMP_TEXT[s])));
    return added;
  }

  function showReveal(): void {
    const on = state.phase === 'reveal';
    $('#reveal').hidden = !on;
    if (!on) return void (strip = null);
    const { line, page } = state.showing;
    const pages = state.lines[line]!;
    const starter = state.players[line]!;
    if (strip?.game !== game || strip.line !== line) {
      stripBox.replaceChildren();
      stripBox.dataset.player = String(starter.seat + 1);
      strip = { game, line, pages: 0 };
      $('#reveal-title').textContent = around() ? 'Here’s how it went' : `${starter.name}’s line`;
      $('#reveal-count').textContent = progress(state, 'Line', line, state.lines.length);
    }
    for (; strip.pages <= page; strip.pages++) {
      if (strip.pages) stripBox.append(h('i', { className: 'cord', ariaHidden: 'true' }));
      const added = slip(pages[strip.pages]!, strip.pages, true);
      stripBox.append(added);
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      added.scrollIntoView({ behavior: still ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
      play('page');
    }
    if (mark(stripBox.querySelectorAll<HTMLElement>('.slip')[page]!, pages[page]!) > 0) play('stamp');
    const over = lineIsOver(state);
    const verdict = $('#verdict');
    const through = gotThrough(pages);
    const showing = over && pages.length > 1;
    if (showing && verdict.hidden && through) play('through');
    verdict.hidden = !showing;
    verdict.dataset.through = String(through);
    verdict.textContent = through ? 'It got through!' : `It started as “${wordsAt(pages, 0)}”`;
    const turner = presenter(state);
    $('#reveal-hint').textContent = around() || turner === null ? '' : `${names()[turner]} turns the pages`;
    const roundOver = line === state.lines.length - 1;
    $('#next').firstChild!.textContent = `${turnText({ lineOver: over, roundOver, gameOver: roundOver && lastRound(state) })} `;
  }

  // ---------- The end ----------

  function showEnd(): void {
    const on = state.phase === 'end';
    const box = $('#end');
    if (on && box.hidden) {
      const rounds = allRounds(state);
      const best = favourite(state);
      const from = best && rounds[best.round]!;
      const page = best && from!.lines[best.line]![best.page]!;
      const holderBox = $('#favourite');
      holderBox.hidden = !page;
      if (best && from && page) {
        const shown = slip(page, best.page, false, from.players);
        mark(shown, page, from.players);
        $('#favourite-slip').replaceChildren(shown);
        $('#favourite-text').textContent = `Most stamps: ${best.stamps}`;
      }
      $('#lines').replaceChildren(
        ...rounds.flatMap(({ players, lines }) => lines.map((line, n) => {
          const through = gotThrough(line);
          return h('li', { className: n ? '' : 'new-round', dataset: { player: String(players[n]!.seat + 1), through: String(through) } }, h('span', { className: 'hand' }, wordsAt(line, 0)), h('i', { className: 'cord', ariaHidden: 'true' }), h('span', { className: 'hand' }, through ? 'got through' : line.length > 1 ? wordsAt(line, -1) || 'a drawing' : 'nobody answered'));
        })),
      );
      play('end');
    }
    box.hidden = !on;
    $<HTMLButtonElement>('#again').disabled = !canStart(state);
  }

  // ---------- Between games ----------

  function showPanel(): void {
    const { config, phase } = state;
    $('#panel').hidden = phase !== 'idle';
    stage.dataset.way = config.way;
    for (const b of document.querySelectorAll<HTMLElement>('[data-way-choice]')) b.ariaPressed = String(b.dataset.wayChoice === config.way);
    $<HTMLSelectElement>('#first').value = config.start;
    $<HTMLSelectElement>('#pace').value = config.pace;
    $<HTMLSelectElement>('#people').value = String(config.people);
    const { title, text } = plan(state);
    $('#panel-title').textContent = title;
    $('#panel-text').textContent = text;
    $<HTMLButtonElement>('#start').disabled = !canStart(state);
    $('#joined').replaceChildren(
      ...state.people.flatMap((p, seat) => (p ? [h('li', { className: p.gone === null ? '' : 'is-gone', dataset: { player: String(seat + 1) } }, p.name)] : [])),
    );
  }

  function changed(before: State): void {
    const { phase, turn } = state;
    if (turn !== before.turn) {
      length = state.ends === null ? 0 : state.ends - state.now;
      if (phase === 'play' && !around()) play('step');
      if (phase === 'play' && around() && before.phase === 'play') buzz();
    } else if (phase === 'play' && waitingFor(state).length < waitingFor(before).length) play('sent');
    if (phase !== before.phase && phase === 'play') game++;
    stage.dataset.phase = phase;
    $('#stop').hidden = phase === 'idle';
    const n = here(state).length;
    phoneState.textContent = ['No phones yet', '1 phone connected'][n] ?? `${n} phones connected`;
    phoneState.classList.toggle('badge-accent', n > 0);
    showPanel();
    showWork();
    showDesk();
    showReveal();
    showEnd();
    for (const seat of phones.taken) tellPhone(seat);
    // Nobody wins. The game is over once the last page has been turned.
    phones.report(phase === 'play' || phase === 'reveal', []);
  }

  // ---------- Commands ----------

  let stopAsked = 0;
  /** There the host starts the games. */
  const inLobby = () => document.documentElement.dataset.lobby !== undefined;
  /** On a button, Enter and Space press that button. */
  const onButton = () => !!document.activeElement?.closest('button, a');
  const resting = () => state.phase === 'idle' || state.phase === 'end';
  function begin(): void {
    if (!canStart(state)) return;
    act({ k: 'start', seed: crypto.getRandomValues(new Int32Array(1))[0]! });
  }
  function choice<K extends keyof Config>(id: string, key: K, title: string, options: readonly Config[K][]) {
    return {
      id,
      title,
      args: `<${options.join(' | ')}>`,
      enabled: resting,
      run: (a: string) => {
        const value = options.find((o) => String(o) === a.toLowerCase());
        if (value === undefined) throw new Error(`Choose ${options.join(', ')}`);
        act({ k: 'config', change: { [key]: value } });
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ config: state.config }));
      },
    };
  }

  installPalette(
    [
      { id: 'start', title: 'Start the game', enabled: () => resting() && !inLobby(), run: () => {
        unlockSound();
        if (!canStart(state)) throw new Error('Two players at least');
        begin();
      } },
      { id: 'stop', title: 'Stop, and back to the setup', enabled: () => state.phase !== 'idle', run: () => {
        // Everyone's drawings go with it, so one stray key isn't enough.
        const sure = state.phase === 'end' || Date.now() - stopAsked < SURE_MS;
        stopAsked = sure ? 0 : Date.now();
        if (!sure) return 'Once more to stop. This game’s drawings will be gone.';
        act({ k: 'stop' });
      } },
      { id: 'next', title: 'Turn the page', enabled: () => state.phase === 'reveal', run: () => act({ k: 'next' }) },
      { id: 'uncover', title: 'You’re holding the phone: show your page', enabled: () => around() && state.phase === 'play' && state.turn !== uncovered, run: () => {
        unlockSound();
        uncover();
      } },
      { id: 'hurry', title: 'Don’t wait any longer: pass on whatever there is', enabled: () => state.phase === 'play' && !around(), run: () => act({ k: 'hurry' }) },
      choice('way', 'way', 'A phone each, or one that goes around', WAYS),
      choice('first-words', 'start', 'Who comes up with the first words', STARTS),
      choice('pace', 'pace', 'How long everyone gets', PACES),
      choice('people', 'people', 'How many share this device', PEOPLE),
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that lets a phone join', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on a phone.';
      } },
      ...pad.commands,
    ],
    {
      when: (c) => c === (resting() ? 'resting' : state.phase) && !onButton(),
      keymap: [
        { key: 'enter', run: 'start', when: 'resting' },
        { key: 'enter', run: 'next', when: 'reveal' },
        { key: 'space', run: 'next', when: 'reveal' },
        { key: 'right', run: 'next', when: 'reveal' },
        { key: 'escape', run: 'stop' },
      ],
    },
  );
  $('#pace').replaceChildren(...PACES.map((p) => h('option', { value: p }, PACE_TEXT[p])));
  $('#people').replaceChildren(...PEOPLE.map((n) => h('option', { value: String(n) }, String(n))));

  setInterval(() => {
    act({ k: 'tick' });
    showTime();
    for (const seat of abandoned(state)) {
      phones.release(seat);
      act({ k: 'free', seat });
    }
  }, TICK_MS);
  changed(state);
}
