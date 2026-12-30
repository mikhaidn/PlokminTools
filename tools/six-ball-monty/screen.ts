/** The big screen: runs the match, draws the hall, and listens to phones, keys, gamepads and a finger. */
import { Cast } from '../../src/motion/cast.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { Phones } from '../../src/motion/phones.ts';
import { LONGEST_NAME, tidyName } from '../../src/motion/protocol.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { deviceOfKey, KEY_DEVICES, Keys, Players, rackPad, seatOf, type Device, type KeyDevice } from './devices.ts';
import { watchFinger } from './gestures.ts';
import { initialMatch, MOST, PACES, speedAt, stepMatch, winnersOf, type Input, type Kind, type Match, type MatchEvent } from './match.ts';
import { LEVELS, Monty } from './monty.ts';
import { TUNE } from './music.ts';
import { release, restAt, rollOut, SHAPES } from './rack.ts';
import { showResults } from './results-table.ts';
import { Wins, type Result } from './results.ts';
import { buzz, play } from './sound.ts';
import { CHAIN_BONUS, dealtAt, freshTable, MS_PER_TICK, POWER, type Act, type Table } from './table.ts';
import { callFor, deviceName, MODES, MONTY, nameOf, panelFor, readSettings, type Names, type Settings } from './text.ts';
import { HallView, type Seen } from './view.ts';
import { feltBy, packMatch, readFromPhone, type PhoneView, type Said } from './wire.ts';

const SETTINGS_KEY = 'plokmin:six-ball-monty';
/** What whoever plays on this very screen is called. */
const NAME_KEY = 'plokmin:six-ball-monty:name';
/** Half a second of history: a move can be this late and still count from when it was made. */
const WINDOW = 30;
/** After a pause longer than this the match goes on where it was instead of catching up. */
const MAX_CATCH_UP = 20;

/** Two tables that somebody has just left, for behind the setup. */
function leftOver(seed: number, pieces: number): Table {
  let { board } = freshTable(seed);
  for (let n = 0; n < pieces; n++) {
    const [x, turn] = [1 + ((n * 7 + seed) % 15), n % 6];
    board = rollOut(release(board, { colours: dealtAt(seed, n), id: n * 3, x, turn, y: restAt(board, x, turn) }), n % 2 ? 1 : -1);
  }
  return { ...freshTable(seed), piece: null, dealt: pieces, board };
}

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));

  // ---------- Simulation and clock ----------

  const sim = new Rollback<Match, Input>(initialMatch(), stepMatch, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  /** The phones run the match too, so they hear of everything that goes into it. */
  const cast = new Cast(sim, packMatch, (seat, data, delivery) => tell(seat, data, delivery));
  const now = (data: Input) => cast.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });
  const idle = () => sim.state.phase === 'idle';

  const players = new Players();
  /** What somebody plays with who is right here. */
  const atHand: Device = handheld ? 'touch' : 'keys';
  /** What each device did last: in which tick, and how many before it. */
  const last = new Map<Device, { tick: number; seq: number }>();
  let simulatedLag = 0;
  let lastMove = '';

  /** `device` did this at `time`, on this page's clock. That may be well in the past. A phone has a `number` of its own for it. */
  function move(device: Device, act: Act, time: number, number = -1): void {
    const arrive = () => {
      const player = players.of(device);
      const seat = seatOf(device);
      if (seat !== null) cast.heard(seat, number);
      if (player === null) return;
      const before = last.get(device) ?? { tick: 0, seq: 0 };
      // Everything somebody does stays in order, even if two clocks are put right in between.
      const tick = Math.max(sim.oldest, before.tick, Math.min(sim.tick, Math.floor(tickAt(time))));
      last.set(device, { tick, seq: before.seq + 1 });
      const replayed = sim.replayed;
      cast.add({ tick, source: device, seq: before.seq, data: { k: 'act', player, act } });
      void sim.state;
      if (seat !== null) lastMove = `a move arrived ${Math.round(performance.now() - time)} ms after it was made, replayed ${sim.replayed - replayed} ticks`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Who plays ----------

  let myName = tidyName(localStorage.getItem(NAME_KEY) ?? '');
  const names = (): Names =>
    players.who.map((device) => {
      if (device === 'touch') return myName || null;
      const seat = seatOf(device);
      return seat === null ? null : phones.nameOf(seat);
    });

  /** Whether anybody has touched this screen to play. */
  let touched = false;
  function join(device: Device): void {
    // Whoever takes a gamepad or a key before touching anything is the one this screen was waiting for.
    const seat = seatOf(device);
    if (!touched && (seat === null || phones.isPad(seat))) players.swap('touch', device);
    if (players.of(device) !== null || players.join(device) === null) return;
    // Somebody to play against at last: Monty can go.
    if (!idle() && !phones.inLobby && players.count > 1 && sim.state.sides.length > 0 && sim.state.sides.filter((s) => s.kind === 'person').length < 2) begin();
    showPlayers();
  }
  function leave(device: Device): void {
    players.leave(device);
    showPlayers();
  }

  const wins = new Wins();
  /** Of the last game. */
  let results: readonly Result[] = [];
  let counted = true;
  /** Once a game has been over for so long that no late move can change who won. */
  function countOnce(s: Match): void {
    if (s.phase === 'ready' || s.phase === 'play') {
      if (counted) results = [];
      counted = false;
    } else if (s.phase === 'over' && s.clock > WINDOW && !counted) {
      counted = true;
      results = wins.count(s, players.who, names());
    }
  }

  let montys: (Monty | null)[] = [];
  function begin(count = players.count, { mode, level, pace }: Settings = settings): void {
    if (phones.inLobby) players.bySeat();
    if (!players.count) players.join(atHand);
    const people = Array.from({ length: Math.min(MOST, Math.max(1, count)) }, (): Kind => 'person');
    const kinds: Kind[] = people.length < 2 && mode === 'monty' ? ['person', 'monty'] : people;
    montys = kinds.map((kind) => (kind === 'monty' ? new Monty(level) : null));
    now({ k: 'start', kinds, pace, seed: 1 + Math.floor(Math.random() * 1e6) });
    showPlayers();
  }

  // ---------- Phones ----------

  const phoneState = $('#phone-state');
  const tell = (seat: Seat, msg: Said, delivery?: 'fast' | 'sure') => phones.tell(seat, msg, delivery);
  const phones = new Phones({
    storageKey: 'plokmin:six-ball-monty:room',
    seats: MOST,
    hash: 'table',
    music: TUNE,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      join(`phone-${seat}`);
      cast.greet(seat);
      sent.delete(seat);
      showPlayers();
    },
    left: (seat) => {
      const device: Device = `phone-${seat}`;
      move(device, { do: 'soft', on: false }, performance.now());
      if (idle()) leave(device);
      else if (players.of(device) !== null) toast(phones.dropText(seat));
      showPlayers();
    },
    game: (seat, data) => {
      const msg = readFromPhone(data);
      const device: Device = `phone-${seat}`;
      if (msg?.k === 'ping') tell(seat, { k: 'pong', at: msg.at, now: performance.now() });
      else if (msg?.k === 'act') phones.paused ? cast.heard(seat, msg.seq) : move(device, msg.act, Math.min(performance.now(), msg.at ?? Infinity), msg.seq);
      else if (msg?.k === 'start' && players.of(device) !== null) void palette.exec('start');
    },
    pad: rackPad,
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: (count, options) => begin(count, readSettings(JSON.stringify(options))),
  });

  /** Those that show anything. A gamepad and a computer player know enough already. */
  const pages = () => phones.taken.filter((seat) => !phones.isPad(seat) && !phones.isCom(seat));
  const sent = new Map<Seat, string>();
  function tellPhones(time: number, held = false): void {
    for (const seat of pages()) {
      const view: PhoneView = { k: 'view', player: players.of(`phone-${seat}`), players: players.count, names: names(), shared: !handheld, results };
      const key = JSON.stringify(view);
      if (sent.get(seat) === key) continue;
      sent.set(seat, key);
      tell(seat, view);
    }
    cast.frame(pages(), { now: time, origin, held });
  }

  // ---------- Commands ----------

  function choice<K extends keyof Settings>(id: K, title: string, values: readonly Settings[K][]) {
    return {
      id,
      title,
      args: `<${values.join(' | ')}>`,
      enabled: idle,
      run: (a: string) => {
        const value = values.find((v) => v === a.trim().toLowerCase());
        if (value === undefined) throw new Error(`Choose ${values.join(', ')}`);
        settings[id] = value;
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        showSettings();
      },
    };
  }
  const palette = installPalette(
    [
      { id: 'start', title: 'Rack ’em: everybody who is in, or you against Monty', enabled: idle, run: () => {
        unlockSound();
        begin();
      } },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      choice('mode', 'What to play on your own', MODES),
      choice('level', 'How good Monty is', LEVELS),
      choice('pace', 'How fast balls come down', PACES),
      { id: 'leave', title: 'Take a player out', args: '<1 to 8>', enabled: idle, run: (a) => {
        const device = players.who[Number(a) - 1];
        if (!device) throw new Error('Nobody has that place');
        if (seatOf(device) !== null) throw new Error('Close the page on that phone instead');
        leave(device);
      } },
      { id: 'name', title: 'Say what you are called, if you play on this screen', args: '<your name>', enabled: idle, run: (a) => {
        myName = tidyName(a);
        localStorage.setItem(NAME_KEY, myName);
        $<HTMLInputElement>('#screen-name').value = myName;
        showPlayers();
      } },
      { id: 'play-here-too', title: 'Play on this screen too', enabled: () => idle() && canPlayHere(), run: () => join('touch') },
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 400) throw new Error('Give a number of milliseconds from 0 to 400');
        simulatedLag = n;
        return `Moves now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that gives a phone its own table', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'playing') === !idle(),
      keymap: [
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  function showSettings(): void {
    for (const id of ['mode', 'level', 'pace'] as const) $<HTMLSelectElement>(`#${id}`).value = settings[id];
    showPlayers();
  }

  // ---------- Keys and a finger ----------

  /** Alone at the keyboard, both halves of it are yours. */
  const ownerOf = (half: KeyDevice): Device => (players.of(half) === null && !idle() ? (KEY_DEVICES.find((d) => players.of(d) !== null) ?? half) : half);
  const keys = Object.fromEntries(KEY_DEVICES.map((half) => [half, new Keys(half, (act, at) => move(ownerOf(half), act, at))])) as Record<KeyDevice, Keys>;
  window.addEventListener('keydown', (e) => {
    const half = deviceOfKey(e.code);
    const target = e.target as Element;
    // The lobby decides who plays.
    if (!half || phones.inLobby || e.metaKey || e.ctrlKey || e.altKey || target.closest('dialog, input, select, textarea')) return;
    // Between matches, Space and Enter still work the page.
    if (idle() && (e.code === 'Enter' || target.closest('button, a'))) return;
    e.preventDefault();
    if (e.repeat) return;
    unlockSound();
    if (idle()) join(half);
    keys[half].press(e.code, e.timeStamp);
  });
  window.addEventListener('keyup', (e) => {
    const half = deviceOfKey(e.code);
    if (half) keys[half].release(e.code, e.timeStamp);
  });
  window.addEventListener('blur', () => KEY_DEVICES.forEach((half) => keys[half].releaseAll(performance.now())));

  const view = new HallView($<HTMLCanvasElement>('#hall'));
  const mine = () => players.of('touch');
  /** On a phone or tablet whose owner has been taken out, so that it is only a screen. */
  const canPlayHere = () => handheld && !phones.inLobby && mine() === null;
  watchFinger(stage, {
    playing: () => !idle() && mine() !== null && !phones.paused,
    say: (act, at) => {
      touched = true;
      move('touch', act, at);
    },
    step: () => Math.max(13, view.ballOn(mine() ?? 0) / 2),
    middle: () => view.middleOf(mine() ?? 0),
  });

  // ---------- Words ----------

  for (const shape of SHAPES) $(`#power-${shape}`).textContent = shape === 'hexagon' ? `sends ${POWER[shape]}, and mixes up their table` : `sends ${POWER[shape]}`;
  $('.shapes').title = `Each pop before it in a chain adds ${CHAIN_BONUS}`;

  function showPlayers(): void {
    const n = phones.taken.length;
    phoneState.textContent = phones.crew ?? ['No phone yet', 'Phone connected'][n] ?? `${n} phones connected`;
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = handheld && !n ? 'You can play right here. Another phone can scan this to play against you on its own screen.' : (['Scan this with your phone. It gets a table of its own.', 'One phone is in. Everybody else scans the same code.'][n] ?? (n < MOST ? `${n} phones are in. There are ${MOST} tables.` : 'All eight tables are taken.'));
    const alone = players.count < 2;
    $('#who').replaceChildren(
      ...Array.from({ length: Math.max(alone && settings.mode === 'practice' ? 1 : 2, players.count) }, (_, p) => {
        const device = players.who[p];
        const label = device ? (names()[p] ?? (alone ? 'You' : `Player ${p + 1}`)) : p ? MONTY : 'You';
        const with_ = device ? deviceName(device) : p ? 'until somebody joins' : handheld ? 'on this screen' : 'press any key, or join with a phone';
        const kick = device && !(alone && handheld) && seatOf(device) === null ? [h('button', { type: 'button', className: 'btn btn-ghost btn-sm', dataset: { cmd: `leave ${p + 1}` }, ariaLabel: `Take out ${label}` }, '✕')] : [];
        return h('li', { dataset: { side: device || !p ? String(p + 1) : 'monty' } }, h('strong', {}, label), h('span', { className: 'muted text-sm' }, with_), ...kick);
      }),
      ...(players.count && players.count < MOST && canPlayHere() ? [h('li', {}, h('button', { type: 'button', className: 'btn btn-sm', dataset: { cmd: 'play-here-too' } }, 'Play on this screen too'))] : []),
    );
    $('#my-name').hidden = phones.inLobby || mine() === null;
    for (const el of document.querySelectorAll<HTMLElement>('.for-one')) el.hidden = !alone || (el.contains($('#level')) && settings.mode === 'practice');
    shown = '';
  }

  const table = $<HTMLTableElement>('#results');
  // The lobby has no panel, and says who won at the top.
  if (phones.inLobby) stage.append(table);
  let shown = '';
  function showMatch(s: Match): void {
    const who = names();
    const call = callFor(s, who);
    const key = JSON.stringify([s.phase, call, who, s.sides.map((side) => side.place), players.count]);
    if (key === shown) return;
    shown = key;
    const playing = s.phase !== 'idle';
    const scores: number[] = [];
    s.sides.forEach((side, p) => {
      const seat = seatOf(players.who[p]);
      if (seat !== null && side.kind === 'person') scores[seat] = s.sides.length - (side.place ?? 1);
    });
    phones.report(playing, winnersOf(s).flatMap((p) => (s.sides[p]!.kind === 'person' ? (seatOf(players.who[p]) ?? []) : [])), scores);
    const before = stage.dataset.phase;
    stage.dataset.phase = s.phase;
    stage.toggleAttribute('data-touch', mine() !== null);
    $('#panel').hidden = playing;
    $('#stop').hidden = !playing;
    $('#touch-help').hidden = s.phase !== 'ready' || mine() === null;
    const box = $('#call');
    box.hidden = !call;
    if (call) {
      $('#call-title').textContent = call.title;
      $('#call-detail').textContent = call.detail;
    }
    if (playing) return void (table.hidden = true);
    if (before !== 'idle') tidyUp();
    showResults(table, results, mine(), phones.inLobby);
    $('.shapes').hidden = results.length > 0;
    const panel = panelFor(s, players.count, who, settings);
    $('#panel-title').textContent = panel.title;
    $('#panel-text').textContent = panel.text;
    $('#start').firstChild!.textContent = `${panel.start} `;
  }
  /** After a match, places of phones that never came back are free again. */
  function tidyUp(): void {
    for (const device of [...players.who]) {
      const seat = seatOf(device);
      if (seat !== null && !phones.taken.includes(seat)) leave(device);
    }
  }

  // ---------- Frame loop ----------

  const heard = new Set<string>();
  let lastFrame = performance.now();
  const colours = Array.from({ length: MOST }, (_, p) => getComputedStyle(stage).getPropertyValue(`--player-${p + 1}`).trim());
  const empty: readonly Seen[] = [3, 4].map((seed, p) => ({ table: leftOver(seed, 13 + 3 * p), name: '6 Ball', colour: view.look.brass, kind: 'person', place: null }));

  function hear(e: MatchEvent): void {
    play(e);
    const force = feltBy(e);
    if (!force) return;
    const seat = seatOf(players.who[e.player]);
    if (e.player === mine()) buzz(force);
    else if (seat !== null && phones.isPad(seat)) tell(seat, { k: 'feel', force });
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    requestAnimationFrame(frame);
    if (phones.paused) return tellPhones(time, true);
    // The simulation is a tick ahead and drawn on its way there, so a move shows on the next frame.
    let behind = Math.floor(tickAt(time)) + 1 - sim.tick;
    if (behind > MAX_CATCH_UP) {
      origin += (behind - 1) * MS_PER_TICK;
      behind = 1;
    }
    for (const half of KEY_DEVICES) keys[half].wait(time);
    for (; behind > 0; behind--) {
      if (sim.state.phase === 'play')
        montys.forEach((monty, player) => {
          const side = sim.state.sides[player];
          const act = side && side.place === null && monty?.tick(side.table);
          if (act) now({ k: 'act', player, act });
        });
      sim.advance();
    }

    const s = sim.state;
    const at = tickAt(time);
    const who = names();
    const tables = s.sides.map((side, p): Seen => ({ table: side.table, name: nameOf(s, p, who), colour: side.kind === 'monty' ? view.look.brass : colours[p]!, kind: side.kind, place: side.place }));
    view.draw({
      tables: tables.length ? tables : empty,
      seed: s.seed, speed: speedAt(s.pace, s.clock), tick: s.tick, part: Math.min(1, Math.max(0, at - Math.floor(at))), ms: Math.min(100, elapsed),
      events: s.events, waiting: s.phase !== 'play', over: s.phase === 'over' || s.phase === 'idle', inLobby: phones.inLobby, mine: tables.length ? mine() : null,
    });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e);
    }
    countOnce(s);
    showMatch(s);
    tellPhones(time);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${sim.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', lastMove].filter(Boolean).join('\n');
  }

  // Whoever opens this on a phone means to play on it, also once others have joined.
  if (handheld && !phones.inLobby) players.join('touch');
  const nameBox = $<HTMLInputElement>('#screen-name');
  nameBox.maxLength = LONGEST_NAME;
  nameBox.value = myName;
  // Whoever types it and goes straight to Start means it too.
  nameBox.addEventListener('change', () => void palette.exec(`name ${nameBox.value}`));
  showSettings();
  requestAnimationFrame(frame);
}
