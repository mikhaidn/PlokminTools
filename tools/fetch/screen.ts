/** The big screen: runs the simulation, draws it, and turns hands, phones, fingers and keys into throws. */
import { SEEN, type Body, type Sight } from '../../src/camera/body.ts';
import { checkCamera, checkCommands, checking, openCamera } from '../../src/camera/camera-check.ts';
import type { Eyes } from '../../src/camera/eyes.ts';
import { Grab, USUAL, type Deed } from '../../src/camera/grab.ts';
import { openGrips, type Grips } from '../../src/camera/grips.ts';
import { Places } from '../../src/camera/places.ts';
import { sideGuide } from '../../src/camera/side-guide.ts';
import { handsUp } from '../../src/camera/swipe.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import type { CueKind, ToPhone } from '../../src/motion/protocol.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld, playOn } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { aimOf, usualOf, type Thrown } from './coach.ts';
import { basketOf, MEADOW } from './course.ts';
import { DISCS, offAt } from './disc.ts';
import { flickFrom } from './flick.ts';
import { canThrow, finished, holeOf, HOLES, initialGame, leaders, MOST_PLAYERS, MS_PER_TICK, playing, scores, stepGame, suits, toPar, type Fling, type GameEvent, type GameState, type Input } from './game.ts';
import { discPad, PULL_MS } from './gamepad.ts';
import { TUNE } from './music.ts';
import { Coach } from './practice.ts';
import { Recorder } from './recorder.ts';
import { play } from './sound.ts';
import { callFor, headText, hintFor, newBest, panelFor, parShort, phoneStatus, readSettings, shoutFor, togo, type By } from './text.ts';
import { WoodView, type Dot, type Figure, type Thrower } from './view.ts';

const SETTINGS_KEY = 'plokmin:fetch';
/** How fast a normal throw is here, learned in practice. */
const USUAL_KEY = 'plokmin:fetch:usual';
/** Nothing here is judged in the past, so a little history will do. */
const WINDOW = 12;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** Both hands up for this long starts a game. */
const YES_MS = 900;
/** Somebody the camera has lost is drawn like this for a moment, and then as anybody. */
const LOST_MS = 600;
/** What a phone feels of it. */
const CUES: Partial<Record<GameEvent['kind'], CueKind>> = { chains: 'hit', tree: 'miss', clang: 'miss', splash: 'miss', leaves: 'miss' };
/** Where the discs hang, in the order of DISCS: a right hand gets the driver without crossing over. */
const OFFERS: readonly Dot[] = [{ x: 0.78, y: 0 }, { x: 0, y: -0.36 }, { x: -0.78, y: 0 }];
/** Two people next to each other shouldn't have to reach across. */
const OFFERS_BESIDE: readonly Dot[] = [{ x: 0.7, y: 0.1 }, { x: 0, y: -0.4 }, { x: -0.7, y: 0.1 }];
/** Of the way to the side, for a key. */
const NUDGE = 0.12;

const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));

function figureOf(b: Body, grab: Grab): Figure {
  const limb = (...points: Body['wrists'][number][]) => points.filter((p) => p.seen >= SEEN).map((p) => grab.place(p));
  const sides = [0, 1] as const;
  return {
    head: grab.place(b.head),
    trunk: [b.shoulders[0], b.shoulders[1], b.hips[1], b.hips[0]].map((p) => grab.place(p)),
    arms: sides.map((n) => limb(b.shoulders[n], b.elbows[n], b.hands[n])).filter((l) => l.length > 1),
    legs: sides.map((n) => limb(b.hips[n], b.knees[n], b.ankles[n])).filter((l) => l.length > 1),
    hands: b.hands.map((p) => (p.seen >= SEEN ? grab.place(p) : null)),
  };
}

/** What a phone, a gamepad, a finger or a key has set up for the next throw. */
interface Ready {
  aim: number;
  /** How hard it would be now, while somebody is winding up. */
  pull: number | null;
  /** Null for the one that suits. */
  disc: number | null;
}

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  let reach = 1;
  let practising = false;
  const config = () => ({ holes: settings.holes, reach, practice: practising });

  // ---------- Simulation and clock ----------

  const sim = new Rollback<GameState, Input>(initialGame(config()), stepGame, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input, source = 'screen', seq = inputs++) => sim.add({ tick: sim.tick, source, seq, data });
  const idle = () => !playing(sim.state);
  const readied: Ready[] = [];
  const readyOf = (seat: Seat): Ready => (readied[seat] ??= { aim: 0, pull: null, disc: null });
  let lastThrow = '';

  function fling(seat: Seat, f: Fling, source?: string, seq?: number): void {
    if (!canThrow(sim.state, seat)) return;
    now({ k: 'fling', seat, ...f }, source, seq);
    readied[seat] = { aim: 0, pull: null, disc: null };
    lastThrow = `last throw power ${f.power.toFixed(2)}, aim ${f.aim.toFixed(2)}, bank ${f.bank.toFixed(2)}`;
  }

  // ---------- The camera ----------

  let eyes: Eyes | null = null;
  /** One for each player, so that nobody waits for the other one's hand. */
  let grips: (Grips | undefined)[] = [];
  let places = new Places(1);
  const guide = sideGuide(stage);
  let grabs: Grab[] = [];
  let figures: ({ figure: Figure; at: number } | null)[] = [];
  let watching = 1;
  const offers = () => (watching > 1 ? OFFERS_BESIDE : OFFERS);
  // ---------- Practice ----------

  let coaches: Coach[] = [];
  let thrown: Thrown[][] = [];
  /** Of each player. Nobody else's throw is remembered than that of somebody who practised alone. */
  let usuals: number[] = [];
  const known = Number(localStorage.getItem(USUAL_KEY)) || USUAL;
  let remembered = known;
  const recorder = new Recorder();

  function coach(players: number): void {
    coaches = practising ? Array.from({ length: players }, (_, seat) => new Coach(seat)) : [];
    thrown = coaches.map(() => []);
    $('#coaches').replaceChildren(...coaches.map((c) => c.el));
  }
  /** What the arm did, until the game knows where that goes. */
  const thrownNow: (Pick<Thrown, 'lean' | 'power' | 'peak'> | null)[] = [];
  function learn(seat: Seat): void {
    const flight = sim.state.players[seat]?.shot?.flight;
    const [list, arm] = [thrown[seat], thrownNow[seat]];
    thrownNow[seat] = null;
    if (!flight || !list || !arm) return;
    list.push({ ...arm, far: flight.far, off: offAt(flight, basketOf(MEADOW).z) });
    const usual = usualOf(list.map((t) => t.peak));
    if (usual === null) return;
    usuals[seat] = grabs[seat]!.usual = usual;
    if (watching > 1) return;
    remembered = usual;
    localStorage.setItem(USUAL_KEY, usual.toFixed(1));
  }

  /** How long somebody has said yes. */
  let yes: number | null = null;

  function watchFor(people: number): void {
    watching = people;
    places = new Places(people);
    grabs = Array.from({ length: people }, (_, seat) => Object.assign(new Grab(), { reach, usual: usuals[seat] ?? remembered }));
    figures = [];
  }

  function done(seat: Seat, deed: Deed | null): void {
    if (!deed) return;
    if (seat === 0) recorder.did(deed, performance.now());
    if (deed.k !== 'flung') return play(deed.k);
    const { power, way, peak, at } = deed;
    const { lean } = grabs[seat]!;
    fling(seat, { disc: readyOf(seat).disc, power, aim: aimOf(lean), bank: 0, fades: way > 0 ? -1 : 1 });
    coaches[seat]?.flung(at);
    thrownNow[seat] = { lean, power, peak };
  }

  function see({ at, people }: Sight): void {
    if (phones.paused || checking()) return;
    const found = places.sort(people, at, eyes!.width);
    // On the line between two people, one's hand can be taken for the other's.
    const sides = guide.see(!idle(), found, at, eyes!.width);
    found.forEach((b, seat) => {
      const grab = grabs[seat]!;
      const can = canThrow(sim.state, seat);
      grab.offers = can && !grab.held ? offers() : [];
      if (!can && grab.held) grab.letGo();
      if (!sides[seat]?.over) {
        const deed = grab.see(b, at);
        if (grab.held) readyOf(seat).disc = grab.held.what;
        done(seat, deed);
        feel(seat, at);
      }
      if (b) figures[seat] = { figure: figureOf(b, grab), at: performance.now() };
      if (seat === 0) recorder.see(b, at, grab.now.stretches[grab.held?.hand ?? grab.nearing?.hand ?? 1]!);
      if (b) coaches[seat]?.see(at, { grab, offers: grab.offers, eyes: eyes!, throws: thrown[seat]!, can });
    });
    // Across the room from the keyboard, both hands up is the start button. In the lobby the host's phone is.
    const through = !idle() && practising;
    const up = (through || (idle() && !phones.inLobby)) && found.some(handsUp);
    yes = up ? (yes ?? at) : null;
    $('#start').style.setProperty('--yes', String(yes === null ? 0 : Math.min(1, (at - yes) / YES_MS)));
    if (yes !== null && at - yes > YES_MS) {
      yes = null;
      void palette.exec(through ? 'skip' : 'start');
    }
  }

  /** A closer look at the hand that matters now. */
  function feel(seat: Seat, at: number): void {
    const grab = grabs[seat]!;
    const { wants } = grab;
    if (!wants) return;
    grips[seat]?.look(wants.point, wants.size, (stretch) => {
      if (grabs[seat] !== grab || phones.paused) return;
      const deed = grab.felt(wants.hand, stretch, at);
      if (grab.held) readyOf(seat).disc = grab.held.what;
      done(seat, deed);
      fingers[seat] = stretch === null ? 'no hand found' : `stretched ${stretch.toFixed(2)}`;
    });
  }
  const fingers: string[] = [];

  /** Meanwhile, or without it, holding a hand still at a disc takes it. */
  function openGripsFor(players: number): void {
    const of = eyes!;
    for (let seat = 0; seat < players; seat++) {
      if (seat in grips) continue;
      grips[seat] = undefined;
      openGrips(of).then(
        (made) => (eyes === of ? void (grips[seat] = made) : made.close()),
        (e: unknown) => console.info('No fingers:', e),
      );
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
    openGripsFor(players);
    eyes.expect(players);
    watchFor(players);
    phones.hush(true);
    const colours = [1, 2].map((n) => getComputedStyle(stage).getPropertyValue(`--player-${n}`).trim());
    const verdict = await checkCamera(eyes, stage, { names: Array.from({ length: players }, (_, seat) => playerName(seat)), colours, needs: 'arms', full, brief: before && !full });
    phones.hush(false);
    if (!verdict) return false;
    reach = verdict.reach;
    watchFor(players);
    return true;
  }

  function closeEyes(): void {
    eyes?.close();
    grips.forEach((g) => g?.close());
    grips = [];
    eyes = null;
    guide.see(false, [], 0, 1);
    grabs = [];
    figures = [];
  }

  // ---------- Starting ----------

  /** Set from asking for the camera until the game is on. */
  let starting = false;

  function begin(players: number): void {
    readied.length = 0;
    coach(players);
    now({ k: 'config', config: config() });
    now({ k: 'start', players, seed: Math.floor(Math.random() * 2 ** 31) });
  }

  /** In the lobby everybody is waiting, and they all have a phone in their hand. */
  function phonesInstead(players: number, why: string): void {
    toast(`${why}. Your phones are the discs instead.`, 6000);
    closeEyes();
    settings.by = 'phones';
    reach = 1;
    practising = false;
    showPhones();
    begin(players);
  }

  async function start(players: number, practice = false): Promise<void> {
    if (starting || !idle()) return;
    practising = practice;
    unlockSound();
    if (settings.by === 'phones') {
      reach = 1;
      return begin(players);
    }
    starting = true;
    try {
      if (await ready(players)) begin(players);
      else if (phones.inLobby) phonesInstead(players, 'No camera then');
    } catch (e) {
      if (!phones.inLobby) throw e;
      phonesInstead(players, (e instanceof Error ? e.message : String(e)).split('. ')[0]!);
    } finally {
      starting = false;
      told.length = 0;
    }
  }

  // ---------- Phones ----------

  const phoneState = $('#phone-state');
  const told: string[] = [];
  /** With phones, one each. Without any, whoever is at this screen. */
  const playersNow = () => (settings.by === 'phones' && phones.taken.length ? Math.max(...phones.taken) + 1 : settings.players);

  function showPhones(): void {
    const n = phones.taken.length;
    phoneState.textContent = n ? `${n} ${n === 1 ? 'phone' : 'phones'} connected` : settings.by === 'camera' ? 'Hands-free' : 'No phone yet';
    phoneState.classList.toggle('badge-accent', n > 0);
    stage.dataset.by = settings.by;
    $('#pair-text').textContent = settings.by === 'camera' ? 'You don’t need a phone with the camera. Without one, scan this and your phone is the disc.' : 'Scan this with your phone. It becomes the disc. Up to 2 of you can play.';
    $<HTMLSelectElement>('#by').value = settings.by;
    $<HTMLSelectElement>('#players').value = String(playersNow());
    $<HTMLSelectElement>('#players').disabled = settings.by === 'phones' && n > 0;
  }

  /** Another disc: the next one up or down from what they have. */
  function swap(seat: Seat, by: number): void {
    const s = sim.state;
    if (!canThrow(s, seat)) return;
    const mine = readyOf(seat);
    // The next one to the right goes further.
    mine.disc = clamp((mine.disc ?? suits(holeOf(s), s.players[seat]!.lie)) - Math.sign(by), 0, DISCS.length - 1);
  }

  const phones = new Phones({
    storageKey: 'plokmin:fetch:room',
    hash: 'disc',
    music: TUNE,
    seats: MOST_PLAYERS,
    pad: discPad,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      delete told[seat];
      showPhones();
    },
    left: showPhones,
    press: (button) => void palette.exec(button),
    aim: (seat, x, y) => {
      if (settings.by === 'phones') Object.assign(readyOf(seat), { aim: x, pull: y < 0 ? null : y });
    },
    move: (seat, source, msg) => {
      // With the camera on, a phone in a pocket stays out of it.
      if (msg.t !== 'act' || settings.by !== 'phones') return;
      if (msg.name === 'disc') swap(seat, msg.aim);
      else if (msg.name === 'fling') fling(seat, { disc: readyOf(seat).disc, power: msg.power, aim: msg.aim, bank: msg.curve, fades: -1 }, source, msg.seq);
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    action: (id) => void palette.exec(id === 'camera' ? 'check-camera' : id),
    play: (players, options) => {
      settings.holes = HOLES.find((n) => String(n) === options.holes) ?? settings.holes;
      settings.by = options.by === 'phones' ? 'phones' : 'camera';
      told.length = 0;
      showPhones();
      // Only bare hands need it.
      void start(players, options.holes === 'practice' && settings.by === 'camera');
    },
  });

  function tellPhones(s: GameState): void {
    for (const seat of phones.taken) {
      const status: ToPhone = { t: 'status', ...phoneStatus(s, seat, settings.by) };
      // Before a game a phone can still press Start, except in the lobby, which has its own.
      const away = settings.by === 'camera' && (phones.inLobby || playing(s));
      const key = JSON.stringify([status, away]);
      if (told[seat] === key) continue;
      told[seat] = key;
      phones.send(seat, status);
      phones.tell(seat, { away });
    }
  }

  // ---------- Commands ----------

  const choose = (id: 'holes' | 'by' | 'players', change: () => void) => {
    change();
    // In the lobby these are the host's, and nothing to remember here.
    if (!phones.inLobby) save();
    $<HTMLSelectElement>(`#${id}`).value = String(settings[id]);
    now({ k: 'config', config: config() });
    showPhones();
  };
  const free = () => idle() && !starting;
  /** When the key was first pressed. The mark on the line runs from then on. */
  let pulledAt: number | null = null;
  const pull = () => (pulledAt === null ? null : (1 - Math.cos(((performance.now() - pulledAt) / PULL_MS) * 2 * Math.PI)) / 2);

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: free, run: () => start(playersNow()) },
      { id: 'practice', title: 'Practise with bare hands, and see what the camera sees', enabled: free, run: () => {
        if (settings.by !== 'camera') choose('by', () => (settings.by = 'camera'));
        return start(playersNow(), true);
      } },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      { id: 'skip', title: 'Go on to the next hole, or end the practice', enabled: () => sim.state.phase === 'playing', run: () => void now({ k: 'skip' }) },
      { id: 'by', title: 'How discs are thrown', args: '<camera | phones>', enabled: free, run: (a) => {
        if (a !== 'camera' && a !== 'phones') throw new Error('Choose camera or phones');
        choose('by', () => (settings.by = a satisfies By));
        if (a === 'phones') closeEyes();
      } },
      { id: 'players', title: 'How many play', args: '<1 | 2>', enabled: free, run: (a) => {
        if (a !== '1' && a !== '2') throw new Error('Choose 1 or 2');
        choose('players', () => (settings.players = a === '2' ? 2 : 1));
      } },
      { id: 'holes', title: 'How many holes a game has', args: `<${HOLES.join(' | ')}>`, enabled: free, run: (a) => {
        const holes = HOLES.find((n) => String(n) === a);
        if (!holes) throw new Error(`Choose ${HOLES.join(', ')}`);
        choose('holes', () => (settings.holes = holes));
      } },
      { id: 'throw', title: 'Throw: once to wind up, and again to let go', args: '[power, 0 to 100]', argsOptional: true, enabled: () => canThrow(sim.state, 0), run: (a) => {
        const power = a ? Number(a) / 100 : pull();
        if (power === null) return void (pulledAt = performance.now());
        if (!(power >= 0 && power <= 1)) throw new Error('Give a power from 0 to 100');
        pulledAt = null;
        const { aim, disc } = readyOf(0);
        fling(0, { disc, power, aim, bank: 0, fades: -1 });
      } },
      { id: 'aim', title: 'Aim further to a side', args: '<left | right>', enabled: () => canThrow(sim.state, 0), run: (a) => {
        if (a !== 'left' && a !== 'right') throw new Error('Choose left or right');
        readyOf(0).aim = clamp(readyOf(0).aim + (a === 'left' ? -NUDGE : NUDGE));
      } },
      { id: 'disc', title: 'Take another disc', args: `<${DISCS.map((d) => d.id).join(' | ')}>`, enabled: () => canThrow(sim.state, 0), run: (a) => {
        const disc = DISCS.findIndex((d) => d.id === a);
        if (disc < 0) throw new Error(`Choose ${DISCS.map((d) => d.id).join(', ')}`);
        readyOf(0).disc = disc;
      } },
      { id: 'check-camera', title: 'Check the camera again', enabled: () => (settings.by === 'camera' || phones.inLobby) && !starting && !checking(), run: async () => {
        unlockSound();
        starting = true;
        try {
          if (!(await ready(idle() ? playersNow() : sim.state.players.length, true))) return;
          // The host can go over to the camera in the middle of a game with phones.
          settings.by = 'camera';
          showPhones();
          if (phones.inLobby && idle()) begin(watching);
        } finally {
          starting = false;
        }
      } },
      ...checkCommands,
      { id: 'stats', title: 'Show or hide camera numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'forget-throw', title: 'Forget how hard a normal throw is here', run: () => {
        localStorage.removeItem(USUAL_KEY);
        usuals = [];
        remembered = USUAL;
        for (const grab of grabs) grab.usual = USUAL;
        return 'Forgotten. Practise to teach it again.';
      } },
      { id: 'copy-report', title: 'Copy the last 20 seconds of what the camera found, as numbers', enabled: () => eyes !== null, run: async () => {
        await navigator.clipboard.writeText(recorder.text({ reach, usual: grabs[0]?.usual, camera: eyes?.stats, wide: eyes?.width, offers: offers() }));
        return 'Copied, as numbers. There is no picture in it.';
      } },
      { id: 'copy-link', title: 'Copy the link that turns a phone into a disc', run: async () => {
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
        { key: 'space', run: 'throw', when: 'playing' },
        { key: 'arrowleft', run: 'aim left', when: 'playing' },
        { key: 'arrowright', run: 'aim right', when: 'playing' },
        ...DISCS.map((d, i) => ({ key: String(i + 1), run: `disc ${d.id}`, when: 'playing' })),
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  // ---------- Fingers and the mouse ----------

  const wood = $<HTMLCanvasElement>('#wood');
  const view = new WoodView(wood);
  playOn(wood, {
    playing: () => !idle() && settings.by === 'phones' && !phones.paused,
    stroke: (points, finished) => {
      const flick = finished ? flickFrom(points, Math.min(wood.clientWidth, wood.clientHeight)) : null;
      if (!flick) return;
      const seat = view.seatAt(points[0]!.x, sim.state.players.length);
      fling(seat, { disc: readyOf(seat).disc, power: flick.power, aim: flick.aim, bank: flick.curve, fades: -1 });
    },
  });

  // ---------- Words and numbers ----------

  $<HTMLSelectElement>('#holes').value = String(settings.holes);

  function lane(s: GameState, seat: Seat, hint: string): HTMLElement {
    const p = s.players[seat]!;
    const call = callFor(s, seat);
    const number = (label: string, value: string) => h('span', {}, h('small', {}, label), h('b', {}, value));
    return h('section', { className: 'lane', dataset: { player: String(seat + 1) } },
      h('div', { className: 'card', id: `score-${seat + 1}` },
        h('span', { className: 'who' }, playerName(seat)),
        h('span', { className: 'numbers' }, number('To go', togo(s, seat)), number('Throws', String(p.throws)), number('Par', parShort(toPar(s, p))))),
      h('p', { className: 'verdict', role: 'status', hidden: !call, dataset: { tone: call?.tone ?? '' } }, h('strong', {}, call?.title ?? ''), h('span', {}, call?.detail ?? '')),
      h('p', { className: 'hint', hidden: !hint || !!call }, hint));
  }

  let shown = '';
  function showGame(s: GameState): void {
    const on = playing(s);
    const shout = shoutFor(s);
    const hints = s.players.map((_, seat) => (settings.by === 'camera' ? hintFor(s, seat, !!grabs[seat]?.held) : ''));
    const key = JSON.stringify([s.phase, s.game, s.hole, shout, s.config, settings.by, phones.taken, hints, s.players.map((p, n) => [playerName(n), p.throws, p.done, p.card, p.lie, callFor(s, n), canThrow(s, n), !!grabs[n]?.held])]);
    if (key === shown) return;
    shown = key;
    // Practice has no winner, and nothing to beat the next time.
    if (s.config.practice) phones.report(on, finished(s) && s.players.length === 1 ? [0] : [], []);
    else phones.report(on, finished(s) ? leaders(s) : [], scores(s));
    stage.dataset.phase = s.phase;
    // For whoever plays by script: who can take a disc, and who has one.
    stage.dataset.turns = s.players.map((_, n) => (!canThrow(s, n) ? 'waits' : grabs[n]?.held ? 'holds' : 'picks')).join(' ');
    $('#panel').hidden = on;
    $('#stop').hidden = !on;
    stage.toggleAttribute('data-practice', on && !!s.config.practice);
    $('#coaches').hidden = !on;
    $('#board').hidden = !on;
    $('#head').textContent = on ? headText(s) : '';
    $('#head').hidden = s.phase !== 'playing';
    $('#lanes').hidden = s.phase !== 'playing';
    $('#lanes').replaceChildren(...s.players.map((_, seat) => lane(s, seat, hints[seat]!)));
    $('#shout').hidden = !shout;
    if (shout) $('#shout').replaceChildren(h('strong', {}, shout.title), ...shout.lines.map((l) => h('span', {}, l)));
    if (on) return;
    const best = newBest(s, settings.best);
    if (best !== null) {
      if (settings.best[s.config.holes] !== undefined) toast('Your best round yet');
      settings.best = { ...settings.best, [s.config.holes]: best };
      save();
    }
    $('#copy-report').hidden = !(finished(s) && s.config.practice && eyes);
    const panel = panelFor(s, settings.best);
    $('#panel-title').textContent = panel.title;
    $('#panel-text').textContent = panel.text;
    $('#start').firstChild!.textContent = finished(s) ? 'Play again ' : 'Start ';
  }

  // ---------- Frame loop ----------

  const heard = new Set<string>();
  function hear({ id, kind, seat }: GameEvent): void {
    if (heard.has(id)) return;
    heard.add(id);
    play(kind);
    if (kind === 'fling' && seat !== null) learn(seat);
    const cue = CUES[kind];
    if (cue && seat !== null) phones.send(seat, { t: 'cue', kind: cue, force: kind === 'leaves' ? 0.4 : 1 });
  }

  function thrower(s: GameState, seat: Seat, time: number): Thrower {
    const f = figures[seat];
    const grab = grabs[seat];
    const p = s.players[seat];
    const best = p ? suits(holeOf(s), p.lie) : 0;
    const figure = f && time - f.at < LOST_MS ? f.figure : null;
    if (settings.by === 'camera') {
      const aim = aimOf(grab?.lean ?? 0);
      return { figure, aim, locked: !!grab?.held && grab.locked, holds: grab?.held ? { disc: grab.held.what, hand: grab.held.hand, tilt: aim * 0.25 } : null, offers: offers(), suits: best, nearing: grab?.nearing ?? null, pull: null };
    }
    const { aim, disc, pull: by } = readyOf(seat);
    return { figure, aim, locked: false, holds: { disc: disc ?? best, hand: 1, tilt: aim * 0.25 }, offers: [], suits: best, nearing: null, pull: by ?? (seat ? null : pull()) };
  }

  function frame(): void {
    const time = performance.now();
    requestAnimationFrame(frame);
    if (phones.paused || checking()) return;
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    if (pulledAt !== null && !canThrow(s, 0)) pulledAt = null;
    const players = s.players.length || playersNow();
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), time, throwers: Array.from({ length: players }, (_, seat) => thrower(s, seat, time)) });
    s.events.forEach(hear);
    showGame(s);
    tellPhones(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, eyes?.stats ?? 'no camera', grips.length ? `fingers: ${fingers.join(', ') || 'not looked yet'}` : 'fingers can’t be seen', `basket × ${reach}`, lastThrow].filter(Boolean).join('\n');
  }

  if (handheld && !localStorage.getItem(SETTINGS_KEY)) settings.by = 'phones';
  showPhones();
  requestAnimationFrame(frame);
}
