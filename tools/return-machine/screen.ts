/** The big screen: runs the simulation, draws it, and listens to phones and keys. */
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { host, type Link } from './engine/link.ts';
import { readToScreen, type ToPhone } from './engine/protocol.ts';
import { nlerp, type Quat } from './engine/quat.ts';
import { qrMatrix } from './engine/qr.ts';
import { Rollback } from './engine/rollback.ts';
import { isSecret, newSecret } from './engine/room.ts';
import { Seats, type Seat } from './engine/seats.ts';
import { Stance } from './engine/stance.ts';
import { play, toggleMute, unlockSound } from './sound.ts';
import { hudFor, median, phoneStatus, readSettings } from './text.ts';
import type { Vec } from './tennis/physics.ts';
import { initialGame, stepGame, type GameState } from './tennis/game.ts';
import { LEVELS, MS_PER_TICK, SWING_LEAD, type Config, type Input, type Player, type Swing } from './tennis/sim.ts';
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

  const sim = new Rollback<GameState, Input>(initialGame(Date.now(), settings.config), stepGame, WINDOW);
  let origin = performance.now();
  const tickAt = (time: number) => (time - origin) / MS_PER_TICK;
  let inputs = 0;
  const now = (data: Input) => sim.add({ tick: sim.tick, source: 'screen', seq: inputs++, data });

  let simulatedLag = 0;
  let lastSwing = '';
  /** `time` is when the swing peaked on this page's clock; it may be well in the past. */
  function swing(player: Player, source: string, seq: number, time: number, shot: Omit<Swing, 'peak'>): void {
    const arrive = () => {
      const peak = tickAt(time - settings.screenLag);
      const before = sim.replayed;
      const added = sim.add({ tick: Math.floor(peak) - SWING_LEAD, source, seq, data: { k: 'swing', player, peak, ...shot } });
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

  const seats = new Seats<Link>();
  const linkNumbers = new Map<Link, number>();
  const linkNumber = (link: Link) => {
    if (!linkNumbers.has(link)) linkNumbers.set(link, linkNumbers.size);
    return linkNumbers.get(link)!;
  };
  const poses: [Quat | null, Quat | null] = [null, null];
  const stances = [new Stance(), new Stance()];

  /** Which player a phone's swings belong to. Playing alone, only the first phone counts. */
  function playerAt(seat: Seat): Player | null {
    const { game, players } = settings.config;
    if (game === 'wall' && players === 2) return seat;
    return seat === (seats.taken[0] ?? 0) ? 0 : null;
  }
  /** The keyboard plays for whoever has no phone, or whoever's turn it is. */
  function keyboardPlayer(): Player {
    const s = sim.state;
    if (s.game === 'return' || s.config.players === 1) return 0;
    return seats.taken.length === 1 ? (seats.taken[0] === 0 ? 1 : 0) : s.turn;
  }

  const phoneState = $('#phone-state');
  function showPhones(): void {
    const n = seats.taken.length;
    phoneState.textContent = ['No phone yet', 'Phone connected', 'Two phones connected'][n]!;
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = ['Scan this with your phone. It becomes the racket.', 'You have a racket. A second player can scan the same code.', 'Both players have a racket.'][n]!;
  }

  function seatPhone(id: string, link: Link): void {
    const { seat, replaced } = seats.sit(id, link);
    replaced?.close();
    link.send({ t: 'seat', player: seat } satisfies ToPhone);
    syncStances();
    showPhones();
    sendStatus();
    const { game, players } = settings.config;
    if (seats.taken.length === 2 && game === 'wall' && players === 1 && sim.state.phase === 'idle') void palette.exec('players 2');
  }

  /** Tells the game where each player holds the racket, after anything that changes who is who. */
  function syncStances(): void {
    for (const player of [0, 1] as const) {
      const seat = seats.taken.find((t) => playerAt(t) === player);
      now({ k: 'stance', player, side: seat === undefined ? null : stances[seat]!.side });
    }
  }

  function hold(seat: Seat, q: Quat): void {
    poses[seat] = q;
    if (stances[seat]!.update(q, performance.now())) syncStances();
  }

  void host(secret, {
    open: () => undefined, // the phone introduces itself next
    close: (link) => {
      const seat = seats.leave(link);
      if (seat === null) return;
      poses[seat] = null;
      stances[seat] = new Stance();
      syncStances();
      showPhones();
      if (sim.state.phase !== 'idle') toast('A phone dropped out. It will reconnect by itself.');
    },
    message: (data, link) => {
      const msg = readToScreen(data);
      if (!msg) return;
      if (msg.t === 'ping') link.send({ t: 'pong', at: msg.at, now: performance.now() } satisfies ToPhone, 'fast');
      if (msg.t === 'hello') seatPhone(msg.id, link);
      const seat = seats.seatOf(link);
      if (seat === null) return;
      if (msg.t === 'pose') hold(seat, msg.q);
      else if (msg.t === 'press') void palette.exec(msg.button);
      else if (msg.t === 'swing') {
        const player = playerAt(seat);
        // The link's age keeps a reloaded phone, counting from 0 again, from looking like a repeat.
        if (player !== null) swing(player, `phone-${seat}-${linkNumber(link)}`, msg.seq, msg.at, { power: msg.power, lift: msg.lift, curve: msg.curve });
      }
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
        const value = options.find((o) => String(o) === a.toLowerCase());
        if (value === undefined) throw new Error(`Choose ${options.join(', ')}`);
        settings.config = { ...settings.config, [id]: value };
        now({ k: 'config', config: settings.config });
        syncStances();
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
  const SHOTS: Record<string, Omit<Swing, 'peak'>> = {
    flat: { power: 0.6, lift: 0, curve: 0 },
    topspin: { power: 0.7, lift: 0.7, curve: 0 },
    backspin: { power: 0.3, lift: -0.8, curve: 0 },
    left: { power: 0.6, lift: 0, curve: -1 },
    right: { power: 0.6, lift: 0, curve: 1 },
  };

  const palette = installPalette(
    [
      { id: 'start', title: 'Start playing', enabled: () => sim.state.phase === 'idle', run: () => {
        if (sim.state.phase !== 'idle') return;
        unlockSound();
        now({ k: 'start' });
      } },
      { id: 'stop', title: 'Stop playing', enabled: () => sim.state.phase !== 'idle', run: () => void now({ k: 'stop' }) },
      { id: 'swing', title: 'Swing now', args: `<${Object.keys(SHOTS).join(' | ')}>`, argsOptional: true, run: (a) => {
        const shot = SHOTS[a.toLowerCase() || 'flat'];
        if (!shot) throw new Error(`Swing ${Object.keys(SHOTS).join(', ')}`);
        swing(keyboardPlayer(), 'keys', inputs++, performance.now(), shot);
      } },
      { ...choice('game', 'Choose the game', ['return', 'wall']), enabled: () => sim.state.phase === 'idle' },
      { ...choice('players', 'Players in the wall game', [1, 2]), enabled: () => sim.state.phase === 'idle' },
      choice('level', 'Serve speed', ['rally', 'club', 'tour']),
      choice('spin', 'Serve spin', ['mix', 'flat', 'kick', 'slice']),
      choice('place', 'Serve placement', ['mix', 'wide', 'body', 't']),
      choice('hand', 'Racket hand', ['right', 'left']),
      { id: 'screen-lag', title: 'Allow for a slow screen (TVs lag)', args: '<ms | auto>', run: (a) => {
        if (a.toLowerCase() === 'auto') {
          const timing = median(hudFor(sim.state).dots.map((d) => d.timing));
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
        { key: 'down', run: 'swing backspin', when: 'playing' },
        { key: 'left', run: 'swing left', when: 'playing' },
        { key: 'right', run: 'swing right', when: 'playing' },
        { key: 'escape', run: 'stop', when: 'playing' },
        { key: 'enter', run: 'start', when: 'idle' },
      ],
    },
  );
  const court = $<HTMLCanvasElement>('#court');
  court.addEventListener('pointerdown', () => sim.state.phase !== 'idle' && void palette.exec('swing'));

  // ---------- Words and numbers ----------

  function showSettings(): void {
    const { level, spin, place, hand, players, game } = settings.config;
    $('.stage').dataset.game = game;
    for (const b of document.querySelectorAll<HTMLElement>('[data-game-choice]')) b.ariaPressed = String(b.dataset.gameChoice === game);
    for (const [id, value] of Object.entries({ level, spin, place, hand, players: String(players) })) $<HTMLSelectElement>(`#${id}`).value = value;
    // Share of the strip that counts as a hit; the strip spans 200 ms either way.
    $('#timing-window').style.width = `${(LEVELS[level].window * MS_PER_TICK) / 2}%`;
  }

  function sendStatus(): void {
    for (const seat of seats.taken) {
      const player = playerAt(seat);
      const status = player === null ? { playing: sim.state.phase !== 'idle', title: 'Watching', detail: 'This game is for one player' } : phoneStatus(sim.state, player);
      seats.at(seat)?.send({ t: 'status', ...status } satisfies ToPhone);
    }
  }

  let shown = '';
  function showGame(s: GameState): void {
    const hud = hudFor(s);
    const key = JSON.stringify([s.phase, hud]);
    if (key === shown) return;
    shown = key;
    const idle = s.phase === 'idle';

    $('.stage').dataset.phase = s.phase;
    $('#panel').hidden = !idle;
    $('#stop').hidden = idle;
    $('#score').hidden = idle;
    $('#timing').hidden = idle;
    $('#score').replaceChildren(...hud.chips.map(([label, value]) => h('div', {}, h('dt', {}, label), h('dd', {}, value))));

    const call = $('#call');
    call.hidden = !hud.call;
    if (hud.call) {
      $('#call-title').textContent = hud.call.title;
      $('#call-detail').textContent = hud.call.detail;
      call.dataset.tone = hud.call.tone;
    }
    $('#timing-dots').replaceChildren(
      ...hud.dots.map((d, i) => {
        const dot = h('i', { className: d.good ? 'is-good' : 'is-bad', dataset: { player: String(d.player + 1) } });
        dot.style.left = `${50 + Math.max(-100, Math.min(100, d.timing / 2)) / 2}%`;
        dot.style.opacity = String(Math.max(0.25, 1 - (hud.dots.length - 1 - i) * 0.15));
        return dot;
      }),
    );
    if (idle) {
      $('#panel-title').textContent = hud.panel.title;
      $('#panel-text').textContent = hud.panel.text;
      const lag = $('#allow-lag');
      lag.hidden = !hud.panel.maybeLag;
      lag.textContent = `Allow for ${hud.panel.maybeLag} ms of screen lag`;
      $('#start').firstChild!.textContent = s.number ? 'Play again ' : 'Start ';
    }
    sendStatus();
  }

  // ---------- Frame loop ----------

  const view = new CourtView(court);
  const heard = new Set<string>();
  let drawn: GameState | null = null;
  const shownPoses: [Quat | null, Quat | null] = [null, null];
  let slip = NO_SLIP;
  let lastFrame = performance.now();

  /** Lets the phone that caused a sound feel it too. */
  function cue(player: Player, kind: 'hit' | 'net' | 'miss'): void {
    for (const seat of seats.taken) if (playerAt(seat) === player) seats.at(seat)?.send({ t: 'cue', kind } satisfies ToPhone);
  }

  function hear(s: GameState): void {
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      heard.add(e.id);
      const player = s.game === 'wall' ? (e.kind === 'result' ? s.end?.player : s.lastHit?.player) ?? 0 : 0;
      if (e.kind === 'result') {
        const target = s.game === 'return' && s.results.at(-1)?.outcome === 'target';
        const missed = s.game === 'wall' || s.results.at(-1)?.outcome === 'miss';
        if (target) play('target');
        if (missed) {
          play('miss');
          cue(player, 'miss');
        }
      } else {
        play(e.kind);
        if (e.kind === 'hit' || e.kind === 'net') cue(player, e.kind);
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
    if (s.phase === 'windup' || s.phase === 'ready' || !s.ball) slip = NO_SLIP;
    const trail: Vec[] = [];
    for (let i = 1; i <= TRAIL; i++) {
      const past = sim.at(s.tick - i);
      if (!past?.ball || past.number !== s.number) break;
      trail.push(past.ball.p);
    }
    for (const seat of [0, 1] as const) {
      const [to, from] = [poses[seat], shownPoses[seat]];
      shownPoses[seat] = to && (from ? nlerp(from, to, Math.min(1, elapsed / 25)) : to);
    }
    const byPlayer = ([0, 1] as const).map((p) => shownPoses[([0, 1] as const).find((seat) => playerAt(seat) === p) ?? 0]);
    view.draw({ state: s, part: Math.min(1, Math.max(0, tickAt(time) - s.tick)), trail, slip, poses: [byPlayer[0]!, byPlayer[1]!] });
    hear(s);
    showGame(s);
    drawn = s;
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', settings.screenLag ? `${settings.screenLag} ms screen lag` : '', lastSwing].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showPhones();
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

