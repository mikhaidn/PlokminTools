/** The big screen: runs the simulation, draws it, and listens to phones and keys. */
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { MOST_DELAY, screenDelay } from '../../src/motion/delay.ts';
import { delayCheck } from '../../src/motion/delay-check.ts';
import { musicCommand } from '../../src/motion/music.ts';
import { Phones } from '../../src/motion/phones.ts';
import { nlerp, type Quat, type V3 } from '../../src/motion/quat.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { Stance } from '../../src/motion/stance.ts';
import { swingFromSwipe, tapFrom } from '../../src/motion/swing.ts';
import { toggleMute, unlockSound } from '../../src/motion/synth.ts';
import { handheld, playOn } from '../../src/motion/touch.ts';
import { comRacket } from './com.ts';
import { racketPad } from './gamepad.ts';
import { TUNE } from './music.ts';
import { buzz, play } from './sound.ts';
import { hudFor, phoneStatus, readSettings } from './text.ts';
import type { Vec } from './tennis/physics.ts';
import { initialGame, stepGame, type GameState } from './tennis/game.ts';
import { Linger } from './tennis/linger.ts';
import { LEVELS, MS_PER_TICK, SWING_LEAD, type Config, type Input, type Player, type Swing } from './tennis/sim.ts';
import { alone, isReal, matchOver } from './tennis/wall.ts';
import { CourtView } from './tennis/view.ts';

const SETTINGS_KEY = 'plokmin:return-machine';
const SECRET_KEY = 'plokmin:return-machine:room';
/** Three quarters of a second of history: a swing can be this late and still count. */
const WINDOW = 90;
/** After a pause longer than this the game resumes where it was instead of catching up. */
const MAX_CATCH_UP = 30;
/** How long a rewind takes to settle on screen, and the ball to be back on the strings that hit it. */
const SLIP_MS = 70;
const STRINGS_MS = 18;
const TRAIL = 14;
/** Clocks that disagree by more ticks than this are being matched, or the game stands still. */
const TOO_SOON = 20;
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
      const peak = tickAt(time - screenDelay());
      const before = sim.replayed;
      const added = sim.add({ tick: Math.floor(peak) - SWING_LEAD, source, seq, data: { k: 'swing', player, peak, ...shot } });
      void sim.state; // replay now, so the count is this swing's
      const late = Math.round(performance.now() - time);
      lastSwing = added === 'ok' ? `swing arrived ${late} ms after its peak, replayed ${sim.replayed - before} ticks` : `swing arrived ${late} ms after its peak: ${added}`;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  /** The tick up to which each player's real racket is known. */
  const known: [number, number] = [-Infinity, -Infinity];
  /** A real racket is there all the time, so its every pose is an input, filed at the moment it was seen to answer. */
  function pose(player: Player, q: Quat, time: number, push: V3): void {
    const { game, racket } = settings.config;
    if (game !== 'practice' || racket !== 'real' || phones.paused || delay.checking) return;
    const arrive = () => {
      const t = tickAt(time - screenDelay());
      if (t > sim.tick + TOO_SOON) return;
      if (sim.add({ tick: Math.floor(t), source: 'racket', seq: inputs++, data: { k: 'pose', player, pose: { t, q, push } } }) === 'ok') known[player] = t;
    };
    if (simulatedLag) setTimeout(arrive, simulatedLag);
    else arrive();
  }

  // ---------- Phones ----------

  const poses: [Quat | null, Quat | null] = [null, null];
  const stances = [new Stance(), new Stance()];

  /** Which player a phone's swings belong to. Playing alone, only the first phone counts. */
  function playerAt(seat: Seat): Player | null {
    const { game, players } = settings.config;
    if (game === 'wall' && players === 2) return seat as Player; // there are only two
    return seat === (phones.taken[0] ?? 0) ? 0 : null;
  }
  /** Played by swiping on this very screen. */
  const swiping = () => handheld && !phones.taken.length;
  /** The keyboard, or a finger on the court, plays for whoever has no phone, or whoever's turn it is. */
  function keyboardPlayer(): Player {
    const s = sim.state;
    if (s.game === 'return' || alone(s)) return 0;
    return phones.taken.length === 1 ? (phones.taken[0] === 0 ? 1 : 0) : s.turn;
  }

  const phoneState = $('#phone-state');
  function showPhones(): void {
    const n = phones.taken.length;
    $('.stage').toggleAttribute('data-touch', swiping());
    phoneState.textContent = phones.crew ?? [swiping() ? 'Swipe to play' : 'No phone yet', 'Phone connected', 'Two phones connected'][n]!;
    phoneState.classList.toggle('badge-accent', n > 0);
    $('#pair-text').textContent = [swiping() ? 'You can play right here. Another phone can scan this to become a racket.' : 'Scan this with your phone. It becomes the racket.', 'You have a racket. A second player can scan the same code.', 'Both players have a racket.'][n]!;
  }

  /** Tells the game where each player holds the racket, after anything that changes who is who. */
  function syncStances(): void {
    for (const player of [0, 1] as const) {
      const seat = phones.taken.find((t) => playerAt(t) === player);
      now({ k: 'stance', player, side: seat === undefined ? null : stances[seat]!.side });
    }
  }

  const phones = new Phones({
    storageKey: SECRET_KEY,
    hash: 'racket',
    music: TUNE,
    qr: $<HTMLCanvasElement>('#qr'),
    pad: racketPad,
    com: comRacket(() => ({ state: sim.state, tick: tickAt(performance.now() - screenDelay()), playerOf: playerAt })),
    joined: () => {
      syncStances();
      showPhones();
      sendStatus();
      const { game, players } = settings.config;
      if (phones.taken.length === 2 && game === 'wall' && players === 1 && sim.state.phase === 'idle') void palette.exec('players 2');
    },
    left: (seat) => {
      if (playerAt(seat) === 0 || !phones.taken.length) now({ k: 'pose', player: 0, pose: null });
      poses[seat] = null;
      stances[seat] = new Stance();
      syncStances();
      showPhones();
      if (sim.state.phase !== 'idle') toast(phones.dropText(seat));
    },
    pose: (seat, q, at, push) => {
      poses[seat] = q;
      if (playerAt(seat) === 0) pose(0, q, at ?? performance.now(), push ?? [0, 0, 0]);
      if (stances[seat]!.update(q, performance.now())) syncStances();
    },
    press: (button) => void palette.exec(button),
    move: (seat, source, msg) => {
      const player = playerAt(seat);
      if (player !== null && msg.t === 'swing') swing(player, source, msg.seq, msg.at, { power: msg.power, lift: msg.lift, curve: msg.curve });
    },
    brokers: (joined) => (phoneState.title = `Pairing services reachable: ${joined}`),
    action: (id) => id === 'delay' && void palette.exec('check-delay'),
    play: async (players, { level = settings.config.level, mode = 'return' }) => {
      await palette.exec(`game ${players > 1 ? 'wall' : mode}`);
      await palette.exec(`players ${players > 1 ? 2 : 1}`);
      await palette.exec(`level ${level}`);
      await palette.exec('start');
    },
  });

  const delay = delayCheck(phones, () => ($('#allow-lag').hidden = true));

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
      { ...choice('game', 'Choose the game', ['return', 'wall', 'practice']), enabled: () => sim.state.phase === 'idle' },
      { ...choice('players', 'Players in the wall game', [1, 2]), enabled: () => sim.state.phase === 'idle' },
      { ...choice('racket', 'Racket in wall practice', ['real', 'swung']), enabled: () => sim.state.phase === 'idle' },
      choice('level', 'Serve speed', ['rally', 'club', 'tour']),
      choice('spin', 'Serve spin', ['mix', 'flat', 'kick', 'slice']),
      choice('place', 'Serve placement', ['mix', 'wide', 'body', 't']),
      choice('hand', 'Racket hand', ['right', 'left']),
      ...delay.commands,
      { id: 'lag', title: 'Pretend the network is slow (to see rollback work)', args: '<ms>', run: (a) => {
        simulatedLag = milliseconds(a, 600);
        return `Swings now arrive ${simulatedLag} ms later`;
      } },
      { id: 'stats', title: 'Show or hide network and rollback numbers', run: () => void ($('#net-stats').hidden = !$('#net-stats').hidden) },
      { id: 'mute', title: 'Sound on or off', run: () => (toggleMute() ? 'Sound off' : 'Sound on') },
      musicCommand,
      { id: 'copy-link', title: 'Copy the link that turns a phone into the racket', run: async () => {
        await navigator.clipboard.writeText(phones.url);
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
  playOn(court, {
    playing: () => sim.state.phase !== 'idle',
    stroke: (points, done) => {
      if (!done) return;
      const size = Math.min(court.clientWidth, court.clientHeight);
      const tap = tapFrom(points, size);
      const shot = tap === null ? swingFromSwipe(points, size) : { t: tap, ...SHOTS.flat! };
      if (shot) swing(keyboardPlayer(), 'touch', inputs++, shot.t, { power: shot.power, lift: shot.lift, curve: shot.curve });
    },
  });

  // ---------- Words and numbers ----------

  function showSettings(): void {
    const { level, spin, place, hand, players, game, racket } = settings.config;
    $('.stage').dataset.game = game;
    $('.stage').dataset.racket = racket;
    for (const b of document.querySelectorAll<HTMLElement>('[data-game-choice]')) b.ariaPressed = String(b.dataset.gameChoice === game);
    for (const [id, value] of Object.entries({ level, spin, place, hand, racket, players: String(players) })) $<HTMLSelectElement>(`#${id}`).value = value;
    // Share of the strip that counts as a hit; the strip spans 200 ms either way.
    $('#timing-window').style.width = `${(LEVELS[level].window * MS_PER_TICK) / 2}%`;
  }

  function sendStatus(): void {
    for (const seat of phones.taken) {
      const player = playerAt(seat);
      const status = player === null ? { playing: sim.state.phase !== 'idle', title: 'Watching', detail: 'This game is for one player' } : phoneStatus(sim.state, player);
      phones.send(seat, { t: 'status', ...status });
    }
  }

  let shown = '';
  function showGame(s: GameState): void {
    const hud = hudFor(s);
    const key = JSON.stringify([s.phase, hud]);
    if (key === shown) return;
    shown = key;
    const idle = s.phase === 'idle';
    phones.report(!idle, s.game === 'wall' && s.config.players === 2 && matchOver(s) ? [s.score[0] > s.score[1] ? 0 : 1] : []);

    $('.stage').dataset.phase = s.phase;
    $('#panel').hidden = !idle;
    $('#stop').hidden = idle;
    $('#score').hidden = idle;
    $('#timing').hidden = idle || (s.game === 'practice' && isReal(s));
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
      const ms = Math.min(MOST_DELAY, screenDelay() + hud.panel.maybeLag);
      lag.dataset.cmd = `screen-delay ${ms}`;
      lag.textContent = `Allow for ${ms} ms of delay`;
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
  let settling = SLIP_MS;
  const linger = new Linger();
  let lastFrame = performance.now();

  /** Lets the phone that caused a sound feel it too. */
  function cue(player: Player, kind: 'hit' | 'net' | 'miss', force?: number): void {
    for (const seat of phones.taken) if (playerAt(seat) === player) phones.send(seat, { t: 'cue', kind, force });
    if (swiping()) buzz(kind, force);
  }

  function hear(s: GameState): void {
    for (const e of s.events) {
      if (heard.has(e.id)) continue;
      // A real racket is ahead of its phone by a guess, and what is heard can't be taken back.
      if (e.kind === 'hit' && s.game === 'practice' && isReal(s) && known[0] < (s.lastHit?.tick ?? 0)) continue;
      heard.add(e.id);
      const player = s.game !== 'return' ? (e.kind === 'result' ? s.end?.player : s.lastHit?.player) ?? 0 : 0;
      if (e.kind === 'result') {
        if (s.game === 'practice') continue; // the next ball is on its way
        const target = s.game === 'return' && s.results.at(-1)?.outcome === 'target';
        const missed = s.game !== 'return' || s.results.at(-1)?.outcome === 'miss';
        if (target) play('target');
        if (missed) {
          play('miss');
          cue(player, 'miss');
        }
      } else {
        play(e.kind, e.force);
        if (e.kind === 'hit' || e.kind === 'net') cue(player, e.kind, e.force);
      }
    }
  }

  /** When the ball gets to a player, and when it last left one. */
  function awaited(s: GameState): { due: number | null; hit: { tick: number; force: number } | null } {
    if (s.game === 'return') return { due: s.phase === 'serve' ? (s.crossing?.tick ?? s.serve?.arrives.tick ?? null) : null, hit: s.hit };
    return { due: s.phase === 'rally' ? (s.arrival?.tick ?? null) : null, hit: s.lastHit };
  }

  function frame(): void {
    const time = performance.now();
    const elapsed = time - lastFrame;
    lastFrame = time;
    if (phones.paused || delay.checking) return void requestAnimationFrame(frame);

    const behind = Math.floor(tickAt(time)) - sim.tick;
    if (behind > MAX_CATCH_UP) origin += (behind - 1) * MS_PER_TICK;
    sim.advance(Math.max(0, Math.min(behind, behind > MAX_CATCH_UP ? 1 : behind)));

    // The rules are at the present. What is drawn and heard waits by the racket for word of a swing.
    const present = sim.state;
    const inPlay = present.ball !== null && present.phase !== 'idle';
    const { tick, fresh } = inPlay ? linger.at({ now: tickAt(time), ...awaited(present), delay: screenDelay() / MS_PER_TICK, known: present.game === 'practice' && isReal(present) ? known[0] : undefined }) : { tick: linger.reset(tickAt(time)), fresh: false };
    const whole = Math.min(sim.tick, Math.floor(tick));
    const s = sim.at(whole) ?? present;

    // Did a late swing rewrite the moment we drew last? Then slide from the old ball to the new one.
    const redone = drawn && sim.at(drawn.tick);
    slip = scale(slip, Math.exp(-elapsed / settling));
    if (fresh && drawn?.ball && s.ball) {
      slip = plus(slip, drawn.ball.p, s.ball.p);
      settling = STRINGS_MS;
    } else if (drawn?.ball && redone?.ball && redone !== drawn && redone.number === drawn.number) {
      slip = plus(slip, drawn.ball.p, redone.ball.p);
      settling = SLIP_MS;
    }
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
    view.draw({ state: s, part: Math.min(1, Math.max(0, tick - whole)), trail, slip, poses: [byPlayer[0]!, byPlayer[1]!] });
    hear(s);
    showGame(s);
    drawn = s;
    const stats = $('#net-stats');
    if (!stats.hidden) stats.textContent = [`tick ${s.tick}`, `${sim.replayed} ticks replayed in total`, simulatedLag ? `+${simulatedLag} ms pretend lag` : '', screenDelay() ? `${screenDelay()} ms screen delay` : '', lastSwing].filter(Boolean).join('\n');
    requestAnimationFrame(frame);
  }

  showPhones();
  showSettings();
  requestAnimationFrame(frame);
}

const scale = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k, z: a.z * k });
/** What has to be added to `offset` to go on drawing from `a` when the ball is really at `b`. */
const plus = (offset: Vec, a: Vec, b: Vec): Vec => ({ x: offset.x + a.x - b.x, y: offset.y + a.y - b.y, z: offset.z + a.z - b.z });
