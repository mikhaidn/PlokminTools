/** The big screen: runs the simulation, draws it, and listens to phones, fingers and keys. */
import { screenDelay } from '../../src/motion/delay.ts';
import { delayCheck } from '../../src/motion/delay-check.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import type { CueKind } from '../../src/motion/protocol.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld, playOn } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { comThrower } from './com.ts';
import { shapeFor } from './field.ts';
import { bonus, fieldOf, finished, initialGame, inRush, leaders, LENGTHS, MS_PER_TICK, playing, seatsIn, stepGame, type GameEvent, type GameState, type Input } from './game.ts';
import { starPad } from './gamepad.ts';
import { TUNE } from './music.ts';
import { feel, play } from './sound.ts';
import { callFor, clockText, configFrom, newBest, panelFor, phoneStatus, readSettings } from './text.ts';
import { YardView, type Mark } from './view.ts';
import type { Aim } from './pointer.ts';

const SETTINGS_KEY = 'plokmin:shuriken';
/** Three quarters of a second of history for throws that arrive late. */
const WINDOW = 90;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** A mark that nobody moves any more fades after this long, over as long again. */
const MARK_MS = 700;
/** The keyboard's mark moves this much for each press. */
const NUDGE = 0.07;
/** A star thrown with a finger, the mouse or a key. */
const POWER = 0.6;

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  const config = () => configFrom(settings, shapeFor(stage.clientWidth, stage.clientHeight));

  // ---------- Simulation and clock ----------

  const sim = new Rollback<GameState, Input>(initialGame(config()), stepGame, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });

  let simulatedLag = 0;
  let lastThrow = '';
  /** `time` is when it left the hand, on this page's clock; it may be well in the past. */
  function launch(source: string, seq: number, time: number, data: Input): void {
    const arrive = () => {
      const before = sim.replayed;
      // Too late to rewind to, a star still flies: it only leaves later.
      sim.add({ tick: Math.max(sim.oldest, Math.floor(tickAt(time - screenDelay()))), source, seq, data });
      void sim.state; // replay now, so the count is this throw's
      lastThrow = `throw arrived ${Math.round(performance.now() - time)} ms after it was made, replayed ${sim.replayed - before} ticks`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Who throws ----------

  const idle = () => !playing(sim.state);
  /** With no phones at all, whoever is at this screen is player 1. */
  const byHand = () => !phones.taken.length;
  const marks: ((Aim & { at: number }) | undefined)[] = [];
  const mark = (seat: Seat, { x, y }: Aim) => void (marks[seat] = { x, y, at: performance.now() });

  function throwByHand(aim: Aim, time: number): void {
    mark(0, aim);
    launch('hand', inputs++, time, { k: 'throw', seat: 0, ...aim, power: POWER });
  }

  // ---------- Phones ----------

  const phoneState = $('#phone-state');
  function showPhones(): void {
    const n = phones.taken.length;
    const touch = handheld && !n;
    stage.toggleAttribute('data-touch', touch);
    phoneState.textContent = phones.crew ?? ([touch ? 'Tap to play' : 'No phone yet', '1 phone connected'][n] ?? `${n} phones connected`);
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = touch ? 'You can play right here. Other phones can scan this to throw at a bigger screen.' : n ? 'More people can scan this too, up to 8, even in the middle of a game.' : 'Scan this with your phone. It becomes a throwing star. Up to 8 people can join.';
    $('#joined').replaceChildren(...Array.from({ length: MOST_SEATS }, (_, i) => h('li', { className: phones.taken.includes(i) ? 'is-here' : '', dataset: { player: String(i + 1) } }, String(i + 1))));
  }

  const told: string[] = [];
  function tellPhones(s: GameState): void {
    for (const seat of phones.taken) {
      const status = phoneStatus(s, seat);
      const key = JSON.stringify(status);
      if (told[seat] === key) continue;
      told[seat] = key;
      phones.send(seat, { t: 'status', ...status });
    }
  }

  const phones = new Phones({
    storageKey: 'plokmin:shuriken:room',
    hash: 'star',
    music: TUNE,
    seats: MOST_SEATS,
    qr: $<HTMLCanvasElement>('#qr'),
    pad: starPad,
    com: comThrower(() => sim.state),
    joined: (seat) => {
      delete told[seat];
      if (!idle()) now({ k: 'join', seat });
      showPhones();
    },
    left: (seat) => {
      delete marks[seat];
      showPhones();
      if (!idle()) toast(`${playerName(seat)} dropped out. ${phones.isPad(seat) ? 'Any button on their gamepad brings them back.' : 'Their phone will reconnect by itself.'}`);
    },
    aim: (seat, x, y) => mark(seat, { x, y }),
    press: (button) => void palette.exec(button),
    move: (seat, source, msg) => {
      if (msg.t !== 'act' || msg.name !== 'throw') return;
      launch(source, msg.seq, msg.at, { k: 'throw', seat, x: msg.aim, y: msg.curve, power: msg.power });
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    action: (id) => id === 'delay' && void palette.exec('check-delay'),
    play: async (_players, { seconds = String(settings.seconds) }) => {
      await palette.exec(`seconds ${seconds}`);
      await palette.exec('start');
    },
  });
  const delay = delayCheck(phones);

  // ---------- Commands ----------

  const place = (a: string): Aim => {
    const [x, y] = a.trim().split(/[\s,]+/).map((v) => Number(v) / 100);
    if (x === undefined || y === undefined || !(Math.abs(x) <= 1 && Math.abs(y) <= 1)) throw new Error('Give two numbers from -100 to 100: right, then up');
    return { x, y };
  };
  const needHands = () => {
    if (idle()) throw new Error('Start a game first');
    if (!byHand()) throw new Error('The phones are throwing');
  };
  const here = (): Aim => marks[0] ?? { x: 0, y: 0 };

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: idle, run: () => {
        if (!idle()) return;
        unlockSound();
        now({ k: 'config', config: config() });
        now({ k: 'start', seats: byHand() ? [0] : phones.taken, seed: Math.floor(Math.random() * 2 ** 31) });
      } },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      { id: 'throw', title: 'Throw a star at your mark, or at a place', args: '[right -100 to 100] [up -100 to 100]', argsOptional: true, enabled: () => !idle(), run: (a) => {
        needHands();
        throwByHand(a ? place(a) : here(), performance.now());
      } },
      { id: 'aim', title: 'Move your mark', args: '<left | right | up | down | right -100 to 100, up -100 to 100>', enabled: () => !idle(), run: (a) => {
        needHands();
        const by = { left: [-NUDGE, 0], right: [NUDGE, 0], up: [0, NUDGE], down: [0, -NUDGE] }[a.toLowerCase()];
        if (!by) return mark(0, place(a));
        // The same distance on the screen, whichever way.
        const { w, h } = fieldOf(sim.state);
        const edge = (v: number) => Math.min(1, Math.max(-1, v));
        mark(0, { x: edge(here().x + by[0]!), y: edge(here().y + (by[1]! * w) / h) });
      } },
      { id: 'seconds', title: 'How long a game is', args: `<${LENGTHS.join(' | ')}>`, enabled: idle, run: (a) => {
        const seconds = LENGTHS.find((n) => String(n) === a);
        if (!seconds) throw new Error(`Choose ${LENGTHS.join(', ')}`);
        settings.seconds = seconds;
        save();
        now({ k: 'config', config: config() });
        $<HTMLSelectElement>('#seconds').value = a;
      } },
      ...delay.commands,
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 600) throw new Error('Give a number of milliseconds from 0 to 600');
        simulatedLag = n;
        return `Throws now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into a star', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'playing') === !idle(),
      keymap: [
        { key: 'space', run: 'throw', when: 'playing' },
        { key: 'left', run: 'aim left', when: 'playing' },
        { key: 'right', run: 'aim right', when: 'playing' },
        { key: 'up', run: 'aim up', when: 'playing' },
        { key: 'down', run: 'aim down', when: 'playing' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  // ---------- Fingers and the mouse ----------

  const yard = $<HTMLCanvasElement>('#yard');
  const view = new YardView(yard);
  const byHandNow = () => !idle() && byHand();
  playOn(yard, {
    playing: byHandNow,
    stroke: (points, done) => {
      const { x, y, t } = points.at(-1)!;
      const aim = view.aimAt(x, y, fieldOf(sim.state));
      // The star leaves with the finger. One that the system took away has a single point.
      if (!done) mark(0, aim);
      else if (points.length > 1) throwByHand(aim, t);
    },
  });
  yard.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && byHandNow() && mark(0, view.aimAt(e.clientX, e.clientY, fieldOf(sim.state))));

  // ---------- Words and numbers ----------

  $<HTMLSelectElement>('#seconds').value = String(settings.seconds);

  const chip = (s: GameState, seat: Seat) => {
    const p = s.players[seat]!;
    const extra = bonus(p.streak);
    return h('li', { id: `score-${seat + 1}`, dataset: { player: String(seat + 1) } }, h('span', {}, playerName(seat), extra ? h('i', { title: `${p.streak} hits in a row` }, `+${extra}`) : ''), h('b', {}, String(p.score)));
  };

  let shown = '';
  function showGame(s: GameState): void {
    const on = playing(s);
    const seats = seatsIn(s);
    const call = callFor(s);
    const clock = clockText(s);
    const key = JSON.stringify([s.phase, s.game, call, clock, s.config, phones.taken, seats.map((n) => [playerName(n), s.players[n]!.score, bonus(s.players[n]!.streak)])]);
    if (key === shown) return;
    shown = key;
    phones.report(on, finished(s) ? leaders(s) : [], s.players.map((p) => p?.score ?? 0));
    stage.dataset.phase = s.phase;
    $('#panel').hidden = on;
    $('#stop').hidden = !on;
    $('#board').hidden = !on;
    $('#clock').textContent = clock;
    $('#clock').classList.toggle('is-rush', inRush(s));
    const half = Math.ceil(seats.length / 2);
    $('#scores-left').replaceChildren(...seats.slice(0, half).map((n) => chip(s, n)));
    $('#scores-right').replaceChildren(...seats.slice(half).map((n) => chip(s, n)));
    $('#shout').hidden = !call;
    if ($('#shout').textContent !== call) $('#shout').textContent = call;
    if (!on) {
      const best = newBest(s, settings.best);
      if (best !== null) {
        if (settings.best[s.config.seconds]) toast('Your best score yet');
        settings.best = { ...settings.best, [s.config.seconds]: best };
        save();
      }
      const panel = panelFor(s, settings.best, phones.taken.length);
      $('#panel-title').textContent = panel.title;
      $('#panel-text').textContent = panel.text;
      $('#start').firstChild!.textContent = finished(s) ? 'Play again ' : 'Start ';
    }
    tellPhones(s);
  }

  // ---------- Frame loop ----------

  const heard = new Set<string>();
  const CUES: Partial<Record<GameEvent['kind'], CueKind>> = { hit: 'hit', bullseye: 'strike', daruma: 'strike', cat: 'struck' };
  function hear({ id, kind, seat }: GameEvent): void {
    if (heard.has(id)) return;
    heard.add(id);
    play(kind);
    const cue = CUES[kind];
    if (!cue || seat === null) return;
    if (byHand()) feel(cue);
    else phones.send(seat, { t: 'cue', kind: cue });
  }

  function marksNow(s: GameState, time: number): Mark[] {
    if (!playing(s)) return [];
    const many = seatsIn(s).length > 1;
    return seatsIn(s).flatMap((seat) => {
      const m = marks[seat];
      // A mouse or a key stays where it was put.
      const age = m ? (byHand() && !handheld ? 0 : (time - m.at) / MARK_MS) : 2;
      return m && age < 2 ? [{ seat, x: m.x, y: m.y, strength: Math.min(1, 2 - age), name: many ? playerName(seat) : '' }] : [];
    });
  }

  function frame(): void {
    const time = performance.now();
    if (phones.paused || delay.checking) return void requestAnimationFrame(frame);
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    // A window turned on its side between games gets the other courtyard.
    if (s.phase === 'idle' && !finished(s) && config().shape !== s.config.shape) now({ k: 'config', config: config() });
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), marks: marksNow(s, time) });
    s.events.forEach(hear);
    showGame(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', screenDelay() ? `${screenDelay()} ms screen delay` : '', lastThrow].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showPhones();
  requestAnimationFrame(frame);
}
