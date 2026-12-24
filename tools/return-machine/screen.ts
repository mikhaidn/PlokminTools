/** The big screen: runs the simulation, draws it, and listens to phones and keys. */
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { host, type Link } from './engine/link.ts';
import { readToScreen, type ToPhone } from './engine/protocol.ts';
import type { Quat } from './engine/quat.ts';
import { nlerp } from './engine/quat.ts';
import { qrMatrix } from './engine/qr.ts';
import { Rollback } from './engine/rollback.ts';
import { isSecret, newSecret } from './engine/room.ts';
import { play, toggleMute, unlockSound } from './sound.ts';
import { callFor, coach, readSettings } from './text.ts';
import type { Vec } from './tennis/physics.ts';
import { initialState, LEVELS, MS_PER_TICK, SET_SIZE, step, summarise, SWING_LEAD, type Config, type Input, type SimState } from './tennis/sim.ts';
import { CourtView } from './tennis/view.ts';

const SETTINGS_KEY = 'plokmin:return-machine';
const SECRET_KEY = 'plokmin:return-machine:room';
/** Three quarters of a second of history: a swing can be this late and still count. */
const WINDOW = 90;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** How long a rewind takes to settle on screen. */
const SLIP_MS = 70;
const TRAIL = 14;
const NO_SLIP: Vec = { x: 0, y: 0, z: 0 };

export function startScreen(): void {
  $('#screen').hidden = false;
  const settings = readSettings(localStorage.getItem(SETTINGS_KEY));
  const save = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

  // ---------- Simulation and clock ----------

  const sim = new Rollback<SimState, Input>(initialState(Date.now(), settings.config), step, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });

  let simulatedLag = 0;
  let lastSwing = '';
  /** `time` is when the swing peaked on this page's clock; it may be well in the past. */
  function swing(source: string, seq: number, time: number, power: number, lift: number): void {
    const arrive = () => {
      const peak = tickAt(time - settings.screenLag);
      const before = sim.replayed;
      const added = sim.add({ tick: Math.floor(peak) - SWING_LEAD, source, seq, data: { k: 'swing', peak, power, lift } });
      void sim.state; // replay now, so the count is this swing's
      const late = Math.round(performance.now() - time);
      lastSwing = added === 'ok' ? `swing arrived ${late} ms after its peak, replayed ${sim.replayed - before} ticks` : `swing arrived ${late} ms after its peak: ${added}`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Phones ----------

  const stored = sessionStorage.getItem(SECRET_KEY);
  const secret = stored && isSecret(stored) ? stored : newSecret();
  sessionStorage.setItem(SECRET_KEY, secret); // a reload keeps the phone paired
  const racketUrl = `${location.origin}${location.pathname}#racket=${secret}`;
  drawQr($<HTMLCanvasElement>('#qr'), racketUrl);

  /** The latest phone to connect holds the racket. */
  let phone: { link: Link; id: number } | null = null;
  let phones = 0;
  let pose: Quat | null = null;
  let shownPose: Quat | null = null;
  const tell = (msg: ToPhone) => phone?.link.send(msg);

  const phoneState = $('#phone-state');
  function showPhone(): void {
    phoneState.textContent = phone ? 'Phone connected' : 'No phone yet';
    phoneState.classList.toggle('badge-accent', !!phone);
    $('#pair-text').textContent = phone ? 'Your phone is the racket. Scan again to switch phones.' : 'Scan this with your phone. It becomes the racket.';
  }

  void host(secret, {
    open: (link) => {
      const previous = phone;
      phone = { link, id: ++phones };
      previous?.link.close();
      showPhone();
      sendStatus();
    },
    close: (link) => {
      if (phone?.link !== link) return;
      phone = null;
      pose = null;
      showPhone();
      if (sim.state.phase !== 'idle') toast('The phone dropped out. It will reconnect by itself.');
    },
    message: (data, link) => {
      const msg = readToScreen(data);
      if (!msg) return;
      if (msg.t === 'ping') link.send({ t: 'pong', at: msg.at, now: performance.now() } satisfies ToPhone, 'fast');
      if (phone?.link !== link) return;
      if (msg.t === 'pose') pose = msg.q;
      else if (msg.t === 'swing') swing(`phone-${phone.id}`, msg.seq, msg.at, msg.power, msg.lift);
      else if (msg.t === 'press') void palette.exec(msg.button);
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
  });

  // ---------- Commands ----------

  function choice<K extends keyof Config>(id: K, title: string, options: readonly Config[K][]) {
    return {
      id,
      title,
      args: `<${options.join(' | ')}>`,
      run: (a: string) => {
        const value = options.find((o) => o === a.toLowerCase());
        if (!value) throw new Error(`Choose ${options.join(', ')}`);
        settings.config = { ...settings.config, [id]: value };
        now({ k: 'config', config: settings.config });
        save();
        showSettings();
      },
    };
  }
  const milliseconds = (a: string, max: number) => {
    const n = Number(a.replace(/\s*ms$/, ''));
    if (a === '' || !Number.isFinite(n) || n < 0 || n > max) throw new Error(`Give a number of milliseconds from 0 to ${max}`);
    return n;
  };
  const LIFTS: Record<string, number> = { flat: 0, topspin: 0.7, slice: -0.7 };

  const palette = installPalette(
    [
      { id: 'start', title: 'Start a set of ten serves', enabled: () => sim.state.phase === 'idle', run: () => {
        if (sim.state.phase !== 'idle') return;
        unlockSound();
        now({ k: 'start' });
      } },
      { id: 'stop', title: 'End the set', enabled: () => sim.state.phase !== 'idle', run: () => void now({ k: 'stop' }) },
      { id: 'swing', title: 'Swing now', args: '<flat | topspin | slice>', argsOptional: true, run: (a) => {
        const lift = LIFTS[a.toLowerCase() || 'flat'];
        if (lift === undefined) throw new Error('Swing flat, topspin or slice');
        swing('keys', inputs++, performance.now(), 0.65, lift);
      } },
      choice('level', 'Serve speed', ['rally', 'club', 'tour']),
      choice('spin', 'Serve spin', ['mix', 'flat', 'kick', 'slice']),
      choice('place', 'Serve placement', ['mix', 'wide', 'body', 't']),
      choice('hand', 'Racket hand', ['right', 'left']),
      { id: 'screen-lag', title: 'Allow for a slow screen (TVs lag)', args: '<ms | auto>', run: (a) => {
        if (a.toLowerCase() === 'auto') {
          const { timing } = summarise(sim.state.results);
          if (timing === null) throw new Error('Play a few balls first, then I can measure it');
          settings.screenLag = Math.min(400, Math.max(0, Math.round(settings.screenLag + timing)));
        } else settings.screenLag = milliseconds(a, 400);
        save();
        $('#allow-lag').hidden = true;
        return `Allowing for ${settings.screenLag} ms of screen lag`;
      } },
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        simulatedLag = milliseconds(a, 600);
        return `Swings now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      { id: 'copy-link', title: 'Copy the link that turns a phone into the racket', run: async () => {
        await navigator.clipboard.writeText(racketUrl);
        return 'Link copied. Open it on your phone.';
      } },
    ],
    {
      when: (c) => (c === 'playing') === (sim.state.phase !== 'idle'),
      keymap: [
        { key: 'space', run: 'swing', when: 'playing' },
        { key: 'up', run: 'swing topspin', when: 'playing' },
        { key: 'down', run: 'swing slice', when: 'playing' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );
  const court = $<HTMLCanvasElement>('#court');
  court.addEventListener('pointerdown', () => sim.state.phase !== 'idle' && void palette.exec('swing'));

  // ---------- Words and numbers ----------

  function showSettings(): void {
    const { level, spin, place, hand } = settings.config;
    for (const [id, value] of Object.entries({ level, spin, place, hand })) $<HTMLSelectElement>(`#${id}`).value = value;
    // Share of the strip that counts as a hit; the strip spans 200 ms either way.
    $('#timing-window').style.width = `${(LEVELS[level].window * MS_PER_TICK) / 2}%`;
  }

  function sendStatus(): void {
    const s = sim.state;
    const last = s.results.at(-1);
    if (s.phase === 'idle') tell({ t: 'status', playing: false, title: last ? `${summarise(s.results).points} points` : 'Ready', detail: '' });
    else if (last && s.phase === 'over') tell({ t: 'status', playing: true, ...callFor(last) });
    else tell({ t: 'status', playing: true, title: `Ball ${s.number}`, detail: '' });
  }

  let shown: Pick<SimState, 'phase' | 'results' | 'number'> | null = null;
  function showGame(s: SimState): void {
    if (shown && shown.phase === s.phase && shown.results === s.results && shown.number === s.number) return;
    const wasIdle = shown?.phase === 'idle';
    shown = s;
    const idle = s.phase === 'idle';
    const totals = summarise(s.results);

    $('.stage').dataset.phase = s.phase;
    $('#panel').hidden = !idle;
    $('#stop').hidden = idle;
    $('#score').hidden = idle;
    $('#timing').hidden = idle && !s.results.length;
    $('#score-ball').textContent = `${s.number}/${SET_SIZE}`;
    $('#score-points').textContent = String(totals.points);
    $('#score-streak').textContent = String(totals.streak);

    const last = s.phase === 'over' ? s.results.at(-1) : undefined;
    const call = $('#call');
    call.hidden = !last;
    if (last) {
      const { title, detail } = callFor(last);
      $('#call-title').textContent = title;
      $('#call-detail').textContent = detail;
      call.dataset.outcome = last.outcome;
    }
    $('#timing-dots').replaceChildren(
      ...s.results.flatMap((r, i) => {
        if (r.timing === null) return [];
        const dot = h('i', { className: r.points ? 'is-good' : 'is-bad' });
        dot.style.left = `${50 + Math.max(-100, Math.min(100, r.timing / 2)) / 2}%`;
        dot.style.opacity = String(Math.max(0.25, 1 - (s.results.length - 1 - i) * 0.15));
        return [dot];
      }),
    );
    if (idle && !wasIdle && s.results.length) {
      const words = coach(s.results);
      $('#panel-title').textContent = words.title;
      $('#panel-text').textContent = words.text;
      const lag = $('#allow-lag');
      lag.hidden = !words.maybeLag;
      lag.textContent = `Allow for ${words.maybeLag} ms of screen lag`;
      $('#start').firstChild!.textContent = 'Play again ';
    }
    sendStatus();
  }

  // ---------- Frame loop ----------

  const view = new CourtView(court);
  const heard = new Set<string>();
  let drawn: SimState | null = null;
  let slip = NO_SLIP;
  let lastFrame = performance.now();

  function hear(s: SimState): void {
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      if (e.kind === 'result') {
        const { outcome } = s.results.at(-1) ?? {};
        if (outcome === 'target') play('target');
        if (outcome === 'miss') {
          play('miss');
          tell({ t: 'cue', kind: 'miss' });
        }
      } else {
        play(e.kind);
        if (e.kind === 'hit' || e.kind === 'net') tell({ t: 'cue', kind: e.kind });
      }
    }
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;

    // Did a late swing rewrite the moment we drew last? Then slide from the old ball to the new one.
    const redone = drawn && sim.at(drawn.tick);
    slip = scale(slip, Math.exp(-elapsed / SLIP_MS));
    if (drawn?.ball && redone?.ball && redone !== drawn && redone.number === drawn.number) {
      const a = drawn.ball.p;
      const b = redone.ball.p;
      slip = { x: slip.x + a.x - b.x, y: slip.y + a.y - b.y, z: slip.z + a.z - b.z };
    }

    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    const s = sim.state;
    if (s.phase === 'windup' || !s.ball) slip = NO_SLIP;
    const trail: Vec[] = [];
    for (let i = 1; i <= TRAIL; i++) {
      const past = sim.at(s.tick - i);
      if (!past?.ball || past.number !== s.number) break;
      trail.push(past.ball.p);
    }
    shownPose = pose && (shownPose ? nlerp(shownPose, pose, Math.min(1, elapsed / 25)) : pose);
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), trail, slip, pose: shownPose });
    hear(s);
    showGame(s);
    drawn = s;
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', settings.screenLag ? `${settings.screenLag} ms screen lag` : '', lastSwing].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showPhone();
  showSettings();
  requestAnimationFrame(frame);
}

const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k, z: a.z * k });

function drawQr(canvas: HTMLCanvasElement, link: string): void {
  const rows = qrMatrix(link);
  const quiet = 4;
  const size = rows.length + quiet * 2;
  const module = 8;
  canvas.width = canvas.height = size * module;
  const ctx = canvas.getContext('2d')!;
  // Always black on white: many phone cameras can't read inverted codes.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  rows.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect((x + quiet) * module, (y + quiet) * module, module, module)));
}

