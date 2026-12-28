/** The big screen: runs the simulation, draws it, and turns hands and fingers into blades. */
import { SEEN, type Body, type Sight } from '../../src/camera/body.ts';
import { checkCamera, checkCommands, checking, openCamera } from '../../src/camera/camera-check.ts';
import type { Eyes } from '../../src/camera/eyes.ts';
import { cameraLag, measuredLag, MOST_LAG, saveLag } from '../../src/camera/lag.ts';
import { Places } from '../../src/camera/places.ts';
import { sideGuide } from '../../src/camera/side-guide.ts';
import { handsUp, Swipes } from '../../src/camera/swipe.ts';
import { screenDelay } from '../../src/motion/delay.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld, playOn } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { fieldOf, laneAt, MOST_PLAYERS, shapeFor, type Field } from './field.ts';
import { finished, inGale, initialGame, leaders, LENGTHS, MS_PER_TICK, playing, stepGame, type GameEvent, type GameState, type Input } from './game.ts';
import { TUNE } from './music.ts';
import { play, whoosh } from './sound.ts';
import { callFor, clockText, newBest, panelFor, phoneStatus, readBlade, readSettings, type By } from './text.ts';
import { OrchardView, SHINE_MS, type Dot, type Figure, type Trail } from './view.ts';

const SETTINGS_KEY = 'plokmin:windfall';
/** Over a second of history: a camera and a TV together can be most of that behind. */
const WINDOW = 130;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** Both hands up for this long starts a game. */
const YES_MS = 900;
/** Somebody the camera has lost keeps their shadow this long. */
const SHADOW_MS = 400;
/** Swings are heard, but not each picture of one. */
const WHOOSH_MS = 350;

/** The shadow somebody throws on their sheet. */
function figureOf(b: Body, hands: Swipes, field: Field): Figure {
  const at = (p: { x: number; y: number }): Dot => {
    const { x, y } = hands.place(p);
    return { x: x * field.body, y: y * field.body + field.shoulders };
  };
  const limbs = ([0, 1] as const).flatMap((side) => [
    [b.shoulders[side], b.elbows[side], b.hands[side]],
    [b.hips[side], b.knees[side], b.ankles[side]],
  ]);
  return {
    head: at(b.head),
    shoulders: [at(b.shoulders[0]), at(b.shoulders[1])],
    hips: [at(b.hips[0]), at(b.hips[1])],
    limbs: limbs.map((limb) => limb.filter((p) => p.seen >= SEEN).map(at)).filter((l) => l.length > 1),
  };
}

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  const shape = () => shapeFor(stage.clientWidth, stage.clientHeight);
  let reach = 1;
  const config = () => ({ seconds: settings.seconds, shape: shape(), reach });

  // ---------- Simulation and clock ----------

  const sim = new Rollback<GameState, Input>(initialGame(config()), stepGame, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });
  const idle = () => !playing(sim.state);
  let lastBlade = '';

  // ---------- Blades ----------

  const trails = new Map<string, { seat: Seat; points: (Dot & { t: number })[]; cutting: boolean }>();
  let whooshed = 0;

  /** The hand or finger with this name is here now. Drawn at once. */
  function show(name: string, seat: Seat, spot: Dot, cutting: boolean, t = performance.now()): void {
    const trail = trails.get(name) ?? { seat, points: [], cutting };
    trails.set(name, { seat, points: [...trail.points.slice(-15), { ...spot, t }], cutting });
    if (cutting && !trail.cutting && t - whooshed > WHOOSH_MS && !idle()) {
      whooshed = t;
      whoosh();
    }
  }
  /** It went from one place to another. `at` is when it got there, already on the clock of what its owner saw. */
  function slash(seat: Seat, from: Dot, to: Dot, ms: number, at: number): void {
    if (idle()) return;
    const tick = Math.max(sim.oldest, Math.min(sim.tick, Math.floor(tickAt(at))));
    sim.add({ tick, source: 'blade', seq: inputs++, data: { k: 'blade', seat, x0: from.x, y0: from.y, x1: to.x, y1: to.y, ticks: Math.max(1, Math.round(ms / MS_PER_TICK)) } });
    lastBlade = `last blade judged ${Math.round((sim.tick - tick) * MS_PER_TICK)} ms back`;
  }

  // ---------- The camera ----------

  let eyes: Eyes | null = null;
  let places = new Places(1);
  const guide = sideGuide(stage);
  let hands: Swipes[] = [];
  let figures: ({ figure: Figure; at: number } | null)[] = [];
  let watching = 1;
  /** How long everybody has said yes. */
  let yes: number | null = null;

  function watchFor(people: number): void {
    watching = people;
    places = new Places(people);
    hands = Array.from({ length: people }, () => new Swipes());
    figures = [];
  }

  function see({ at, people }: Sight): void {
    if (phones.paused || checking()) return;
    const field = fieldOf(shape(), watching);
    const found = places.sort(people, at, eyes!.width);
    // On the line between two people, one's hand can be taken for the other's.
    const sides = guide.see(!idle(), found, at, eyes!.width);
    const seenAt = at - cameraLag(eyes!.name);
    found.forEach((b, seat) => {
      const { spots, swipes } = hands[seat]!.see(b, at);
      const spot = ({ x, y }: Dot): Dot => ({ x: x * field.body, y: y * field.body + field.shoulders });
      if (b) figures[seat] = { figure: figureOf(b, hands[seat]!, field), at: performance.now() };
      spots.forEach((p, side) => p && show(`${seat}:${side}`, seat, spot(p), swipes.some((w) => w.hand === side)));
      if (sides[seat]?.over) return;
      for (const w of swipes) slash(seat, spot(w.from), spot(w.to), w.at - w.since, seenAt);
    });
    // Across the room from the keyboard, both hands up is the start button. In the lobby the host's phone is.
    const up = idle() && !phones.inLobby && found.some(handsUp);
    yes = up ? (yes ?? at) : null;
    $('#start').style.setProperty('--yes', String(yes === null ? 0 : Math.min(1, (at - yes) / YES_MS)));
    if (yes !== null && at - yes > YES_MS) {
      yes = null;
      void palette.exec('start');
    }
  }

  /** Has the camera on, and everybody in the right place. False when somebody would rather not. */
  async function ready(players: number, full = false): Promise<boolean> {
    const before = eyes !== null;
    if (!eyes) {
      const opened = await openCamera(players, stage);
      if (!opened) return false;
      eyes = opened;
      eyes.watch(see);
      eyes.ended = () => {
        toast('The camera stopped.', 5000);
        closeEyes();
        if (!idle()) void palette.exec('stop');
      };
    }
    eyes.expect(players);
    watchFor(players);
    phones.hush(true);
    const colours = [1, 2].map((n) => getComputedStyle(stage).getPropertyValue(`--player-${n}`).trim());
    const verdict = await checkCamera(eyes, stage, { names: Array.from({ length: players }, (_, seat) => playerName(seat)), colours, needs: 'arms', full, brief: before && !full });
    phones.hush(false);
    if (!verdict) return false;
    reach = verdict.reach;
    return true;
  }

  function closeEyes(): void {
    eyes?.close();
    eyes = null;
    figures = [];
    guide.see(false, [], 0, 1);
    trails.clear();
  }

  // ---------- Starting ----------

  /** Set from asking for the camera until the game is on. */
  let starting = false;

  function begin(players: number): void {
    now({ k: 'config', config: config() });
    now({ k: 'start', players, seed: Math.floor(Math.random() * 2 ** 31) });
  }

  /** In the lobby everybody is waiting, and they all have something to swipe on. */
  function swipeInstead(players: number, why: string): void {
    toast(`${why}. Your phones are the blades instead.`, 6000);
    closeEyes();
    settings.by = 'fingers';
    reach = 1;
    showPhones();
    begin(players);
  }

  async function start(players: number): Promise<void> {
    if (starting || !idle()) return;
    unlockSound();
    if (settings.by === 'fingers') {
      reach = 1;
      return begin(players);
    }
    starting = true;
    try {
      if (await ready(players)) begin(players);
      else if (phones.inLobby) swipeInstead(players, 'No camera then');
    } catch (e) {
      if (!phones.inLobby) throw e;
      swipeInstead(players, (e instanceof Error ? e.message : String(e)).split('. ')[0]!);
    } finally {
      starting = false;
      told.length = 0;
    }
  }

  // ---------- Phones ----------

  const phoneState = $('#phone-state');
  const told: string[] = [];
  /** With fingers, a phone each. Without any phones, whoever is at this screen. */
  const playersNow = () => (settings.by === 'fingers' && phones.taken.length ? Math.max(...phones.taken) + 1 : settings.players);

  function showPhones(): void {
    const n = phones.taken.length;
    phoneState.textContent = n ? `${n} ${n === 1 ? 'phone' : 'phones'} connected` : settings.by === 'camera' ? 'Hands-free' : 'Swipe to play';
    phoneState.classList.toggle('badge-accent', n > 0);
    stage.dataset.by = settings.by;
    $('#pair-text').textContent = settings.by === 'camera' ? 'You don’t need a phone with the camera. Without one, scan this and swipe on your phone.' : 'Scan this to swipe on your phone, up to 2 of you. Or swipe right here.';
    $<HTMLSelectElement>('#by').value = settings.by;
    $<HTMLSelectElement>('#players').value = String(playersNow());
    $<HTMLSelectElement>('#players').disabled = settings.by === 'fingers' && n > 0;
  }

  const phones = new Phones({
    storageKey: 'plokmin:windfall:room',
    hash: 'blade',
    music: TUNE,
    seats: MOST_PLAYERS,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      delete told[seat];
      showPhones();
    },
    left: showPhones,
    game: (seat, data) => {
      const blade = readBlade(data);
      const lanes = sim.state.players.length;
      if (!blade || settings.by !== 'fingers' || phones.paused || seat >= lanes) return;
      const field = fieldOf(shape(), lanes);
      const time = performance.now();
      stroke(`${seat}:phone-${blade.finger}`, seat, blade.points.map((p) => ({ x: p.x * field.lane, y: p.y * field.h, t: time - p.ago })));
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    action: (id) => id === 'camera' && void palette.exec('check-camera'),
    play: (players, { seconds, by }) => {
      settings.seconds = LENGTHS.find((n) => String(n) === seconds) ?? settings.seconds;
      settings.by = by === 'fingers' ? 'fingers' : 'camera';
      told.length = 0;
      void start(players);
    },
  });

  /** New points of a finger, here or on a phone. */
  function stroke(name: string, seat: Seat, points: readonly (Dot & { t: number })[]): void {
    for (const p of points) {
      const last = trails.get(name)?.points.at(-1);
      if (last && p.t > last.t) slash(seat, last, p, p.t - last.t, p.t - screenDelay());
      show(name, seat, p, last !== undefined, p.t);
    }
  }

  function tellPhones(s: GameState): void {
    for (const seat of phones.taken) {
      const status = phoneStatus(s, seat, settings.by);
      const key = JSON.stringify(status);
      if (told[seat] === key) continue;
      told[seat] = key;
      phones.tell(seat, status);
    }
  }

  // ---------- Commands ----------

  const choose = (id: 'seconds' | 'by' | 'players', change: () => void) => {
    change();
    // In the lobby these are the host's, and nothing to remember here.
    if (!phones.inLobby) save();
    $<HTMLSelectElement>(`#${id}`).value = String(settings[id]);
    now({ k: 'config', config: config() });
    showPhones();
  };
  const free = () => idle() && !starting;

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: free, run: () => start(playersNow()) },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      { id: 'by', title: 'What the blades are', args: '<camera | fingers>', enabled: free, run: (a) => {
        if (a !== 'camera' && a !== 'fingers') throw new Error('Choose camera or fingers');
        choose('by', () => (settings.by = a satisfies By));
        if (a === 'fingers') closeEyes();
      } },
      { id: 'players', title: 'How many play', args: '<1 | 2>', enabled: free, run: (a) => {
        if (a !== '1' && a !== '2') throw new Error('Choose 1 or 2');
        choose('players', () => (settings.players = a === '2' ? 2 : 1));
      } },
      { id: 'seconds', title: 'How long a game is', args: `<${LENGTHS.join(' | ')}>`, enabled: free, run: (a) => {
        const seconds = LENGTHS.find((n) => String(n) === a);
        if (!seconds) throw new Error(`Choose ${LENGTHS.join(', ')}`);
        choose('seconds', () => (settings.seconds = seconds));
      } },
      { id: 'swipe', title: 'Swipe from one place to another', args: '<right, up, right, up: from -100 to 100>', enabled: () => !idle(), run: (a) => {
        const list = a.trim().split(/[\s,]+/).map(Number);
        if (list.length !== 4 || !list.every((v) => Math.abs(v) <= 100)) throw new Error('Give four numbers from -100 to 100: right and up, then right and up again');
        const { w, h: tall } = fieldOf(shape(), 1);
        const [x0, y0, x1, y1] = list as [number, number, number, number];
        const t = performance.now();
        drag('swipe', [{ x: (x0 / 100) * w, y: (y0 / 100) * tall, t: t - 60 }, { x: (x1 / 100) * w, y: (y1 / 100) * tall, t }]);
        trails.delete('swipe');
      } },
      { id: 'check-camera', title: 'Check the camera, and measure its lag again', enabled: () => (settings.by === 'camera' || phones.inLobby) && !starting && !checking(), run: async () => {
        unlockSound();
        starting = true;
        // The wind waits for it. A game that is on goes on with the new numbers.
        try {
          if (!(await ready(idle() ? playersNow() : sim.state.players.length, true))) return;
          // The host can go over to the camera in the middle of swiping.
          settings.by = 'camera';
          showPhones();
          if (phones.inLobby && idle()) begin(watching);
        } finally {
          starting = false;
        }
      } },
      ...checkCommands,
      { id: 'camera-lag', title: 'Allow for a camera that is behind', args: '<ms>', enabled: () => eyes !== null, run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a.trim() === '' || !Number.isFinite(n) || n < 0 || n > MOST_LAG) throw new Error(`Give a number of milliseconds from 0 to ${MOST_LAG}`);
        saveLag(eyes!.name, n);
        return `Allowing for ${n} ms`;
      } },
      { id: 'stats', title: 'Show or hide camera and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into a blade', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'checking' ? checking() : !checking() && (c === 'playing') === !idle()),
      keymap: [
        { key: 'escape', run: 'check-stop', when: 'checking' },
        { key: 'enter', run: 'check-go', when: 'checking' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  // ---------- Fingers and the mouse ----------

  const orchard = $<HTMLCanvasElement>('#orchard');
  const view = new OrchardView(orchard);

  /** Points in the whole orchard go to whoever's sheet they are on. */
  function drag(name: string, points: readonly (Dot & { t: number })[]): void {
    const field = fieldOf(shape(), sim.state.players.length);
    for (const p of points) {
      const { seat, x } = laneAt(field, p.x);
      stroke(`${seat}:${name}`, seat, [{ x, y: p.y, t: p.t }]);
    }
  }
  const drags = new Map<object, { name: string; from: number }>();
  let dragged = 0;
  playOn(orchard, {
    playing: () => !idle() && settings.by === 'fingers' && !phones.paused,
    stroke: (points, done) => {
      const key = points[0]!;
      const d = drags.get(key) ?? { name: `finger-${++dragged}`, from: 0 };
      drags.set(key, d);
      drag(d.name, points.slice(d.from).map((p) => ({ ...view.spotAt(p.x, p.y), t: p.t })));
      d.from = points.length;
      if (done) drags.delete(key);
    },
  });

  // ---------- Words and numbers ----------

  $<HTMLSelectElement>('#seconds').value = String(settings.seconds);

  const chip = (s: GameState, seat: Seat) => h('li', { id: `score-${seat + 1}`, dataset: { player: String(seat + 1) } }, h('span', {}, playerName(seat)), h('b', {}, String(s.players[seat]!.score)));

  let shown = '';
  function showGame(s: GameState): void {
    const on = playing(s);
    const call = callFor(s);
    const clock = clockText(s);
    const key = JSON.stringify([s.phase, s.game, call, clock, s.config, settings.by, phones.taken, s.players.map((p, n) => [playerName(n), p.score])]);
    if (key === shown) return;
    shown = key;
    phones.report(on, finished(s) ? leaders(s) : [], s.players.map((p) => p.score));
    stage.dataset.phase = s.phase;
    $('#panel').hidden = on;
    $('#stop').hidden = !on;
    $('#board').hidden = !on;
    $('#clock').textContent = clock;
    $('#clock').classList.toggle('is-gale', inGale(s));
    $('#scores-left').replaceChildren(...s.players.slice(0, 1).map((_, n) => chip(s, n)));
    $('#scores-right').replaceChildren(...s.players.slice(1).map((_, n) => chip(s, n + 1)));
    $('#shout').hidden = !call;
    if ($('#shout').textContent !== call) $('#shout').textContent = call;
    if (!on) {
      const best = newBest(s, settings.best);
      if (best !== null) {
        if (settings.best[s.config.seconds]) toast('Your best score yet');
        settings.best = { ...settings.best, [s.config.seconds]: best };
        save();
      }
      const panel = panelFor(s, settings.best);
      $('#panel-title').textContent = panel.title;
      $('#panel-text').textContent = panel.text;
      $('#start').firstChild!.textContent = finished(s) ? 'Play again ' : 'Start ';
    }
  }

  // ---------- Frame loop ----------

  const heard = new Set<string>();
  function hear({ id, kind }: GameEvent): void {
    if (heard.has(id)) return;
    heard.add(id);
    play(kind);
  }

  function frame(): void {
    const time = performance.now();
    requestAnimationFrame(frame);
    if (phones.paused || checking()) return;
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    // A window turned on its side between games gets the other orchard.
    if (s.phase === 'idle' && !finished(s) && shape() !== s.config.shape) now({ k: 'config', config: config() });
    // Fingers that have gone leave nothing behind. A hand stays where it is.
    for (const [name, trail] of trails) if (time - trail.points.at(-1)!.t > 2 * SHINE_MS) trails.delete(name);
    view.draw({
      state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), time,
      players: playersNow(),
      figures: figures.map((f) => (f && time - f.at < SHADOW_MS ? f.figure : null)),
      trails: [...trails.values()] satisfies Trail[],
    });
    s.events.forEach(hear);
    showGame(s);
    tellPhones(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}, ${sim.replayed} replayed in total`, eyes?.stats ?? 'no camera', eyes ? `allowing for ${cameraLag(eyes.name)} ms${measuredLag(eyes.name) === null ? ', a guess' : ''}` : `${screenDelay()} ms screen delay`, `targets × ${reach}`, lastBlade].filter(Boolean).join('\n');
  }

  if (handheld && !localStorage.getItem(SETTINGS_KEY)) settings.by = 'fingers';
  showPhones();
  requestAnimationFrame(frame);
}
