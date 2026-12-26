/** The big screen: runs the lake, draws it, and listens to phones, fingers and keys. */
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
import { comAngler } from './com.ts';
import { kilos } from './fish.ts';
import { METER_MS, rodPad } from './gamepad.ts';
import { finished, initialLake, LENGTHS, MS_PER_TICK, ranking, stepLake, totalOf, type GameEvent, type Input, type LakeState } from './lake.ts';
import { TUNE } from './music.ts';
import { makeReel } from './reel.ts';
import { aimFromSwipe, aimOf, castFromSwipe, leanFrom, type Lean } from './rod.ts';
import { feel, play } from './sound.ts';
import { announce, clockText, hint, leaders, nameOf, newBest, panelFor, phoneStatus, readSettings, rodView, type Announcement } from './text.ts';
import { LakeView, type RodLook } from './view.ts';

const SETTINGS_KEY = 'plokmin:fishing';
/** Three quarters of a second of history for moves that arrive late. */
const WINDOW = 45;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 20;
/** A phone that stopped saying where it points is being swiped instead. */
const POSE_LIFE_MS = 600;
const HELD_MS = 250;
/** How far one press of the arrow turns the reel. Held down, it repeats. */
const NOTCH = 0.12;
/** How often a phone hears that its line got a little tighter. */
const TENSION_MS = 90;
const NEWS_MS = 3800;

export function startScreen(): void {
  $('#screen').hidden = false;
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

  // ---------- Simulation and clock ----------

  const sim = new Rollback<LakeState, Input>(initialLake(settings.config), stepLake, WINDOW);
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
      // Too late to rewind to, it still counts, only later. Nobody loses a cast to the network.
      const tick = Math.max(sim.oldest, Math.floor(tickAt(time)));
      sim.add({ tick, source, seq, data });
      void sim.state; // replay now, so the count is this move's
      lastMove = `${data.k} arrived ${Math.round(performance.now() - time)} ms after it was made, replayed ${sim.replayed - before} ticks`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Who fishes with what ----------

  const idle = () => sim.state.phase === 'idle';
  /** Played with fingers on this very screen, rather than the keyboard. */
  let fingers = handheld;
  /** Whoever has no phone plays right here. */
  function hereSeat(): Seat | null {
    const free = sim.state.lines.findIndex((_, seat) => !phones.taken.includes(seat));
    return free < 0 ? null : free;
  }

  const pointing: { arm: V3; at: number }[] = [];
  /** Where each rod points. */
  const aims = Array.from({ length: MOST_SEATS }, () => 0);
  /** The power that each gamepad has wound up, if it is casting. */
  const windups: (number | null)[] = [];
  let hereLean: Lean = 0;
  let meter: { seat: Seat; at: number } | null = null;
  const meterPower = (time: number) => (1 - Math.cos(((time - meter!.at) / METER_MS) * 2 * Math.PI)) / 2;

  // ---------- Phones ----------

  const stage = $('.stage');
  const phoneState = $('#phone-state');
  function showPhones(): void {
    const n = phones.taken.length;
    const swiping = handheld && !n;
    stage.toggleAttribute('data-touch', swiping);
    phoneState.textContent = phones.crew ?? ([swiping ? 'Swipe to play' : 'No phone yet', '1 phone connected'][n] ?? `${n} phones connected`);
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = swiping ? 'You can play right here. Other phones can scan this to become rods.' : n ? `${n === 1 ? '1 rod is' : `${n} rods are`} ready. Up to 8 can fish.` : 'Everyone scans this same code. Their phones become the rods.';
  }

  const CUES: Partial<Record<GameEvent['kind'], CueKind>> = { nibble: 'block', bite: 'strike', hook: 'hit', run: 'struck', snap: 'clash', loose: 'miss', missed: 'miss', land: 'hit' };
  /** What each phone was last told, so that it hears only what's new. */
  const told: { status?: string; line?: string; phase?: string; at: number }[] = [];
  function tellPhones(s: LakeState, time: number): void {
    for (const seat of phones.taken) {
      const last = (told[seat] ??= { at: 0 });
      const status = phoneStatus(s, seat);
      const words = JSON.stringify(status);
      if (words !== last.status) phones.send(seat, { t: 'status', ...status });
      last.status = words;
      const view = rodView(s, seat);
      const [line, phase] = [JSON.stringify(view), `${view.phase}${view.run}`];
      if (line === last.line || (phase === last.phase && time - last.at < TENSION_MS)) continue;
      phones.tell(seat, view);
      Object.assign(last, { line, phase, at: time });
    }
  }

  const phones = new Phones({
    storageKey: 'plokmin:fishing:room',
    hash: 'rod',
    music: TUNE,
    seats: MOST_SEATS,
    qr: $<HTMLCanvasElement>('#qr'),
    pad: rodPad,
    com: comAngler(() => sim.state),
    joined: (seat) => {
      delete told[seat];
      if (!idle() && !sim.state.lines[seat]) now({ k: 'join', seat });
      showPhones();
    },
    left: (seat) => {
      windups[seat] = null;
      showPhones();
      if (!idle()) toast(phones.dropText(seat));
    },
    pose: (seat, q) => {
      pointing[seat] = { arm: headDirection(q), at: performance.now() };
      aims[seat] = aimOf(q) ?? aims[seat]!;
    },
    aim: (seat, x, y) => {
      aims[seat] = x;
      windups[seat] = y < 0 ? null : y;
    },
    press: (button) => void palette.exec(button),
    move: (seat, source, msg) => {
      if (msg.t !== 'act') return;
      const { seq, at, aim, power } = msg;
      if (msg.name === 'cast') move(source, seq, at, { k: 'cast', seat, power, aim });
      else if (msg.name === 'reel') move(source, seq, at, { k: 'reel', seat, turns: power });
      else if (msg.name === 'pull') move(source, seq, at, { k: 'pull', seat });
      else if (msg.name === 'lean') move(source, seq, at, { k: 'lean', seat, way: Math.sign(aim) as Lean });
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    play: (players, { minutes }) => {
      if (minutes) setMinutes(minutes);
      begin(players);
    },
  });

  // ---------- Commands ----------

  function setMinutes(to: string): void {
    const minutes = LENGTHS.find((n) => String(n) === to);
    if (!minutes) throw new Error(`Choose one of: ${LENGTHS.join(', ')}`);
    settings.config = { minutes };
    now({ k: 'config', config: settings.config });
    save();
  }
  function begin(players: number): void {
    aims.fill(0);
    windups.length = 0;
    hereLean = 0;
    meter = null;
    now({ k: 'start', players, seed: Math.floor(Math.random() * 2 ** 31) });
  }
  /** The seat that plays right here, if it can do something now. */
  function here(): Seat {
    if (idle()) throw new Error('Start a game first');
    const seat = hereSeat();
    if (seat === null) throw new Error('Everybody has a phone');
    return seat;
  }

  const palette = installPalette(
    [
      { id: 'start', title: 'Start fishing', enabled: idle, run: () => {
        if (!idle()) return;
        unlockSound();
        begin(Math.max(1, (phones.taken.at(-1) ?? 0) + 1));
      } },
      { id: 'stop', title: 'Stop fishing', enabled: () => !idle(), run: () => {
        meter = null;
        now({ k: 'stop' });
      } },
      { id: 'cast', title: 'Start the cast, then again to let go', args: '[power 0-100]', argsOptional: true, enabled: () => !idle(), run: (a) => {
        const given = a === '' ? null : Number(a) / 100;
        if (given !== null && !(given >= 0 && given <= 1)) throw new Error('Give a power from 0 to 100, or nothing for the meter');
        const seat = here();
        if (sim.state.phase !== 'fishing' || sim.state.lines[seat]!.phase !== 'in') return;
        fingers = false;
        const time = performance.now();
        if (given === null && !meter) return void (meter = { seat, at: time });
        const power = given ?? meterPower(time);
        meter = null;
        move('here', inputs++, time, { k: 'cast', seat, power, aim: aims[seat]! });
      } },
      { id: 'aim', title: 'Turn the rod: aims a cast, and leans against a fish', args: '<left | right | -100 to 100>', enabled: () => !idle(), run: (a) => {
        const seat = here();
        const step = { left: -0.06, right: 0.06 }[a.toLowerCase()];
        const to = step === undefined ? Number(a) / 100 : aims[seat]! + step * (sim.state.lines[seat]!.phase === 'fight' ? 5 : 1);
        if (a === '' || !Number.isFinite(to)) throw new Error('Aim left, right, or a number from -100 to 100');
        aims[seat] = Math.min(1, Math.max(-1, to));
        const lean = leanFrom(aims[seat], hereLean);
        if (lean === hereLean) return;
        hereLean = lean;
        move('here', inputs++, performance.now(), { k: 'lean', seat, way: lean });
      } },
      { id: 'reel', title: 'Wind the reel', args: '[turns]', argsOptional: true, enabled: () => !idle(), run: (a) => {
        const turns = a === '' ? NOTCH : Number(a);
        if (!(turns > 0 && turns <= 1)) throw new Error('Give a part of a turn, up to 1');
        move('here', inputs++, performance.now(), { k: 'reel', seat: here(), turns });
      } },
      { id: 'minutes', title: 'How long a game is', args: `<${LENGTHS.join(' | ')}>`, enabled: idle, run: setMinutes },
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        const n = Number(a.replace(/\s*ms$/, ''));
        if (a === '' || !Number.isFinite(n) || n < 0 || n > 600) throw new Error('Give a number of milliseconds from 0 to 600');
        simulatedLag = n;
        return `Moves now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into a rod', run: async () => {
        await navigator.clipboard.writeText(phones.url);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'playing') === !idle(),
      keymap: [
        { key: 'space', run: 'cast', when: 'playing' },
        { key: 'left', run: 'aim left', when: 'playing' },
        { key: 'right', run: 'aim right', when: 'playing' },
        { key: 'down', run: 'reel', when: 'playing' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );
  // Tap Space twice, or hold it and let go. Its own repeats are neither.
  document.addEventListener('keydown', (e) => e.key === ' ' && e.repeat && !idle() && e.preventDefault(), true);
  document.addEventListener('keyup', (e) => {
    if (e.key === ' ' && meter && performance.now() - meter.at > HELD_MS) void palette.exec('cast');
  });

  // ---------- Fingers on the lake ----------

  const lake = $<HTMLCanvasElement>('#lake');
  playOn(lake, {
    playing: () => !idle(),
    stroke: (points, done) => {
      const seat = hereSeat();
      if (seat === null || sim.state.lines[seat]!.phase !== 'in') return;
      const size = Math.min(lake.clientWidth, lake.clientHeight);
      aims[seat] = aimFromSwipe(points, size) ?? 0;
      const how = done ? castFromSwipe(points, size) : null;
      if (!how) return;
      fingers = true;
      meter = null;
      move('here', inputs++, points.at(-1)!.t, { k: 'cast', seat, ...how });
    },
  });
  const dial = $('#deck-dial');
  const winding = () => {
    const seat = idle() ? null : hereSeat();
    return seat !== null && ['out', 'bite', 'fight'].includes(sim.state.lines[seat]!.phase);
  };
  const reel = makeReel(dial, {
    wanted: winding,
    wound: (turns) => move('here', inputs++, performance.now(), { k: 'reel', seat: hereSeat()!, turns }),
  });
  dial.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

  // ---------- Words and numbers ----------

  const creels = Array.from({ length: MOST_SEATS }, (_, i) => {
    const [name, total] = [h('span'), h('b')];
    const root = h('li', { id: `creel-${i + 1}`, dataset: { player: String(i + 1) }, hidden: true }, name, total);
    return { root, name, total };
  });
  $('#creels').append(...creels.map((c) => c.root));

  const text = (el: HTMLElement, to: string) => el.textContent !== to && (el.textContent = to);
  function showCreels(s: LakeState): void {
    const n = s.lines.length;
    const most = Math.max(...s.lines.map(totalOf));
    const gap = n > 1 ? view.footX(1, n) - view.footX(0, n) : Infinity;
    creels.forEach(({ root, name, total }, seat) => {
      const line = s.lines[seat];
      root.hidden = !line;
      if (!line) return;
      root.style.setProperty('--at', `${view.footX(seat, n)}px`);
      root.style.setProperty('--room', `${Math.min(gap - 8, 190)}px`);
      root.dataset.line = line.phase;
      root.classList.toggle('is-ahead', most > 0 && totalOf(line) === most);
      text(name, nameOf(s, seat));
      text(total, kilos(totalOf(line)));
    });
  }

  let news: (Announcement & { until: number }) | null = null;
  function showNews(s: LakeState, time: number): void {
    if (news && time > news.until) news = null;
    // In the lobby there is no panel to say how it went.
    const after = finished(s) && 'lobby' in document.documentElement.dataset ? panelFor(s, settings.best) : null;
    const shown = after ? { title: after.title, detail: after.text } : news;
    $('#news').hidden = !shown;
    if (!shown) return;
    text($('#news-title'), shown.title);
    text($('#news-detail'), shown.detail);
  }

  let drawn = '';
  function showGame(s: LakeState, time: number): void {
    const playing = !idle();
    phones.report(playing, finished(s) ? leaders(s) : [], s.lines.map(totalOf));
    tellPhones(s, time);
    showCreels(s);
    showNews(s, time);

    const clock = clockText(s);
    $('#clock').hidden = !clock;
    text($('#clock-title'), clock?.title ?? '');
    text($('#clock-detail'), clock?.detail ?? '');
    const seat = playing ? hereSeat() : null;
    const line = seat === null ? '' : hint(s, seat, fingers ? 'touch' : 'keys', meter !== null);
    $('#hint').hidden = !line;
    text($('#hint'), line);
    const dialled = fingers && winding();
    if (dial.hidden === dialled) {
      dial.hidden = !dialled;
      reel.letGo();
    }

    const key = JSON.stringify([s.phase, s.game, s.config, phones.taken]);
    if (key === drawn) return;
    drawn = key;
    stage.dataset.phase = s.phase;
    $('#panel').hidden = playing;
    $('#stop').hidden = !playing;
    if (playing) return;
    const best = newBest(s, settings.best);
    if (best !== null) {
      if (settings.best[s.config.minutes]) toast('Your best catch yet');
      settings.best = { ...settings.best, [s.config.minutes]: best };
      save();
    }
    const panel = panelFor(s, settings.best);
    text($('#panel-title'), panel.title);
    text($('#panel-text'), panel.text);
    const results = $('#results');
    results.hidden = !finished(s) || s.lines.length < 2;
    results.replaceChildren(...ranking(s).map((r) => h('li', { dataset: { player: String(r.seat + 1) } }, h('strong', {}, nameOf(s, r.seat)), h('span', {}, `${r.count} fish`), h('b', {}, kilos(r.total)))));
    $<HTMLSelectElement>('#minutes').value = String(s.config.minutes);
    $('#start').firstChild!.textContent = finished(s) ? 'Fish again ' : 'Start ';
  }

  // ---------- Frame loop ----------

  const view = new LakeView(lake);
  const heard = new Set<string>();

  function hear(s: LakeState, e: GameEvent, time: number): void {
    play(e.kind);
    const told = announce(s, e);
    if (told) news = { ...told, until: time + NEWS_MS };
    const cue = CUES[e.kind];
    if (!cue || e.seat === null) return;
    if (phones.taken.includes(e.seat)) phones.send(e.seat, { t: 'cue', kind: cue });
    else if (handheld) feel(cue);
  }

  function look(seat: Seat, time: number): RodLook {
    const phone = pointing[seat] && time - pointing[seat].at < POSE_LIFE_MS ? pointing[seat] : null;
    return { arm: phone?.arm ?? null, aim: aims[seat]!, meter: meter?.seat === seat ? meterPower(time) : (windups[seat] ?? null) };
  }

  function frame(): void {
    const time = performance.now();
    if (phones.paused) return void requestAnimationFrame(frame);
    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    if (meter && s.lines[meter.seat]?.phase !== 'in') meter = null;
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), looks: s.lines.map((_, seat) => look(seat, time)) });
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      hear(s, e, time);
    }
    showGame(s, time);
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', lastMove].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showPhones();
  requestAnimationFrame(frame);
}
