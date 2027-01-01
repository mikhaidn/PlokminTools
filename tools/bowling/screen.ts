/** The big screen: runs the simulation, draws it, and listens to phones and keys. */
import { musicCommand } from '../../src/motion/music.ts';
import { Phones } from '../../src/motion/phones.ts';
import type { CueKind } from '../../src/motion/protocol.ts';
import { headDirection, type V3 } from '../../src/motion/quat.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld, playOn } from '../../src/motion/touch.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { comBowler } from './com.ts';
import { cardOf, finished, initialGame, LENGTHS, MODES, MS_PER_TICK, playerUp, PLAYERS, stepGame, type Config, type GameEvent, type GameState, type Input } from './game.ts';
import { ballPad, METER_MS } from './gamepad.ts';
import { aimFromSwipe, aimOf, throwFromSwipe } from './hand.ts';
import { framesShown, gridFor } from './layout.ts';
import { STYLES, type Style } from './moments.ts';
import { TUNE } from './music.ts';
import { feel, play } from './sound.ts';
import { HOOKS, laneCall, laneHint, leaders, newBest, panelFor, phoneStatus, playerName, readSettings, type HookName } from './text.ts';
import { AlleyView, type LaneLook } from './view.ts';

const SETTINGS_KEY = 'plokmin:bowling';
/** Three quarters of a second of history for balls that arrive late. The ball rolls for longer, so nobody sees the pins change their mind. */
const WINDOW = 90;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** A phone that stopped saying where it points is being swiped instead. */
const POSE_LIFE_MS = 600;
/** Space held this long throws when it comes up; a shorter tap leaves the meter running. */
const HELD_MS = 250;

export function startScreen(): void {
  $('#screen').hidden = false;
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY), handheld);
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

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
      // Too late to rewind to, a ball still rolls: it only starts later. Nobody loses a throw to the network.
      const tick = Math.max(sim.oldest, Math.floor(tickAt(time)));
      sim.add({ tick, source, seq, data });
      void sim.state; // replay now, so the count is this move's
      lastMove = `${data.k} arrived ${Math.round(performance.now() - time)} ms after it was made, replayed ${sim.replayed - before} ticks`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Who bowls where ----------

  const together = () => settings.config.mode === 'together';

  /** The lane a phone bowls on, or null when it isn't its turn. */
  function laneAt(seat: Seat): number | null {
    const { mode, players } = settings.config;
    if (together()) return seat < players ? seat : null;
    // With a phone each, players take turns with their own. Otherwise any phone is passed around.
    const own = mode === 'turns' && phones.taken.filter((s) => s < players).length === players;
    return own && playerUp(sim.state.lanes[0]!) !== seat ? null : 0;
  }

  /** Played by swiping on this very screen. */
  const swiping = () => handheld && !phones.taken.length;
  /** Fingers may bowl on any lane without a phone of its own. */
  const forFingers = (lane: number) => !together() || !phones.taken.includes(lane);

  /** The keyboard bowls for whoever has no phone. With no phones at all it goes back and forth. */
  function keyboardLane(): number | null {
    if (meter) return meter.lane;
    if (!together()) return 0;
    const s = sim.state;
    const free = s.lanes.flatMap((l, n) => (phones.taken.includes(n) || l.phase === 'done' ? [] : [n]));
    // A lane that is ready before one that isn't, then whoever has bowled less.
    const waits = (n: number) => (s.lanes[n]!.phase === 'ready' ? 0 : 100) + s.rolls[n]!.length;
    return free.sort((a, b) => waits(a) - waits(b))[0] ?? null;
  }

  const pointing: { arm: V3; at: number }[] = [];
  /** Where each lane's next ball is aimed. */
  const aims = Array.from({ length: MOST_SEATS }, () => 0);
  let hook: HookName = 'none';
  let meter: { lane: number; at: number } | null = null;
  /** The power that each lane's gamepad has wound up, if it is doing that. */
  const windups: (number | null)[] = [];
  const meterPower = (time: number) => (1 - Math.cos(((time - meter!.at) / METER_MS) * 2 * Math.PI)) / 2;

  // ---------- Phones ----------

  const phoneState = $('#phone-state');
  function showPhones(): void {
    const n = phones.taken.length;
    stage.toggleAttribute('data-touch', swiping());
    phoneState.textContent = phones.crew ?? ([swiping() ? 'Swipe to play' : 'No phone yet', '1 phone connected'][n] ?? `${n} phones connected`);
    phoneState.classList.toggle('badge-accent', n > 0);
    const { players } = settings.config;
    $('#pair-text').textContent = swiping() ? 'You can play right here. Other phones can scan this to become the balls.' : n < players ? (players === 1 ? 'Scan this with your phone. It becomes the ball. More people can scan it too, up to 8.' : 'Everyone scans this same code, up to 8 phones.') : players === 1 ? 'You’re in.' : `All ${players} are in.`;
    const joined = $('#joined');
    joined.replaceChildren(...Array.from({ length: players }, (_, i) => h('li', { className: phones.taken.includes(i) ? 'is-here' : '', dataset: { player: String(i + 1) } }, String(i + 1))));
  }

  /** Somebody joined during a game, or while the last result was up. */
  let latecomers = false;
  /** Adds players until everyone with a phone has a place. Taking someone out again is left to people. */
  function makeRoom(): void {
    latecomers = false;
    const wanted = PLAYERS.find((n) => n > (phones.taken.at(-1) ?? 0));
    if (!wanted || wanted <= settings.config.players) return;
    configure({ players: wanted });
  }

  const stage = $('.stage');
  const phones = new Phones({
    storageKey: 'plokmin:bowling:room',
    hash: 'ball',
    music: TUNE,
    seats: MOST_SEATS,
    qr: $<HTMLCanvasElement>('#qr'),
    pad: ballPad,
    com: comBowler(() => ({ state: sim.state, laneAt })),
    joined: () => {
      if (idle() && !finished(sim.state)) makeRoom();
      else latecomers = true;
      showPhones();
      sendStatus();
    },
    left: (seat) => {
      const lane = laneAt(seat);
      if (lane !== null) {
        now({ k: 'drop', lane });
        windups[lane] = null;
      }
      showPhones();
      if (sim.state.phase !== 'idle') toast(phones.dropText(seat));
    },
    pose: (seat, q) => {
      const lane = laneAt(seat);
      if (lane === null) return;
      pointing[lane] = { arm: headDirection(q), at: performance.now() };
      if (!sim.state.lanes[lane]?.held) aims[lane] = aimOf(q) ?? aims[lane]!;
    },
    aim: (seat, x, y) => {
      const lane = laneAt(seat);
      if (lane === null) return;
      aims[lane] = x;
      windups[lane] = y < 0 ? null : y;
    },
    press: (button) => void palette.exec(button),
    move: (seat, source, msg) => {
      const lane = laneAt(seat);
      if (lane === null || msg.t !== 'act') return;
      const { seq, at, aim, power, curve } = msg;
      if (msg.name === 'grip') {
        aims[lane] = aim;
        move(source, seq, at, { k: 'grip', lane, aim });
      } else if (msg.name === 'step') move(source, seq, at, { k: 'step', lane, way: aim });
      else if (msg.name === 'set') move(source, seq, at, { k: 'set', lane });
      else if (msg.name === 'drop') move(source, seq, at, { k: 'drop', lane });
      else if (msg.name === 'bowl') move(source, seq, at, { k: 'bowl', lane, power, aim, hook: curve });
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: async (players, { frames, style }) => {
      setStyle(STYLES.find((s) => s === style) ?? settings.style);
      configure({ mode: 'together', players: PLAYERS.find((n) => n === players) ?? 1, frames: LENGTHS.find((n) => String(n) === frames) ?? settings.config.frames });
      await palette.exec('start');
    },
  });

  // After the phones: in the lobby they bring everybody's colors.
  const alley = $<HTMLCanvasElement>('#alley');
  const view = new AlleyView(alley);

  // ---------- Commands ----------

  const idle = () => sim.state.phase === 'idle';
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
      enabled: idle,
      run: (a: string) => {
        const value = options.find((o) => String(o) === a.toLowerCase());
        if (value === undefined) throw new Error(`Choose ${options.join(', ')}`);
        configure({ [id]: value });
      },
    };
  }

  /** Anime mode is a file of its own that only loads here, so a weak TV that plays without it has nothing to carry. */
  function setStyle(style: Style): void {
    settings.style = style;
    save();
    showStyle();
  }
  function showStyle(): void {
    const { style } = settings;
    $<HTMLSelectElement>('#style').value = style;
    if (style === 'normal') {
      view.drama = null;
      delete stage.dataset.style;
    } else if (!view.drama) {
      import('./anime.ts').then(
        ({ Anime }) => {
          // It may have been turned off meanwhile.
          if (settings.style !== 'anime' || view.drama) return;
          view.drama = new Anime(stage);
          stage.dataset.style = style;
        },
        () => toast('Anime mode could not be loaded'),
      );
    }
  }

  function bowlingLane(): number {
    const lane = keyboardLane();
    if (idle()) throw new Error('Start a game first');
    if (lane === null) throw new Error('Every lane has a phone');
    return lane;
  }

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: idle, run: () => {
        if (!idle()) return;
        if (latecomers) makeRoom();
        unlockSound();
        aims.fill(0);
        windups.length = 0;
        now({ k: 'start' });
      } },
      { id: 'stop', title: 'Stop playing', enabled: () => !idle(), run: () => {
        meter = null;
        now({ k: 'stop' });
      } },
      { id: 'bowl', title: 'Start the power meter, then again to let go', args: '[power 0-100]', argsOptional: true, enabled: () => !idle(), run: (a) => {
        const given = a === '' ? null : Number(a) / 100;
        if (given !== null && !(given >= 0 && given <= 1)) throw new Error('Give a power from 0 to 100, or nothing for the meter');
        const lane = bowlingLane();
        if (sim.state.lanes[lane]!.phase !== 'ready') return;
        const time = performance.now();
        const aim = aims[lane]!;
        if (given === null && !meter) {
          meter = { lane, at: time };
          return move('keys', inputs++, time, { k: 'grip', lane, aim });
        }
        const power = given ?? meterPower(time);
        meter = null;
        move('keys', inputs++, time, { k: 'bowl', lane, power, aim, hook: HOOKS[hook] });
      } },
      { id: 'aim', title: 'Aim the next ball', args: '<left | right | -100 to 100>', enabled: () => !idle(), run: (a) => {
        const lane = bowlingLane();
        const step = { left: -0.04, right: 0.04 }[a.toLowerCase()];
        const to = step === undefined ? Number(a) / 100 : aims[lane]! + step;
        if (a === '' || !Number.isFinite(to)) throw new Error('Aim left, right, or a number from -100 to 100');
        aims[lane] = Math.min(1, Math.max(-1, to));
      } },
      { id: 'step', title: 'Step to the side before bowling', args: '<left | right> [lane]', enabled: () => !idle(), run: (a) => {
        const [side = '', on] = a.toLowerCase().split(/\s+/);
        const way = { left: -1, right: 1 }[side];
        if (!way) throw new Error('Step left or right');
        const lane = on === undefined ? bowlingLane() : Number(on) - 1;
        if (!sim.state.lanes[lane]) throw new Error('There is no such lane');
        move('keys', inputs++, performance.now(), { k: 'step', lane, way });
      } },
      { id: 'hook', title: 'Hook the next ball; the same way again turns it off', args: '<left | right | none>', enabled: () => !idle(), run: (a) => {
        const to = a.toLowerCase();
        if (to !== 'left' && to !== 'right' && to !== 'none') throw new Error('Hook left, right or none');
        hook = to === hook ? 'none' : to;
      } },
      choice('mode', 'Choose the lanes: one each, or one to share', MODES),
      choice('players', 'How many play', PLAYERS),
      choice('frames', 'How long a game is', LENGTHS),
      { id: 'style', title: 'Anime mode on or off, also during a game', args: `<${STYLES.join(' | ')}>`, run: (a) => {
        const style = STYLES.find((s) => s === a.toLowerCase());
        if (!style) throw new Error(`Choose ${STYLES.join(', ')}`);
        setStyle(style);
      } },
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 600) throw new Error('Give a number of milliseconds from 0 to 600');
        simulatedLag = n;
        return `Moves now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into a ball', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'playing') === !idle(),
      keymap: [
        { key: 'space', run: 'bowl', when: 'playing' },
        { key: 'left', run: 'aim left', when: 'playing' },
        { key: 'right', run: 'aim right', when: 'playing' },
        { key: 'q', run: 'step left', when: 'playing' },
        { key: 'e', run: 'step right', when: 'playing' },
        { key: 'a', run: 'hook left', when: 'playing' },
        { key: 'd', run: 'hook right', when: 'playing' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );
  // Tap Space twice, or hold it and let go. Its own repeats are neither.
  document.addEventListener('keydown', (e) => e.key === ' ' && e.repeat && !idle() && e.preventDefault(), true);
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ' && meter && performance.now() - meter.at > HELD_MS) void palette.exec('bowl');
  });

  // ---------- Fingers on the lanes ----------

  playOn(alley, {
    playing: () => !idle(),
    stroke: (points, done) => {
      const { left, top, width, height } = alley.getBoundingClientRect();
      const { lanes } = sim.state;
      const { cols, rows } = gridFor(lanes.length, width, height);
      const [w, tall] = [width / cols, height / rows];
      const n = Math.floor((points[0]!.y - top) / tall) * cols + Math.floor((points[0]!.x - left) / w);
      if (lanes[n]?.phase !== 'ready' || !forFingers(n)) return;
      const size = Math.min(w, tall);
      // The line on the lane follows the finger, and is straight again for the next ball.
      aims[n] = done ? 0 : (aimFromSwipe(points, size) ?? 0);
      const thrown = done ? throwFromSwipe(points, size) : null;
      if (thrown) move('touch', inputs++, points.at(-1)!.t, { k: 'bowl', lane: n, ...thrown });
    },
  });

  // ---------- Words and numbers ----------

  function showSettings(): void {
    const { mode, players, frames } = settings.config;
    stage.dataset.mode = mode;
    for (const b of document.querySelectorAll<HTMLElement>('[data-mode-choice]')) b.ariaPressed = String(b.dataset.modeChoice === mode);
    $<HTMLSelectElement>('#players').value = String(players);
    $<HTMLSelectElement>('#frames').value = String(frames);
    showPhones();
    sendStatus();
  }

  function sendStatus(): void {
    for (const seat of phones.taken) phones.send(seat, { t: 'status', ...phoneStatus(sim.state, seat, laneAt(seat)) });
  }

  /** The size of one lane's part of the screen, and whether its score sheet has to be a small one. */
  function places(s: GameState): { cols: number; rows: number; compact: boolean; room: number } {
    const { cols, rows } = gridFor(s.lanes.length, stage.clientWidth, stage.clientHeight);
    const [w, tall] = [stage.clientWidth / cols, stage.clientHeight / rows];
    const roomy = Math.floor((w - 200) / 53);
    const compact = roomy < s.config.frames || tall < 420 || s.lanes[0]!.roster.length > 4;
    return { cols, rows, compact, room: compact ? Math.floor((w - 150) / 33) : roomy };
  }

  /** The score sheet over a lane: a row for each player, a box for each frame there is room for. */
  function sheet(s: GameState, n: number, room: number): HTMLElement[] {
    const lane = s.lanes[n]!;
    const last = s.config.frames - 1;
    const now = Math.min(...lane.roster.map((p) => cardOf(s, p).next?.frame ?? last));
    const { from, to } = framesShown(s.config.frames, now, room);
    return lane.roster.map((player) => {
      const card = cardOf(s, player);
      const up = lane.phase !== 'done' && player === playerUp(lane);
      const frames = card.frames.slice(from, to).map((f, k) => {
        const i = from + k;
        const boxes = Array.from({ length: i === last ? 3 : 2 }, (_, k) => h('i', {}, f.marks[k] ?? ''));
        return h('td', { className: up && card.next?.frame === i ? 'is-now' : '' }, h('span', { className: 'marks' }, ...boxes), h('b', {}, f.total === null ? '' : String(f.total)));
      });
      return h('tr', { className: up ? 'is-up' : '', dataset: { player: String(player + 1) } }, h('th', { scope: 'row' }, playerName(s, player)), ...frames, h('td', { className: 'total' }, String(card.total)));
    });
  }

  const boxes = Array.from({ length: MOST_SEATS }, (_, i) => {
    const rows = h('tbody', { id: `sheet-${i + 1}` });
    const call = h('div', { id: `call-${i + 1}`, className: 'lane-call', role: 'status', ariaLive: 'polite', hidden: true });
    const hint = h('p', { id: `hint-${i + 1}`, className: 'lane-hint', hidden: true });
    const foot = (way: 'left' | 'right') => h('button', { className: 'btn', type: 'button', ariaLabel: `Step ${way}`, dataset: { cmd: `step ${way} ${i + 1}` } }, way === 'left' ? '◀' : '▶');
    const feet = h('div', { className: 'lane-feet', hidden: true }, foot('left'), foot('right'));
    return { root: h('section', { id: `lane-${i + 1}`, className: 'lane', ariaLabel: `Lane ${i + 1}`, hidden: true }, h('table', { className: 'sheet' }, rows), call, hint, feet), sheet: rows, call, hint, feet };
  });
  const lanesBox = $('#lanes');
  lanesBox.append(...boxes.map((b) => b.root));
  let shown = '';
  function showGame(s: GameState): void {
    const playing = s.phase !== 'idle';
    const keys = playing ? keyboardLane() : null;
    const lanes = boxes.map((_, i) => {
      const lane = s.lanes[i];
      if (!lane || !playing) return null;
      const seat = phones.taken.find((n) => laneAt(n) === i) ?? phones.taken.find((n) => !together() || n === i);
      return { call: laneCall(s, lane), hint: seat !== undefined && phones.isCom(seat) ? '' : laneHint(s, lane, seat !== undefined ? (phones.isPad(seat) ? 'pad' : 'phone') : swiping() ? 'touch' : keys === i ? 'keys' : 'later', hook, meter?.lane === i, (text) => (seat === undefined ? text : phones.words(seat, text))) };
    });
    const place = places(s);
    const key = JSON.stringify([place, s.phase, s.rolls, s.config, lanes, s.lanes.map((l) => [l.phase, l.up, l.aimed, l.held !== null, l.dropped]), phones.taken]);
    if (key === shown) return;
    shown = key;
    phones.report(playing, finished(s) ? leaders(s) : [], s.rolls.map((_, p) => cardOf(s, p).total));
    stage.dataset.phase = s.phase;
    $('#panel').hidden = playing;
    $('#stop').hidden = !playing;
    lanesBox.style.setProperty('--cols', String(place.cols));
    lanesBox.style.setProperty('--rows', String(place.rows));
    lanesBox.classList.toggle('is-compact', place.compact);
    boxes.forEach((box, i) => {
      const lane = lanes[i];
      box.root.hidden = !lane;
      if (!lane) return;
      box.root.dataset.phase = s.lanes[i]!.phase;
      box.sheet.replaceChildren(...sheet(s, i, place.room));
      box.call.hidden = !lane.call;
      if (lane.call) {
        box.call.replaceChildren(h('strong', {}, lane.call.title), h('span', {}, lane.call.detail));
        box.call.dataset.tone = lane.call.tone;
      }
      box.feet.hidden = !swiping() || s.lanes[i]!.phase !== 'ready';
      box.hint.hidden = !lane.hint;
      box.hint.textContent = lane.hint;
    });
    if (!playing) {
      const best = newBest(s, settings.best);
      if (best !== null) {
        if (settings.best[s.config.frames]) toast('Your best score yet');
        settings.best = { ...settings.best, [s.config.frames]: best };
        save();
      }
      const panel = panelFor(s, settings.best);
      $('#panel-title').textContent = panel.title;
      $('#panel-text').textContent = panel.text;
      $('#start').firstChild!.textContent = finished(s) ? 'Play again ' : 'Start ';
    }
    sendStatus();
  }

  // ---------- Frame loop ----------

  const heard = new Set<string>();
  let lastFrame = performance.now();

  const CUES: Partial<Record<GameEvent['kind'], CueKind>> = { pin: 'hit', gutter: 'miss', strike: 'strike' };
  function hear({ id, kind, lane }: GameEvent): void {
    // A crash of pins is one thing to feel, however many fall.
    const once = `cue:${id.slice(0, id.lastIndexOf(':'))}`;
    const first = !heard.has(once);
    heard.add(once);
    const { speed } = sim.state.lanes[lane]!;
    play(kind, speed, first);
    if (kind === 'pin' && first) view.jolt(lane, speed);
    const cue = CUES[kind];
    if (!cue || !first) return;
    if (swiping()) feel(cue);
    for (const seat of phones.taken) if (laneAt(seat) === lane) phones.send(seat, { t: 'cue', kind: cue });
  }

  function look(n: number, time: number): LaneLook {
    const phone = pointing[n] && time - pointing[n].at < POSE_LIFE_MS ? pointing[n] : null;
    const mine = keyboardLane() === n || swiping();
    const anyone = mine || phones.taken.some((seat) => laneAt(seat) === n);
    return { aim: anyone ? (sim.state.lanes[n]!.held?.aim ?? aims[n]!) : null, meter: meter?.lane === n ? meterPower(time) : (windups[n] ?? null), arm: phone?.arm ?? null };
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    if (phones.paused) return void requestAnimationFrame(frame);
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    if (meter && s.lanes[meter.lane]?.phase !== 'ready') meter = null;
    // Before drawing, so that a hit is in the very picture it happens in.
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e);
    }
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), looks: s.lanes.map((_, n) => look(n, time)), ms: elapsed });
    showGame(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', lastMove].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showSettings();
  showStyle();
  requestAnimationFrame(frame);
}
