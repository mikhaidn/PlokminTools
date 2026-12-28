/** The big screen: runs the simulation, draws it, and listens to phones and keys. */
import type { Sight } from '../../src/camera/body.ts';
import { checkCamera, checkCommands, checking, openCamera } from '../../src/camera/camera-check.ts';
import type { Eyes } from '../../src/camera/eyes.ts';
import { cameraLag } from '../../src/camera/lag.ts';
import { Places } from '../../src/camera/places.ts';
import { sideGuide } from '../../src/camera/side-guide.ts';
import { handsUp } from '../../src/camera/swipe.ts';
import { delayCheck } from '../../src/motion/delay-check.ts';
import { screenDelay } from '../../src/motion/delay.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { Phones } from '../../src/motion/phones.ts';
import type { CueKind } from '../../src/motion/protocol.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import { playerName as seatName } from '../../src/motion/names.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld, playOn } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { HOLES } from './course.ts';
import { AIM_FULL, finished, holeNumber, holeOf, initialGame, LENGTHS, loudest, mayPutt, MODES, MOST_PUTTS, MS_PER_TICK, overPar, PLAYERS, stepGame, totalOf, type Config, type GameEvent, type GameState, type Input } from './game.ts';
import { Follower } from './follow.ts';
import { METER_MS, putterPad } from './gamepad.ts';
import { BareHands } from './hands.ts';
import { gridFor } from './layout.ts';
import { TUNE } from './music.ts';
import { pullFrom, readClub, type Club } from './putter.ts';
import { fanfare, feel, murmur, play } from './sound.ts';
import { against, callFor, hintFor, introFor, leaders, MOST_BY_CAMERA, panelFor, phoneStatus, playerName, readSettings, scores, watchedHint, type By, type Hand } from './text.ts';
import { CourseView, type Look } from './view.ts';

const SETTINGS_KEY = 'plokmin:mini-golf';
/** Three quarters of a second of history for putts that arrive late. */
const WINDOW = 90;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** Space held this long putts when it comes up; a shorter tap leaves the putter swinging. */
const HELD_MS = 250;
/** The putter's swing for a putt as hard as they go, in radians, where nobody really swings it. */
const FULL_BACK = 1;
/** How long a practice swing shows how far it would have rolled. */
const PRACTICE_MS = 3000;
/** One press of an arrow. */
const AIM_STEP = Math.PI / 180 / AIM_FULL;
/** Both hands up for this long starts a game. */
const YES_MS = 900;

/** How somebody holds their putter: a real one as `club`, otherwise how far it has been pulled back. */
interface Hold {
  aim: number;
  back: number;
  pull: boolean;
  club: Club | null;
  /** The last practice swing. */
  practice: { power: number; until: number } | null;
}

export function startScreen(): void {
  $('#screen').hidden = false;
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY), handheld);
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  /** What putts now. In the lobby that is the host's choice, and nothing to remember here. */
  let by: By = settings.by;

  // ---------- Simulation and clock ----------

  const sim = new Rollback<GameState, Input>(initialGame(settings.config), stepGame, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });

  let simulatedLag = 0;
  let lastMove = '';
  /** `time` is when it happened on this page's clock; it may be well in the past. */
  function move(source: string, seq: number, time: number, data: Input): void {
    const arrive = () => {
      const before = sim.replayed;
      // Too late to rewind to, a ball still rolls: it only starts later.
      sim.add({ tick: Math.max(sim.oldest, Math.floor(tickAt(time))), source, seq, data });
      void sim.state; // replay now, so the count is this move's
      lastMove = `${data.k} arrived ${Math.round(performance.now() - time)} ms after it was made, replayed ${sim.replayed - before} ticks`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Who putts which ball ----------

  const together = () => settings.config.mode === 'together';

  /** The player a phone putts for, or null when it isn't its turn. */
  function playerOf(seat: Seat): number | null {
    const { players } = settings.config;
    if (together()) return seat < players ? seat : null;
    // With a phone each, everybody putts their own ball. Otherwise any phone is passed around.
    const own = phones.taken.filter((n) => n < players).length === players;
    return own && sim.state.up !== seat ? null : sim.state.up;
  }

  /** The same, for what a phone does. With the camera on, one in a pocket stays out of it. */
  const byPhone = (seat: Seat): number | null => (by === 'phones' ? playerOf(seat) : null);

  /** Played by pulling back on this very screen. */
  const pulling = () => handheld && by === 'phones' && !phones.taken.length;
  /** Fingers may putt for anyone without a phone of their own. */
  const forFingers = (who: number) => !together() || !phones.taken.includes(who);

  /** The keyboard putts for whoever has no phone. With no phones at all it goes from one to the next. */
  function keyboardPlayer(): number | null {
    const s = sim.state;
    if (meter) return meter.who;
    if (!together()) return s.up;
    const free = s.golfers.flatMap((g, who) => (phones.taken.includes(who) || g.phase === 'done' ? [] : [who]));
    const waits = (who: number) => (s.golfers[who]!.phase === 'ready' ? 0 : 100) + s.golfers[who]!.putts;
    return free.sort((a, b) => waits(a) - waits(b))[0] ?? null;
  }

  /** Where each player's next putt is aimed, and what their putter is doing. */
  const looks = Array.from({ length: MOST_SEATS }, (): Hold => ({ aim: 0, back: 0, pull: false, club: null, practice: null }));
  const followers = looks.map(() => new Follower());
  function calm(who: number): void {
    const { club } = looks[who]!;
    looks[who] = { aim: 0, back: 0, pull: false, club: club && { ...club, locked: false }, practice: null };
  }
  /** What the words about somebody's putter depend on. */
  function handOf(who: number): Hand {
    const { club, practice } = looks[who]!;
    return { locked: club?.locked ?? false, practice: practice && performance.now() < practice.until ? practice.power : null };
  }
  let meter: { who: number; at: number } | null = null;
  const meterPower = (time: number) => (1 - Math.cos(((time - meter!.at) / METER_MS) * 2 * Math.PI)) / 2;

  function putt(who: number, source: string, seq: number, time: number, power: number, aim: number): void {
    move(source, seq, time, { k: 'putt', who, power, aim });
    calm(who);
  }

  // ---------- The camera ----------

  let eyes: Eyes | null = null;
  let places = new Places(1);
  let bare: BareHands[] = [];
  const guide = sideGuide($('.stage'));
  /** The putt each of them has been told to get ready for. */
  const readied: (string | null)[] = [];
  /** How long somebody has said yes. */
  let yes: number | null = null;
  let starting = false;
  /** Names one putt, or null while it isn't theirs to make. */
  const turnOf = (s: GameState, who: number | null) => (who !== null && mayPutt(s, who) ? `${s.game}:${s.hole}:${who}:${s.golfers[who]!.putts}` : null);

  function watchFor(people: number): void {
    places = new Places(people);
    bare = Array.from({ length: people }, () => new BareHands());
    readied.length = 0;
  }

  function see({ at, people }: Sight): void {
    if (phones.paused || checking()) return;
    const found = places.sort(people, at, eyes!.width);
    // On the line between two people, one's hand can be taken for the other's.
    const sides = guide.see(!idle(), found, at, eyes!.width);
    found.forEach((body, who) => {
      if (sides[who]?.over) return;
      const s = sim.state;
      const hands = bare[who]!;
      const turn = turnOf(s, who);
      if (turn !== (readied[who] ?? null)) {
        readied[who] = turn;
        if (turn) hands.square();
      }
      const did = hands.see(body, at);
      if (did && turn) {
        // Only the windmill asks for good timing. Elsewhere the ball would only seem to jump ahead.
        const when = holeOf(s).mill ? at - cameraLag(eyes!.name) : performance.now();
        if (did.k === 'putt') return putt(who, 'camera', inputs++, when, did.power, did.aim);
        move('camera', inputs++, performance.now(), { k: 'turn', who, way: did.way });
      }
      const { club } = hands;
      followers[who]!.hear({ ...club, at });
      Object.assign(looks[who]!, { aim: club.aim / AIM_FULL, club, back: 0, pull: false });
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
    const names = Array.from({ length: players }, (_, seat) => seatName(seat));
    const verdict = await checkCamera(eyes, stage, { names, colours, needs: 'arms', full, brief: before && !full });
    phones.hush(false);
    return verdict !== null;
  }

  function closeEyes(): void {
    eyes?.close();
    eyes = null;
    guide.see(false, [], 0, 1);
    bare = [];
    looks.forEach((look) => (look.club = null));
  }

  function begin(): void {
    looks.forEach((_, who) => calm(who));
    now({ k: 'config', config: settings.config });
    now({ k: 'start' });
  }

  /** In the lobby everybody is waiting, and they all have a phone in their hand. */
  function phonesInstead(why: string): void {
    toast(`${why}. Your phones are the putters instead.`, 6000);
    closeEyes();
    by = 'phones';
    showSettings();
    begin();
  }

  async function start(): Promise<void> {
    if (starting || !idle()) return;
    if (latecomers) makeRoom();
    unlockSound();
    if (by === 'phones') return begin();
    starting = true;
    try {
      if (await ready(settings.config.players)) begin();
      else if (phones.inLobby) phonesInstead('No camera then');
    } catch (e) {
      if (!phones.inLobby) throw e;
      phonesInstead((e instanceof Error ? e.message : String(e)).split('. ')[0]!);
    } finally {
      starting = false;
    }
  }

  // ---------- Phones ----------

  const phoneState = $('#phone-state');
  function showPhones(): void {
    const n = phones.taken.length;
    stage.toggleAttribute('data-touch', pulling());
    stage.dataset.by = by;
    phoneState.textContent = phones.crew ?? ([pulling() ? 'Pull to play' : by === 'camera' ? 'Hands-free' : 'No phone yet', '1 phone connected'][n] ?? `${n} phones connected`);
    phoneState.classList.toggle('badge-accent', n > 0);
    const { players } = settings.config;
    $('#pair-text').textContent = by === 'camera' ? 'You don’t need a phone with the camera. Without one, scan this and your phone is the putter.' : pulling() ? 'You can play right here. Other phones can scan this to become the putters.' : n < players ? (players === 1 ? 'Scan this with your phone. It becomes the putter. More people can scan it too, up to 8.' : 'Everyone scans this same code, up to 8 phones.') : players === 1 ? 'You’re in.' : `All ${players} are in.`;
    $('#joined').replaceChildren(...Array.from({ length: players }, (_, i) => h('li', { className: phones.taken.includes(i) ? 'is-here' : '', dataset: { player: String(i + 1) } }, String(i + 1))));
  }

  /** Somebody joined during a game, or while the last result was up. */
  let latecomers = false;
  /** Adds players until everyone with a phone has a place. Taking someone out again is left to people. */
  function makeRoom(): void {
    latecomers = false;
    if (by === 'camera') return;
    const wanted = PLAYERS.find((n) => n > (phones.taken.at(-1) ?? 0));
    if (wanted && wanted > settings.config.players) configure({ players: wanted });
  }

  /** The turn each phone has been told about, so it beeps once for each. */
  const told: (string | undefined)[] = [];

  const stage = $('.stage');
  const phones = new Phones({
    storageKey: 'plokmin:mini-golf:room',
    hash: 'putter',
    music: TUNE,
    seats: MOST_SEATS,
    qr: $<HTMLCanvasElement>('#qr'),
    pad: putterPad,
    joined: (seat) => {
      told[seat] = undefined;
      if (idle() && !finished(sim.state)) makeRoom();
      else latecomers = true;
      showPhones();
      sendStatus();
    },
    left: (seat) => {
      const who = playerOf(seat);
      if (who !== null && by === 'phones') looks[who]!.club = null;
      showPhones();
      if (!idle()) toast(phones.dropText(seat));
    },
    aim: (seat, x, y) => {
      const who = byPhone(seat);
      if (who !== null && mayPutt(sim.state, who)) Object.assign(looks[who]!, { aim: x, back: -y, pull: y < 0, club: null });
    },
    game: (seat, data) => {
      const club = readClub(data);
      const who = byPhone(seat);
      if (!club || who === null || !followers[who]!.hear(club)) return;
      Object.assign(looks[who]!, { aim: club.aim / AIM_FULL, club, back: 0, pull: false }, club.locked ? { practice: null } : {});
    },
    press: (button) => void palette.exec(button),
    move: (seat, source, msg) => {
      const who = byPhone(seat);
      if (who === null || msg.t !== 'act') return;
      const { name, seq, at, aim, power } = msg;
      // Only the windmill asks for good timing, and somebody waiting for it goes by the picture.
      if (name === 'putt') putt(who, source, seq, at - screenDelay(), power, aim);
      else if (name === 'swing') putt(who, source, seq, at - screenDelay(), power, (aim * Math.PI) / AIM_FULL);
      else if (name === 'turn') move(source, seq, at, { k: 'turn', who, way: aim });
      else if (name === 'practice' && mayPutt(sim.state, who)) looks[who]!.practice = { power, until: performance.now() + PRACTICE_MS };
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: async (players, { mode, holes, by: putters }) => {
      by = putters === 'camera' && players <= MOST_BY_CAMERA ? 'camera' : 'phones';
      if (by === 'phones') closeEyes();
      configure({ mode: MODES.find((m) => m === mode) ?? settings.config.mode, players: PLAYERS.find((n) => n === players) ?? 1, holes: LENGTHS.find((n) => String(n) === holes) ?? settings.config.holes });
      await palette.exec('start');
    },
    action: (id) => void palette.exec({ delay: 'check-delay', camera: 'check-camera' }[id] ?? 'skip'),
  });
  const delay = delayCheck(phones);

  // ---------- Commands ----------

  const idle = () => sim.state.phase === 'idle';
  const free = () => idle() && !starting;
  function configure(change: Partial<Config>): void {
    settings.config = { ...settings.config, ...change };
    now({ k: 'config', config: settings.config });
    save();
    showSettings();
  }
  function choice<K extends keyof Config>(id: K, title: string, options: readonly Config[K][]) {
    return {
      id,
      title,
      args: `<${options.join(' | ')}>`,
      enabled: free,
      run: (a: string) => {
        const value = options.find((o) => String(o) === a.toLowerCase());
        if (value === undefined) throw new Error(`Choose ${options.join(', ')}`);
        if (id === 'players' && by === 'camera' && Number(value) > MOST_BY_CAMERA) throw new Error('The camera watches two of you at most. With phones there can be eight.');
        configure({ [id]: value });
      },
    };
  }

  function puttingPlayer(): number {
    if (idle()) throw new Error('Start a game first');
    const who = keyboardPlayer();
    if (who === null) throw new Error('Everybody has a phone');
    return who;
  }

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: free, run: start },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => {
        meter = null;
        now({ k: 'stop' });
      } },
      { id: 'putt', title: 'Swing the putter back, then again to putt', args: '[power 0-100]', argsOptional: true, enabled: () => !idle(), run: (a) => {
        const given = a === '' ? null : Number(a) / 100;
        if (given !== null && !(given > 0 && given <= 1)) throw new Error('Give a power from 1 to 100, or nothing to swing');
        const who = puttingPlayer();
        if (!mayPutt(sim.state, who)) return;
        const time = performance.now();
        if (given === null && !meter) {
          meter = { who, at: time };
          return;
        }
        const power = given ?? Math.max(0.03, meterPower(time));
        meter = null;
        putt(who, 'keys', inputs++, time, power, looks[who]!.aim);
      } },
      { id: 'aim', title: 'Aim the next putt', args: '<left | right | -100 to 100>', enabled: () => !idle(), run: (a) => {
        const look = looks[puttingPlayer()]!;
        const step = { left: -AIM_STEP, right: AIM_STEP }[a.toLowerCase()];
        const to = step === undefined ? Number(a) / 100 : look.aim + step;
        if (a === '' || !Number.isFinite(to)) throw new Error('Aim left, right, or a number from -100 to 100');
        look.aim = Math.min(1, Math.max(-1, to));
      } },
      { id: 'turn', title: 'Turn around the ball', args: '<left | right> [player]', enabled: () => !idle(), run: (a) => {
        const [to = '', on] = a.toLowerCase().split(/\s+/);
        const way = { left: -1, right: 1 }[to];
        if (!way) throw new Error('Turn left or right');
        const who = on === undefined ? puttingPlayer() : Number(on) - 1;
        if (!sim.state.golfers[who]) throw new Error('There is no such player');
        move('keys', inputs++, performance.now(), { k: 'turn', who, way });
      } },
      { id: 'skip', title: 'Don’t wait: whoever is up picks up the ball for this hole', enabled: () => !idle(), run: () => void now({ k: 'skip' }) },
      { id: 'by', title: 'What putts: phones, or your bare hands in front of the camera', args: '<phones | camera>', enabled: free, run: (a) => {
        if (a !== 'phones' && a !== 'camera') throw new Error('Choose phones or camera');
        by = a;
        if (!phones.inLobby) settings.by = a;
        if (a === 'phones') closeEyes();
        looks.forEach((_, who) => calm(who));
        configure(a === 'camera' && settings.config.players > MOST_BY_CAMERA ? { players: MOST_BY_CAMERA } : {});
      } },
      choice('mode', 'Take turns, or play every hole all at once', MODES),
      choice('players', 'How many play', PLAYERS),
      choice('holes', 'How many holes a game has', LENGTHS),
      { id: 'hole', title: 'Which hole to begin with', args: `<1-${HOLES.length}>`, enabled: idle, run: (a) => {
        const n = Number(a);
        if (!Number.isInteger(n) || n < 1 || n > HOLES.length) throw new Error(`Give a hole from 1 to ${HOLES.length}`);
        configure({ from: n - 1 });
      } },
      { id: 'check-camera', title: 'Check the camera again', enabled: () => by === 'camera' && !starting && !checking(), run: async () => {
        unlockSound();
        starting = true;
        try {
          await ready(settings.config.players, true);
        } finally {
          starting = false;
        }
      } },
      ...checkCommands,
      ...delay.commands,
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 600) throw new Error('Give a number of milliseconds from 0 to 600');
        simulatedLag = n;
        return `Moves now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into a putter', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'checking' ? checking() : !checking() && (c === 'playing') === !idle()),
      keymap: [
        { key: 'escape', run: 'check-stop', when: 'checking' },
        { key: 'enter', run: 'check-go', when: 'checking' },
        { key: 'space', run: 'putt', when: 'playing' },
        { key: 'left', run: 'aim left', when: 'playing' },
        { key: 'right', run: 'aim right', when: 'playing' },
        { key: 'q', run: 'turn left', when: 'playing' },
        { key: 'e', run: 'turn right', when: 'playing' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );
  // Tap Space twice, or hold it and let go. Its own repeats are neither.
  document.addEventListener('keydown', (e) => e.key === ' ' && e.repeat && !idle() && e.preventDefault(), true);
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ' && meter && performance.now() - meter.at > HELD_MS) void palette.exec('putt');
  });

  // ---------- Fingers on the green ----------

  /** Whose view is where: one for everybody when taking turns. */
  const panes = (s: GameState): number[] => (s.config.mode === 'together' && s.phase === 'playing' ? s.golfers.map((_, who) => who) : [s.up]);

  const green = $<HTMLCanvasElement>('#green');
  playOn(green, {
    playing: () => !idle(),
    stroke: (points, done) => {
      const { left, top, width, height } = green.getBoundingClientRect();
      const shown = panes(sim.state);
      const { cols, rows } = gridFor(shown.length, width, height);
      const [w, tall] = [width / cols, height / rows];
      const who = shown[Math.floor((points[0]!.y - top) / tall) * cols + Math.floor((points[0]!.x - left) / w)];
      if (who === undefined || !mayPutt(sim.state, who) || !forFingers(who)) return;
      const pull = pullFrom(points, Math.min(w, tall));
      if (!done) Object.assign(looks[who]!, { aim: pull?.aim ?? looks[who]!.aim, back: pull?.power ?? 0, pull: pull !== null });
      else if (pull) putt(who, 'touch', inputs++, points.at(-1)!.t, pull.power, pull.aim);
      else calm(who);
    },
  });

  // ---------- Words and numbers ----------

  function showSettings(): void {
    const { mode, players, holes } = settings.config;
    for (const b of document.querySelectorAll<HTMLElement>('[data-mode-choice]')) b.ariaPressed = String(b.dataset.modeChoice === mode);
    $<HTMLSelectElement>('#by').value = by;
    for (const o of $<HTMLSelectElement>('#players').options) o.disabled = by === 'camera' && Number(o.value) > MOST_BY_CAMERA;
    $<HTMLSelectElement>('#players').value = String(players);
    $<HTMLSelectElement>('#holes').value = String(holes);
    showPhones();
    sendStatus();
  }

  function sendStatus(): void {
    const s = sim.state;
    for (const seat of phones.taken) {
      const who = playerOf(seat);
      phones.send(seat, { t: 'status', ...phoneStatus(s, seat, who, who === null || by === 'camera' ? undefined : handOf(who)) });
      // Before a game a phone can still press Start, except in the lobby, which has its own.
      const news = { turn: by === 'camera' ? null : turnOf(s, who), away: by === 'camera' && (phones.inLobby || !idle()) };
      const key = JSON.stringify(news);
      if (told[seat] === key) continue;
      told[seat] = key;
      phones.tell(seat, news);
    }
  }

  const chip = (s: GameState, who: number, ...rest: (Node | string)[]) => h('span', { className: 'who', dataset: { player: String(who + 1) } }, playerName(s, who), ...rest);

  /** Every hole of this game, for everybody. */
  function card(s: GameState): HTMLElement {
    const columns = Array.from({ length: s.config.holes }, (_, i) => i);
    const best = s.cards[0]!.length ? leaders(s) : [];
    return h('table', { className: 'card' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Hole'), ...columns.map((i) => h('th', { scope: 'col' }, String(holeNumber(s, i) + 1))), h('th', { scope: 'col' }, 'Total')),
        h('tr', { className: 'par' }, h('th', { scope: 'row' }, 'Par'), ...columns.map((i) => h('td', {}, String(HOLES[holeNumber(s, i)]!.par))), h('td', {}, ''))),
      h('tbody', {}, ...s.cards.map((c, who) =>
        h('tr', { className: best.includes(who) && s.cards.length > 1 ? 'is-best' : '' }, h('th', { scope: 'row' }, chip(s, who)), ...columns.map((i) => {
          const under = c[i] === undefined ? '' : c[i]! < HOLES[holeNumber(s, i)]!.par ? 'is-under' : '';
          return h('td', { className: under }, c[i] === undefined ? '' : String(c[i]));
        }), h('td', { className: 'total' }, String(totalOf(s, who)), h('small', {}, against(overPar(s, who))))))));
  }

  const boxes = Array.from({ length: MOST_SEATS }, (_, i) => {
    const tag = h('p', { id: `tag-${i + 1}`, className: 'tag' });
    const call = h('div', { id: `call-${i + 1}`, className: 'pane-call', role: 'status', ariaLive: 'polite', hidden: true });
    const hint = h('p', { id: `hint-${i + 1}`, className: 'pane-hint', hidden: true });
    const arrow = (way: 'left' | 'right') => h('button', { className: 'btn', type: 'button', ariaLabel: `Turn ${way}`, dataset: { cmd: `turn ${way}` } }, way === 'left' ? '↺' : '↻');
    const turns = h('div', { className: 'pane-turns', hidden: true }, arrow('left'), arrow('right'));
    return { root: h('section', { id: `pane-${i + 1}`, className: 'pane', hidden: true }, tag, call, hint, turns), tag, call, hint, turns };
  });
  const panesBox = $('#panes');
  panesBox.append(...boxes.map((b) => b.root));
  const board = $('#board');
  let shown = '';
  function showGame(s: GameState): void {
    const playing = s.phase !== 'idle';
    const keys = playing ? keyboardPlayer() : null;
    const view = s.phase === 'playing' ? panes(s).map((who) => {
      const seat = phones.taken.find((n) => playerOf(n) === who) ?? phones.taken.find((n) => !together() || n === who);
      return { who, call: callFor(s, who), hint: by === 'camera' && bare[who] && meter?.who !== who ? watchedHint(s, who, bare[who].are, bare[who].power) : hintFor(s, who, seat !== undefined ? (phones.isPad(seat) ? 'pad' : 'phone') : pulling() ? 'touch' : keys === who ? 'keys' : 'later', meter?.who === who, handOf(who), (text) => (seat === undefined ? text : phones.words(seat, text))), ready: mayPutt(s, who) };
    }) : [];
    const { cols, rows } = gridFor(Math.max(1, view.length), stage.clientWidth, stage.clientHeight);
    const key = JSON.stringify([cols, rows, s.phase, s.cards, s.config, s.hole, s.up, view, s.golfers.map((g, who) => [g.phase, g.putts, handOf(who)]), phones.taken, by]);
    if (key === shown) return;
    shown = key;
    phones.report(playing, finished(s) ? leaders(s) : [], scores(s));
    stage.dataset.phase = s.phase;
    stage.dataset.mode = s.config.mode;
    $('#panel').hidden = playing;
    $('#stop').hidden = !playing;

    const intro = $('#intro');
    intro.hidden = s.phase !== 'intro';
    if (s.phase === 'intro') {
      const { title, detail } = introFor(s);
      intro.replaceChildren(h('strong', {}, title), h('span', {}, detail));
    }
    $('#between').hidden = s.phase !== 'card';
    if (s.phase === 'card') $('#between').replaceChildren(card(s));

    board.hidden = s.phase !== 'playing' || s.config.mode === 'together';
    if (!board.hidden) {
      board.replaceChildren(h('caption', {}, `Hole ${holeNumber(s) + 1} · Par ${holeOf(s).par}`), ...s.golfers.map((g, who) =>
        h('tr', { className: who === s.up ? 'is-up' : g.phase === 'done' ? 'is-done' : '' }, h('th', { scope: 'row' }, chip(s, who)), h('td', { className: 'putts', ariaLabel: `${g.putts} putts` }, String(s.cards[who]![s.hole] ?? g.putts)), h('td', { className: 'total' }, against(overPar(s, who))))));
    }

    panesBox.style.setProperty('--cols', String(cols));
    panesBox.style.setProperty('--rows', String(rows));
    panesBox.classList.toggle('is-compact', view.length > 2);
    boxes.forEach((box, i) => {
      const v = view[i];
      box.root.hidden = !v;
      if (!v) return;
      const g = s.golfers[v.who]!;
      box.root.dataset.phase = g.phase;
      box.root.dataset.player = String(v.who + 1);
      box.tag.hidden = s.config.mode === 'turns';
      box.tag.replaceChildren(chip(s, v.who), h('span', {}, g.phase === 'done' ? 'Done' : `Putt ${Math.min(MOST_PUTTS, g.putts + (g.phase === 'ready' ? 1 : 0))}`), h('b', {}, against(overPar(s, v.who))));
      box.call.hidden = !v.call;
      if (v.call) {
        box.call.replaceChildren(h('strong', {}, v.call.title), h('span', {}, v.call.detail));
        box.call.dataset.tone = v.call.tone;
      }
      box.hint.hidden = !v.hint;
      box.hint.textContent = v.hint;
      box.turns.hidden = !pulling() || !v.ready;
      box.turns.querySelectorAll<HTMLElement>('button').forEach((b, n) => (b.dataset.cmd = `turn ${n ? 'right' : 'left'} ${v.who + 1}`));
    });
    if (!playing) {
      const panel = panelFor(s);
      $('#panel-title').textContent = panel.title;
      $('#panel-text').textContent = panel.text;
      $('#final').replaceChildren(...(finished(s) ? [card(s)] : []));
      $('#start').firstChild!.textContent = finished(s) ? 'Play on ' : 'Start ';
    }
    sendStatus();
  }

  // ---------- Frame loop ----------

  const view = CourseView.on(green);
  if (!view) $('#no-picture').hidden = false;
  const heard = new Set<string>();
  let lastFrame = performance.now();

  const CUES: Partial<Record<GameEvent['kind'], CueKind>> = { wall: 'hit', post: 'hit', splash: 'miss', picked: 'miss', holed: 'strike' };
  function hear(e: GameEvent): void {
    const s = sim.state;
    play(e);
    if (e.kind === 'holed' && s.cards[e.who]!.at(-1) === 1) fanfare();
    if (e.kind === 'end') {
      // The next round goes on where this one stopped, so a short game isn't always the same three holes.
      settings.config = { ...settings.config, from: (s.config.from + s.config.holes) % HOLES.length };
      save();
    }
    const cue = CUES[e.kind];
    if (!cue) return;
    if (pulling()) feel(cue);
    for (const seat of phones.taken) if (playerOf(seat) === e.who) phones.send(seat, { t: 'cue', kind: cue });
  }

  /** Every live club as it is drawn. */
  const swings: { swing: number; across: number }[] = [];
  function lookOf(who: number, time: number): Look {
    const { aim, back, pull, club } = looks[who]!;
    if (meter?.who === who) return { aim, swing: -FULL_BACK * meterPower(time), across: 0, ready: true, live: false, power: meterPower(time) };
    if (club) return { aim, ...swings[who]!, ready: club.locked, live: true, power: by === 'camera' ? (bare[who]?.power ?? null) : handOf(who).practice };
    const anyone = pulling() || keyboardPlayer() === who || phones.taken.some((seat) => playerOf(seat) === who);
    return { aim: anyone ? aim : null, swing: -FULL_BACK * back, across: 0, ready: true, live: false, power: pull ? back : null };
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    if (phones.paused || delay.checking || checking()) {
      murmur(0);
      return void requestAnimationFrame(frame);
    }
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    if (meter && !mayPutt(s, meter.who)) meter = null;
    followers.forEach((follower, who) => {
      const { along, across } = follower.draw(time, elapsed);
      swings[who] = { swing: along, across };
    });
    view?.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), looks: s.golfers.map((_, who) => lookOf(who, time)), ms: Math.min(100, elapsed) });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e);
    }
    murmur(s.phase === 'playing' ? loudest(s) : 0);
    showGame(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, eyes?.stats ?? '', `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', lastMove].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showSettings();
  requestAnimationFrame(frame);
}
