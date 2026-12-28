/** The big screen: runs the simulation, draws it, and turns hands, phones and keys into swings of a bat. */
import { Bat } from '../../src/camera/bat.ts';
import { between, SEEN, type Body, type Point, type Sight } from '../../src/camera/body.ts';
import { checkCamera, checkCommands, checking, openCamera } from '../../src/camera/camera-check.ts';
import type { Eyes } from '../../src/camera/eyes.ts';
import { cameraLag, measuredLag, MOST_LAG, saveLag } from '../../src/camera/lag.ts';
import { Places } from '../../src/camera/places.ts';
import { sideGuide } from '../../src/camera/side-guide.ts';
import { handsUp } from '../../src/camera/swipe.ts';
import { Arm } from '../../src/camera/throw.ts';
import { MOST_DELAY, saveScreenDelay, screenDelay } from '../../src/motion/delay.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { playerName } from '../../src/motion/names.ts';
import { Phones } from '../../src/motion/phones.ts';
import type { CueKind, ToPhone } from '../../src/motion/protocol.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { swingFromSwipe, tapFrom } from '../../src/motion/swing.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld, playOn } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { canThrow, finished, initialGame, leaders, LEVELS, live, MOST_PLAYERS, MS_PER_TICK, pitcher, PITCHES, playing, scores, stepGame, type GameEvent, type GameState, type Input, type Swing, type Toss } from './game.ts';
import { batPad } from './gamepad.ts';
import { TUNE } from './music.ts';
import { play } from './sound.ts';
import { bestKey, callFor, newBest, panelFor, phoneStatus, pitchText, readSettings, roleFor, shoutFor, type By } from './text.ts';
import { ParkView, type Batter, type Dot, type Figure } from './view.ts';

const SETTINGS_KEY = 'plokmin:long-gone';
/** Over a second of history: a camera and a TV together can be most of that behind. */
const WINDOW = 130;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** Both hands up for this long starts a game. */
const YES_MS = 900;
/** A phone that goes up may be going back for a throw, which then comes this soon. */
const REACH_BACK_MS = 380;
/** Somebody the camera has lost is drawn like this for a moment, and then as anybody. */
const LOST_MS = 600;
/** What a phone feels of it. */
const CUES: Partial<Record<GameEvent['kind'], CueKind>> = { crack: 'hit', tick: 'hit', whiff: 'miss' };

const PLAIN: Swing = { power: 0.6, lift: 0, side: 1 };
/** What a button throws. */
const TOSSES = { fast: { power: 0.62, lift: -1 }, curve: { power: 0.5, lift: 0 }, slow: { power: 0.4, lift: 1 } } as const;
const either = () => (Math.random() < 0.5 ? 1 : -1);
const anything = (): Toss => ({ ...Object.values(TOSSES)[Math.floor(Math.random() * 3)]!, side: either(), wound: false });

function figureOf(b: Body, bat: Bat): Figure {
  const at = (p: Dot): Dot => bat.place(p);
  const seen = (limbs: Point[][]) => limbs.map((limb) => limb.filter((p) => p.seen >= SEEN).map(at)).filter((l) => l.length > 1);
  const hands = b.hands.filter((p) => p.seen >= SEEN);
  return {
    head: at(b.head),
    trunk: [b.shoulders[0], b.shoulders[1], b.hips[1], b.hips[0]].map(at),
    arms: seen(([0, 1] as const).map((side) => [b.shoulders[side], b.elbows[side], b.hands[side]])),
    legs: seen(([0, 1] as const).map((side) => [b.hips[side], b.knees[side], b.ankles[side]])),
    grip: at(hands.length === 1 ? hands[0]! : between(b.hands)),
  };
}

export function startScreen(): void {
  $('#screen').hidden = false;
  const stage = $('.stage');
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  let reach = 1;
  const config = () => ({ pitches: settings.pitches, level: settings.level, reach, duel: settings.duel });

  // ---------- Simulation and clock ----------

  const sim = new Rollback<GameState, Input>(initialGame(config()), stepGame, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });
  const idle = () => !playing(sim.state);
  let lastSwing = '';

  /** `at` is when it was made, already on the clock of what the batter saw. */
  function swing(seat: Seat, s: Swing, at: number, source = 'bat', seq = inputs++): void {
    swungAt[seat] = performance.now();
    if (idle()) return;
    const tick = Math.max(sim.oldest, Math.min(sim.tick, Math.floor(tickAt(at))));
    sim.add({ tick, source, seq, data: { k: 'swing', seat, ...s } });
    lastSwing = `last swing judged ${Math.round((sim.tick - tick) * MS_PER_TICK)} ms back, power ${s.power.toFixed(2)}, lift ${s.lift.toFixed(2)}`;
  }
  const swungAt: number[] = [];

  let underhand = 0;
  const pitching = (seat: Seat) => pitcher(sim.state) === seat;
  /** The ball leaves when it is known that it does. Everybody sees the arm go round as late as that. */
  function toss(seat: Seat, t: Toss): void {
    if (!canThrow(sim.state)) return;
    now({ k: 'throw', seat, ...t });
    lastSwing = `last throw power ${t.power.toFixed(2)}, lift ${t.lift.toFixed(2)}`;
  }

  // ---------- The camera ----------

  let eyes: Eyes | null = null;
  let places = new Places(1);
  const guide = sideGuide(stage);
  let bats: Bat[] = [];
  let arms: Arm[] = [];
  let figures: ({ figure: Figure; side: 1 | -1; at: number } | null)[] = [];
  let watching = 1;
  /** How long somebody has said yes. */
  let yes: number | null = null;

  function watchFor(people: number): void {
    watching = people;
    places = new Places(people);
    bats = Array.from({ length: people }, () => new Bat());
    arms = Array.from({ length: people }, () => new Arm());
    figures = [];
  }

  function see({ at, people }: Sight): void {
    if (phones.paused || checking()) return;
    const found = places.sort(people, at, eyes!.width);
    // On the line between two people, one's hand can be taken for the other's.
    const sides = guide.see(!idle(), found, at, eyes!.width);
    found.forEach((b, seat) => {
      const swung = bats[seat]!.see(b, at);
      const thrown = arms[seat]!.see(b, at);
      if (b) {
        const figure = figureOf(b, bats[seat]!);
        const side = swung?.side ?? figures[seat]?.side ?? 1;
        figures[seat] = { figure, side, at: performance.now() };
      }
      if (sides[seat]?.over) return;
      if (pitching(seat)) {
        if (thrown) toss(seat, { power: thrown.power, lift: thrown.lift, side: thrown.side, wound: true });
      } else if (swung) swing(seat, swung, swung.at - cameraLag(eyes!.name));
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
  }

  // ---------- Starting ----------

  /** Set from asking for the camera until the game is on. */
  let starting = false;

  function begin(players: number): void {
    now({ k: 'config', config: config() });
    now({ k: 'start', players, seed: Math.floor(Math.random() * 2 ** 31) });
  }

  /** In the lobby everybody is waiting, and they all have a phone in their hand. */
  function phonesInstead(players: number, why: string): void {
    toast(`${why}. Your phones are the bats instead.`, 6000);
    closeEyes();
    settings.by = 'phones';
    reach = 1;
    showPhones();
    begin(players);
  }

  async function start(players: number): Promise<void> {
    if (starting || !idle()) return;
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
    stage.dataset.players = String(playersNow());
    stage.toggleAttribute('data-duel', settings.duel && playersNow() === 2);
    $('#pair-text').textContent = settings.by === 'camera' ? 'You don’t need a phone with the camera. Without one, scan this and your phone is the bat.' : 'Scan this with your phone. It becomes the bat. Up to 2 of you can play.';
    $<HTMLSelectElement>('#by').value = settings.by;
    $<HTMLSelectElement>('#players').value = String(playersNow());
    $<HTMLSelectElement>('#players').disabled = settings.by === 'phones' && n > 0;
  }

  const phones = new Phones({
    storageKey: 'plokmin:long-gone:room',
    hash: 'bat',
    music: TUNE,
    seats: MOST_PLAYERS,
    pad: batPad,
    qr: $<HTMLCanvasElement>('#qr'),
    joined: (seat) => {
      delete told[seat];
      showPhones();
    },
    left: showPhones,
    press: (button) => void palette.exec(button),
    move: (seat, source, msg) => {
      // With the camera on, a phone in a pocket stays out of it.
      if (msg.t !== 'swing' || settings.by !== 'phones') return;
      if (pitching(seat)) {
        const thrown: Toss = { power: msg.power, lift: msg.lift, side: either(), wound: !phones.isPad(seat) };
        clearTimeout(underhand);
        // Upwards is underhand, unless it was only the arm going back.
        if (thrown.lift > 0.4 && thrown.wound) underhand = window.setTimeout(() => pitching(seat) && toss(seat, thrown), REACH_BACK_MS);
        else toss(seat, thrown);
      }
      else swing(seat, { power: msg.power, lift: msg.lift, side: 1 }, msg.at - screenDelay(), source, msg.seq);
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    action: (id) => id === 'camera' && void palette.exec('check-camera'),
    play: (players, options) => {
      settings.pitches = PITCHES.find((n) => String(n) === options.pitches) ?? settings.pitches;
      settings.level = LEVELS.find((l) => l === options.level) ?? settings.level;
      settings.by = options.by === 'phones' ? 'phones' : 'camera';
      settings.duel = options.versus === 'duel';
      told.length = 0;
      showPhones();
      void start(players);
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

  const choose = (change: () => void) => {
    change();
    // In the lobby these are the host's, and nothing to remember here.
    if (!phones.inLobby) save();
    showChoices();
    now({ k: 'config', config: config() });
    showPhones();
  };
  const free = () => idle() && !starting;

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: free, run: () => start(playersNow()) },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => void now({ k: 'stop' }) },
      { id: 'by', title: 'What the bat is', args: '<camera | phones>', enabled: free, run: (a) => {
        if (a !== 'camera' && a !== 'phones') throw new Error('Choose camera or phones');
        choose(() => (settings.by = a satisfies By));
        if (a === 'phones') closeEyes();
      } },
      { id: 'players', title: 'How many bat', args: '<1 | 2>', enabled: free, run: (a) => {
        if (a !== '1' && a !== '2') throw new Error('Choose 1 or 2');
        choose(() => (settings.players = a === '2' ? 2 : 1));
      } },
      { id: 'versus', title: 'What two players do: bat side by side, or pitch to each other', args: '<side | duel>', enabled: free, run: (a) => {
        if (a !== 'side' && a !== 'duel') throw new Error('Choose side or duel');
        choose(() => (settings.duel = a === 'duel'));
      } },
      { id: 'pitches', title: 'How many pitches a game has', args: `<${PITCHES.join(' | ')}>`, enabled: free, run: (a) => {
        const pitches = PITCHES.find((n) => String(n) === a);
        if (!pitches) throw new Error(`Choose ${PITCHES.join(', ')}`);
        choose(() => (settings.pitches = pitches));
      } },
      { id: 'level', title: 'How hard the scarecrow throws', args: `<${LEVELS.join(' | ')}>`, enabled: free, run: (a) => {
        const level = LEVELS.find((l) => l === a);
        if (!level) throw new Error(`Choose ${LEVELS.join(', ')}`);
        choose(() => (settings.level = level));
      } },
      { id: 'swing', title: 'Swing the bat', args: '[1 | 2]', enabled: () => !idle(), run: (a) => {
        if (a && a !== '1' && a !== '2') throw new Error('Say whose bat: 1 or 2');
        const seat = a === '2' ? 1 : 0;
        // The second key is for a second person, and only then.
        if (pitching(seat)) toss(seat, anything());
        else if (seat < sim.state.players.length) swing(seat, PLAIN, performance.now() - screenDelay());
      } },
      { id: 'pitch', title: 'Throw the ball, for whoever pitches', args: `<${Object.keys(TOSSES).join(' | ')}>`, enabled: () => pitcher(sim.state) !== null, run: (a) => {
        if (!Object.hasOwn(TOSSES, a)) throw new Error(`Choose ${Object.keys(TOSSES).join(', ')}`);
        toss(pitcher(sim.state)!, { ...TOSSES[a as keyof typeof TOSSES], side: either(), wound: false });
      } },
      { id: 'check-camera', title: 'Check the camera, and measure its lag again', enabled: () => (settings.by === 'camera' || phones.inLobby) && !starting && !checking(), run: async () => {
        unlockSound();
        starting = true;
        // The scarecrow waits for it. A game that is on goes on with the new numbers.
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
      { id: 'camera-lag', title: 'Allow for a camera that is behind', args: '<ms>', enabled: () => eyes !== null, run: (a) => {
        saveLag(eyes!.name, milliseconds(a, MOST_LAG));
        $('#allow-late').hidden = true;
        return `Allowing for ${cameraLag(eyes!.name)} ms`;
      } },
      { id: 'screen-delay', title: 'Allow for a TV that is behind, with phones and keys', args: '<ms>', run: (a) => {
        saveScreenDelay(milliseconds(a, MOST_DELAY));
        $('#allow-late').hidden = true;
        return `Allowing for ${screenDelay()} ms`;
      } },
      { id: 'stats', title: 'Show or hide camera and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into a bat', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'checking' ? checking() : c === 'pitching' ? pitcher(sim.state) !== null : !checking() && (c === 'playing') === !idle()),
      keymap: [
        { key: 'escape', run: 'check-stop', when: 'checking' },
        { key: 'enter', run: 'check-go', when: 'checking' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'space', run: 'swing 1', when: 'playing' },
        { key: 'enter', run: 'swing 2', when: 'playing' },
        { key: 'f', run: 'pitch fast', when: 'pitching' },
        { key: 'c', run: 'pitch curve', when: 'pitching' },
        { key: 's', run: 'pitch slow', when: 'pitching' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );

  function milliseconds(text: string, most: number): number {
    const n = Number(text.replace(/\s*ms$/, ''));
    if (text.trim() === '' || !Number.isFinite(n) || n < 0 || n > most) throw new Error(`Give a number of milliseconds from 0 to ${most}`);
    return n;
  }

  // ---------- Fingers and the mouse ----------

  const park = $<HTMLCanvasElement>('#park');
  const view = new ParkView(park);
  playOn(park, {
    playing: () => !idle() && settings.by === 'phones' && !phones.paused,
    stroke: (points, done) => {
      if (!done) return;
      const size = Math.min(park.clientWidth, park.clientHeight);
      const { turn } = sim.state;
      // One park: the pitcher is at the top of it, and the batter at the bottom.
      const seat = !turn ? view.seatAt(points[0]!.x, sim.state.players.length) : points[0]!.y < park.getBoundingClientRect().top + 0.45 * park.clientHeight ? 1 - turn.bat : turn.bat;
      const swiped = swingFromSwipe(points, size);
      const tapped = tapFrom(points, size);
      if (pitching(seat)) {
        if (swiped) toss(seat, { power: swiped.power, lift: swiped.lift, side: points.at(-1)!.x > points[0]!.x ? 1 : -1, wound: false });
        else if (tapped !== null) toss(seat, anything());
      } else if (swiped) swing(seat, { power: swiped.power, lift: swiped.lift, side: 1 }, swiped.t - screenDelay());
      else if (tapped !== null) swing(seat, PLAIN, tapped - screenDelay());
    },
  });

  // ---------- Words and numbers ----------

  function showChoices(): void {
    $<HTMLSelectElement>('#pitches').value = String(settings.pitches);
    $<HTMLSelectElement>('#level').value = settings.level;
    $<HTMLSelectElement>('#versus').value = settings.duel ? 'duel' : 'side';
  }
  showChoices();

  const lamps = (n: number, of: number, name: string) => h('span', { className: `lamps is-${name}`, ariaLabel: `${n} ${name}`, role: 'img' }, ...Array.from({ length: of }, (_, i) => h('i', { className: i < n ? 'is-on' : '' })));

  function card(s: GameState, seat: Seat): HTMLElement {
    const p = s.players[seat]!;
    const role = roleFor(s, seat);
    return h('div', { className: `card${pitcher(s) === seat ? ' is-pitching' : ''}${role && canThrow(s) && pitcher(s) === seat ? ' is-throwing' : ''}`, id: `score-${seat + 1}`, dataset: { player: String(seat + 1) } },
        h('span', { className: 'who' }, playerName(seat)),
        h('b', { ariaLabel: `${p.runs} runs` }, String(p.runs)),
        h('span', { className: 'bases', role: 'img', ariaLabel: `On base: ${p.bases.flatMap((on, i) => (on ? [i + 1] : [])).join(', ') || 'nobody'}` }, ...p.bases.map((on) => h('i', { className: on ? 'is-on' : '' }))),
        h('span', { className: 'counts' }, lamps(p.strikes, 2, 'strikes'), lamps(p.outs, 2, 'outs')),
        role && h('span', { className: 'role' }, role));
  }
  /** A park, with whoever plays in it. `seat` is the batter. */
  function lane(s: GameState, seat: Seat, cards: readonly Seat[]): HTMLElement {
    const call = callFor(s, seat);
    return h('section', { className: 'lane' }, ...cards.map((n) => card(s, n)),
      h('p', { className: 'verdict', role: 'status', hidden: !call, dataset: { tone: call?.tone ?? '' } }, h('strong', {}, call?.title ?? ''), h('span', {}, call?.detail ?? '')));
  }

  let shown = '';
  function showGame(s: GameState): void {
    const on = playing(s);
    const shout = shoutFor(s);
    const key = JSON.stringify([s.phase, s.game, shout, s.config, settings.by, phones.taken, live(s)?.n, pitchText(s), s.players.map((p, n) => [playerName(n), p.runs, p.strikes, p.outs, p.bases, callFor(s, n), roleFor(s, n)])]);
    if (key === shown) return;
    shown = key;
    phones.report(on, finished(s) ? leaders(s) : [], scores(s));
    stage.dataset.phase = s.phase;
    // For whoever plays by script: when the ball is over the plate, on the page's clock.
    const pitch = live(s);
    stage.dataset.arrives = pitch && on ? String(Math.round(origin + pitch.arrives * MS_PER_TICK)) : '';
    stage.toggleAttribute('data-wild', pitch?.kind === 'wild');
    stage.dataset.throws = canThrow(s) ? String(pitcher(s)! + 1) : '';
    $('#panel').hidden = on;
    $('#stop').hidden = !on;
    $('#board').hidden = !on;
    $('#left').textContent = pitchText(s);
    $('#lanes').replaceChildren(...(s.turn ? [lane(s, s.turn.bat, [0, 1])] : s.players.map((_, seat) => lane(s, seat, [seat]))));
    $('#shout').hidden = !shout;
    if ($('#shout').textContent !== shout) $('#shout').textContent = shout;
    if (on) return;
    const best = newBest(s, settings.best);
    if (best !== null) {
      if (settings.best[bestKey(s.config)]) toast('Your most runs yet');
      settings.best = { ...settings.best, [bestKey(s.config)]: best };
      save();
    }
    const panel = panelFor(s, settings.best);
    $('#panel-title').textContent = panel.title;
    $('#panel-text').textContent = panel.text;
    $('#start').firstChild!.textContent = finished(s) ? 'Play again ' : 'Start ';
    // Everybody a little late is the screen or the camera, and one press puts it right.
    const allow = $('#allow-late');
    const [before, most, command] = settings.by === 'camera' && eyes ? [cameraLag(eyes.name), MOST_LAG, 'camera-lag'] : [screenDelay(), MOST_DELAY, 'screen-delay'];
    const to = Math.min(most, Math.max(0, before + (panel.late ?? 0)));
    allow.hidden = panel.late === null || to === before;
    allow.dataset.cmd = `${command} ${to}`;
    allow.textContent = `Allow for that: ${to} ms of lag instead of ${before}`;
  }

  // ---------- Frame loop ----------

  const heard = new Set<string>();
  function hear({ id, kind, seat }: GameEvent): void {
    if (heard.has(id)) return;
    heard.add(id);
    play(kind);
    const cue = CUES[kind];
    if (cue && seat !== null) phones.send(seat, { t: 'cue', kind: cue, force: kind === 'crack' ? 1 : 0.4 });
  }

  function batter(seat: Seat, time: number): Batter {
    const f = figures[seat];
    return { seat, figure: f && time - f.at < LOST_MS ? f.figure : null, side: f?.side ?? 1, swungAt: swungAt[seat] ?? -Infinity };
  }

  function frame(): void {
    const time = performance.now();
    requestAnimationFrame(frame);
    if (phones.paused || checking()) return;
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    const players = s.players.length || playersNow();
    const duel = s.turn ?? (idle() && settings.duel && players === 2 ? { bat: 0 } : null);
    const batters = duel ? [batter(duel.bat, time)] : Array.from({ length: players }, (_, seat) => batter(seat, time));
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), time, batters, pitcher: duel && batter(1 - duel.bat, time) });
    s.events.forEach(hear);
    showGame(s);
    tellPhones(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}, ${sim.replayed} replayed in total`, eyes?.stats ?? 'no camera', eyes ? `allowing for ${cameraLag(eyes.name)} ms${measuredLag(eyes.name) === null ? ', a guess' : ''}` : `${screenDelay()} ms screen delay`, `bat × ${reach}`, lastSwing].filter(Boolean).join('\n');
  }

  if (handheld && !localStorage.getItem(SETTINGS_KEY)) settings.by = 'phones';
  showPhones();
  requestAnimationFrame(frame);
}
