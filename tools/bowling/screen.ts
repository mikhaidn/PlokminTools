/** The big screen: runs the simulation, draws it, and listens to phones and keys. */
import { Phones } from '../../src/motion/phones.ts';
import type { CueKind } from '../../src/motion/protocol.ts';
import { headDirection, type V3 } from '../../src/motion/quat.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { cardOf, finished, initialGame, LENGTHS, MODES, MS_PER_TICK, playerUp, PLAYERS, stepGame, type Config, type GameEvent, type GameState, type Input, type LaneNumber } from './game.ts';
import { aimOf } from './hand.ts';
import { play } from './sound.ts';
import { HOOKS, laneCall, laneHint, newBest, panelFor, phoneStatus, playerName, readSettings, type HookName } from './text.ts';
import { AlleyView, type LaneLook } from './view.ts';

const SETTINGS_KEY = 'plokmin:bowling';
/** Three quarters of a second of history for balls that arrive late. The ball rolls for longer, so nobody sees the pins change their mind. */
const WINDOW = 90;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** A phone that stopped saying where it points is being swiped instead. */
const POSE_LIFE_MS = 600;
/** The keyboard's meter fills and empties in this long. */
const METER_MS = 1700;
/** Space held this long throws when it comes up; a shorter tap leaves the meter running. */
const HELD_MS = 250;

export function startScreen(): void {
  $('#screen').hidden = false;
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));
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
  function laneAt(seat: Seat): LaneNumber | null {
    if (together()) return seat;
    // Two players with a phone each take turns with their own. Otherwise any phone is passed around.
    if (settings.config.mode === 'turns' && settings.config.players === 2 && phones.taken.length === 2) return playerUp(sim.state.lanes[0]!) === seat ? 0 : null;
    return 0;
  }

  /** The keyboard bowls for whoever has no phone. With no phones at all it goes back and forth. */
  function keyboardLane(): LaneNumber | null {
    if (meter) return meter.lane;
    if (!together()) return 0;
    const s = sim.state;
    const free = ([0, 1] as const).filter((n) => !phones.taken.includes(n) && s.lanes[n]!.phase !== 'done');
    // A lane that is ready before one that isn't, then whoever has bowled less.
    const waits = (n: LaneNumber) => (s.lanes[n]!.phase === 'ready' ? 0 : 100) + s.rolls[n]!.length;
    return free.sort((a, b) => waits(a) - waits(b))[0] ?? null;
  }

  const pointing: { arm: V3; at: number }[] = [];
  /** Where each lane's next ball is aimed. */
  const aims = [0, 0];
  let hook: HookName = 'none';
  let meter: { lane: LaneNumber; at: number } | null = null;
  const meterPower = (time: number) => (1 - Math.cos(((time - meter!.at) / METER_MS) * 2 * Math.PI)) / 2;

  // ---------- Phones ----------

  const phoneState = $('#phone-state');
  function showPhones(): void {
    const n = phones.taken.length;
    phoneState.textContent = ['No phone yet', 'Phone connected', 'Two phones connected'][n]!;
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = (together()
      ? ['Both scan this with your phones, for a lane each.', 'One phone is ready. The other player scans the same code.', 'Both phones are ready.']
      : ['Scan this with your phone. It becomes the ball.', 'Your phone is ready.', 'Both phones are ready.'])[n]!;
  }

  const phones = new Phones({
    storageKey: 'plokmin:bowling:room',
    hash: 'ball',
    qr: $<HTMLCanvasElement>('#qr'),
    joined: () => {
      showPhones();
      sendStatus();
    },
    left: (seat) => {
      const lane = laneAt(seat);
      if (lane !== null) now({ k: 'drop', lane });
      showPhones();
      if (sim.state.phase !== 'idle') toast('A phone dropped out. It will reconnect by itself.');
    },
    pose: (seat, q) => {
      const lane = laneAt(seat);
      if (lane === null) return;
      pointing[lane] = { arm: headDirection(q), at: performance.now() };
      if (!sim.state.lanes[lane]?.held) aims[lane] = aimOf(q) ?? aims[lane]!;
    },
    press: (button) => void palette.exec(button),
    move: (seat, source, msg) => {
      const lane = laneAt(seat);
      if (lane === null || msg.t !== 'act') return;
      const { seq, at, aim, power, curve } = msg;
      if (msg.name === 'grip') {
        aims[lane] = aim;
        move(source, seq, at, { k: 'grip', lane, aim });
      } else if (msg.name === 'drop') move(source, seq, at, { k: 'drop', lane });
      else if (msg.name === 'bowl') move(source, seq, at, { k: 'bowl', lane, power, aim, hook: curve });
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
  });

  // ---------- Commands ----------

  const idle = () => sim.state.phase === 'idle';
  function choice<K extends keyof Config>(id: K, title: string, options: readonly Config[K][]) {
    return {
      id,
      title,
      args: `<${options.join(' | ')}>`,
      enabled: idle,
      run: (a: string) => {
        const value = options.find((o) => String(o) === a.toLowerCase());
        if (value === undefined) throw new Error(`Choose ${options.join(', ')}`);
        settings.config = { ...settings.config, [id]: value };
        now({ k: 'config', config: settings.config });
        save();
        showSettings();
      },
    };
  }

  function bowlingLane(): LaneNumber {
    const lane = keyboardLane();
    if (idle()) throw new Error('Start a game first');
    if (lane === null) throw new Error('Both lanes have a phone');
    return lane;
  }

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: idle, run: () => {
        if (!idle()) return;
        unlockSound();
        aims.fill(0);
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
      { id: 'hook', title: 'Hook the next ball; the same way again turns it off', args: '<left | right | none>', enabled: () => !idle(), run: (a) => {
        const to = a.toLowerCase();
        if (to !== 'left' && to !== 'right' && to !== 'none') throw new Error('Hook left, right or none');
        hook = to === hook ? 'none' : to;
      } },
      choice('mode', 'Choose the game: a lane each, taking turns, or alone', MODES),
      choice('players', 'How many take turns', PLAYERS),
      choice('frames', 'How long a game is', LENGTHS),
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 600) throw new Error('Give a number of milliseconds from 0 to 600');
        simulatedLag = n;
        return `Moves now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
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

  // ---------- Words and numbers ----------

  const stage = $('.stage');
  function showSettings(): void {
    const { mode, players, frames } = settings.config;
    stage.dataset.mode = mode;
    stage.dataset.frames = String(frames);
    for (const b of document.querySelectorAll<HTMLElement>('[data-mode-choice]')) b.ariaPressed = String(b.dataset.modeChoice === mode);
    $<HTMLSelectElement>('#players').value = String(players);
    $<HTMLSelectElement>('#frames').value = String(frames);
    showPhones();
    sendStatus();
  }

  function sendStatus(): void {
    for (const seat of phones.taken) phones.send(seat, { t: 'status', ...phoneStatus(sim.state, laneAt(seat)) });
  }

  /** The score sheet over a lane: a row for each player, a box for each frame. */
  function sheet(s: GameState, n: number): HTMLElement[] {
    const lane = s.lanes[n]!;
    return lane.roster.map((player) => {
      const card = cardOf(s, player);
      const up = lane.phase !== 'done' && player === playerUp(lane);
      const frames = card.frames.map((f, i) => {
        const boxes = Array.from({ length: i === s.config.frames - 1 ? 3 : 2 }, (_, k) => h('i', {}, f.marks[k] ?? ''));
        return h('td', { className: up && card.next?.frame === i ? 'is-now' : '' }, h('span', { className: 'marks' }, ...boxes), h('b', {}, f.total === null ? '' : String(f.total)));
      });
      return h('tr', { className: up ? 'is-up' : '', dataset: { player: String(player + 1) } }, h('th', { scope: 'row' }, playerName(s, player)), ...frames, h('td', { className: 'total' }, String(card.total)));
    });
  }

  const boxes = [1, 2].map((n) => ({ root: $(`#lane-${n}`), sheet: $(`#sheet-${n}`), call: $(`#call-${n}`), hint: $(`#hint-${n}`) }));
  let shown = '';
  function showGame(s: GameState): void {
    const playing = s.phase !== 'idle';
    const keys = playing ? keyboardLane() : null;
    const lanes = boxes.map((_, i) => {
      const lane = s.lanes[i];
      if (!lane || !playing) return null;
      const phone = phones.taken.some((seat) => !together() || seat === i);
      return { call: laneCall(s, lane), hint: laneHint(s, lane, phone ? 'phone' : keys === i ? 'keys' : 'later', hook, meter?.lane === i) };
    });
    const key = JSON.stringify([s.phase, s.rolls, s.config, lanes, s.lanes.map((l) => [l.phase, l.up, l.held !== null, l.dropped]), phones.taken]);
    if (key === shown) return;
    shown = key;
    stage.dataset.phase = s.phase;
    $('#panel').hidden = playing;
    $('#stop').hidden = !playing;
    boxes.forEach((box, i) => {
      const lane = lanes[i];
      box.root.hidden = !lane;
      if (!lane) return;
      box.root.dataset.phase = s.lanes[i]!.phase;
      box.sheet.replaceChildren(...sheet(s, i));
      box.call.hidden = !lane.call;
      if (lane.call) {
        box.call.replaceChildren(h('strong', {}, lane.call.title), h('span', {}, lane.call.detail));
        box.call.dataset.tone = lane.call.tone;
      }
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

  const view = new AlleyView($<HTMLCanvasElement>('#alley'));
  const heard = new Set<string>();
  let lastFrame = performance.now();

  const CUES: Partial<Record<GameEvent['kind'], CueKind>> = { pin: 'hit', gutter: 'miss', strike: 'strike' };
  function hear({ id, kind, lane }: GameEvent): void {
    play(kind);
    const cue = CUES[kind];
    // A crash of pins is one thing to feel, however many fall.
    const once = `cue:${id.slice(0, id.lastIndexOf(':'))}`;
    if (!cue || heard.has(once)) return;
    heard.add(once);
    for (const seat of phones.taken) if (laneAt(seat) === lane) phones.send(seat, { t: 'cue', kind: cue });
  }

  function look(n: LaneNumber, time: number): LaneLook {
    const phone = pointing[n] && time - pointing[n].at < POSE_LIFE_MS ? pointing[n] : null;
    const mine = keyboardLane() === n;
    const anyone = mine || phones.taken.some((seat) => laneAt(seat) === n);
    return { aim: anyone ? (sim.state.lanes[n]!.held?.aim ?? aims[n]!) : null, meter: meter?.lane === n ? meterPower(time) : null, arm: phone?.arm ?? null };
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    if (meter && s.lanes[meter.lane]?.phase !== 'ready') meter = null;
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), looks: s.lanes.map((_, n) => look(n as LaneNumber, time)), ms: elapsed });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(e);
    }
    showGame(s);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', lastMove].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showSettings();
  requestAnimationFrame(frame);
}
