/**
 * The return drill as a pure function: (state, inputs) -> next state, 120 times a second.
 * No clocks, no Math.random, no mutation, so rollback can replay any stretch of it.
 */
import type { Pose } from './arm.ts';
import { random } from '../../../src/motion/random.ts';
import { aim, between, bounce, COURT, DT, fly, landing, netHeight, RADIUS, type Ball, type Vec } from './physics.ts';

export type Level = 'rally' | 'club' | 'tour';
export type Spin = 'mix' | 'flat' | 'kick' | 'slice';
export type Place = 'mix' | 'wide' | 'body' | 't';
export type Hand = 'right' | 'left';

export type Player = 0 | 1;
/** 1 is the player's right, -1 their left. */
export type Side = 1 | -1;

export interface Config {
  /** Practice is the wall game without rules, for one. */
  game: 'return' | 'wall' | 'practice';
  /** In the wall game: one person against the wall, or two taking turns. */
  players: 1 | 2;
  /** In practice, for a phone that shares its motion: a real racket the ball can hit at any time, or one that is swung. */
  racket: 'real' | 'swung';
  level: Level;
  spin: Spin;
  place: Place;
  hand: Hand;
}

export interface Swing {
  /** The (fractional) tick at which the swing was fastest. */
  peak: number;
  power: number;
  lift: number;
  curve: number;
}

export type Input =
  | { k: 'start' }
  | { k: 'stop' }
  | { k: 'config'; config: Partial<Config> }
  | ({ k: 'swing'; player: Player } & Swing)
  /** Which side of the body the racket is held on; null leaves the choice to the player's feet. */
  | { k: 'stance'; player: Player; side: Side | null }
  /** How a real racket is held, or null when its phone has gone. */
  | { k: 'pose'; player: Player; pose: Pose | null };

/**
 * Swings enter the simulation this many ticks before their peak, so the racket is already
 * moving when the ball arrives. That tick is always in the past by the time we know about
 * the swing, which is what the rollback is for.
 */
export const SWING_LEAD = 20;

export const SET_SIZE = 10;

/** km/h off the machine, and how far off the ideal moment a swing may be (ticks). */
export const LEVELS: Record<Level, { kmh: number; window: number }> = {
  rally: { kmh: 95, window: 18 },
  club: { kmh: 130, window: 14 },
  tour: { kmh: 175, window: 11 },
};

/** Where the returner meets the ball, just behind the baseline. */
export const STRIKE_Z = COURT.halfLength + 0.4;

export const ZONES: readonly { x: number; z: number; r: number; name: string }[] = [
  { x: -2.6, z: -9.2, r: 1.5, name: 'left corner' },
  { x: 0, z: -9.2, r: 1.5, name: 'deep middle' },
  { x: 2.6, z: -9.2, r: 1.5, name: 'right corner' },
];

export type Outcome = 'target' | 'in' | 'out' | 'net' | 'miss';

export interface Result {
  serve: number;
  outcome: Outcome;
  points: number;
  /** Swing against the ideal moment in ms: negative early, positive late, null for no swing. */
  timing: number | null;
  /** Return speed in km/h, 0 for a miss. */
  kmh: number;
  landed: { x: number; z: number } | null;
  /** "topspin, curving left", or empty for a flat ball. */
  spin: string;
}

export interface Serve {
  /** 1 from the right-hand (deuce) court, -1 from the left. */
  court: 1 | -1;
  spin: Exclude<Spin, 'mix'>;
  place: Exclude<Place, 'mix'>;
  kmh: number;
  launchedAt: number;
  /** Where and when the ball will reach the returner. */
  arrives: { at: Vec; tick: number };
}

export interface GameEvent {
  /** Stable across replays, so each plays once. */
  id: string;
  kind: 'load' | 'launch' | 'bounce' | 'bite' | 'wall' | 'hit' | 'net' | 'result';
  /** How hard, 0 to 1. */
  force: number;
}

/** The last thing the ball ran into: what gives it weight on screen. */
export interface Contact {
  tick: number;
  at: Vec;
  on: 'floor' | 'wall' | 'strings';
  force: number;
  /** Backspin caught the floor and held the ball back. */
  bite: boolean;
}

const FULL_FORCE = { floor: 9, wall: 26, strings: 34 };
/** `speed` is straight into whatever it hit, or off the strings, in metres a second. */
export const contact = (tick: number, at: Vec, on: Contact['on'], speed: number, bite = false): Contact => ({ tick, at, on, force: Math.min(1, Math.abs(speed) / FULL_FORCE[on]), bite });

export interface SimState {
  game: 'return';
  tick: number;
  config: Config;
  rng: number;
  phase: 'idle' | 'windup' | 'serve' | 'return' | 'over';
  /** When the current phase began. */
  since: number;
  /** 1 to SET_SIZE while a set is on. */
  number: number;
  serve: Serve | null;
  ball: Ball | null;
  bounces: number;
  /** When and where the ball reached the returner. `side` is 1 on their right. */
  crossing: { tick: number; at: Vec; side: Side } | null;
  side: Side;
  stance: Side | null;
  playerX: number;
  playerTo: number;
  swing: Swing | null;
  zone: number;
  contact: Contact | null;
  hit: { timing: number; quality: number; kmh: number; spin: string; tick: number; force: number } | null;
  results: readonly Result[];
  /** Things worth a sound. */
  events: readonly GameEvent[];
}

const WINDUP = 100;
const OVER = 150;
/** After the ball has gone by, how long a late swing can still explain the miss. */
const MISS_AFTER = 48;
const READY_X = 3.4;

export const MS_PER_TICK = 1000 * DT;

export function initialState(seed: number, config: Config): SimState {
  return {
    game: 'return',
    tick: 0,
    config,
    rng: seed | 0,
    phase: 'idle',
    since: 0,
    number: 0,
    serve: null,
    ball: null,
    bounces: 0,
    crossing: null,
    side: 1,
    stance: null,
    playerX: READY_X,
    playerTo: READY_X,
    swing: null,
    zone: 1,
    contact: null,
    hit: null,
    results: [],
    events: [],
  };
}

export function step(prev: SimState, inputs: readonly Input[]): SimState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1, playerX: s.playerX + (s.playerTo - s.playerX) * 0.06 };
  const elapsed = s.tick - s.since;
  switch (s.phase) {
    case 'idle':
      return s;
    case 'windup':
      return elapsed >= WINDUP ? launch(s) : s;
    case 'over':
      if (elapsed >= OVER) return s.number >= SET_SIZE ? { ...s, phase: 'idle', since: s.tick, ball: null } : load(s);
      return moveBall(s);
    default:
      return moveBall(s);
  }
}

function applyInput(s: SimState, i: Input): SimState {
  switch (i.k) {
    case 'start':
      return load({ ...s, number: 0, results: [], hit: null });
    case 'stop':
      return { ...s, phase: 'idle', since: s.tick, ball: null, crossing: null, number: 0 };
    case 'config':
      return { ...s, config: { ...s.config, ...i.config } };
    case 'swing':
      return { ...s, swing: { peak: i.peak, power: i.power, lift: i.lift, curve: i.curve } };
    case 'stance':
      return setFeet({ ...s, stance: i.side });
    case 'pose':
      return s;
  }
}

const emit = (s: SimState, kind: GameEvent['kind'], detail: number | string = '', force = 0.5): SimState => ({
  ...s,
  events: [...s.events.slice(-7), { id: `${s.since}:${kind}${detail}`, kind, force }],
});

/** Machine takes the next ball; the returner walks to the other court. */
function load(s: SimState): SimState {
  const number = s.number + 1;
  const court = number % 2 === 1 ? 1 : -1;
  const pick = random(s.rng);
  return emit(
    {
      ...s,
      phase: 'windup',
      since: s.tick,
      number,
      rng: pick.next,
      zone: Math.floor(pick.value * ZONES.length),
      ball: null,
      bounces: 0,
      serve: null,
      crossing: null,
      hit: null,
      playerTo: READY_X * court,
    },
    'load',
  );
}

const SPINS = ['flat', 'kick', 'slice'] as const;
const PLACES = ['wide', 'body', 't'] as const;

export function planServe(rng: number, config: Config, number: number): { serve: Omit<Serve, 'launchedAt' | 'arrives'>; ball: Ball; rng: number } {
  const court = number % 2 === 1 ? 1 : -1;
  let r = random(rng);
  const spin = config.spin === 'mix' ? SPINS[Math.floor(r.value * 3)]! : config.spin;
  r = random(r.next);
  const place = config.place === 'mix' ? PLACES[Math.floor(r.value * 3)]! : config.place;
  r = random(r.next);
  const jitter = r.value * 2 - 1;
  r = random(r.next);
  const depth = r.value;

  const x = court * ({ wide: 3.3, body: 2.0, t: 0.65 }[place] + jitter * 0.3);
  const z = COURT.serviceLine - 0.5 - depth * 0.9;
  const pace = { flat: 1, kick: 0.82, slice: 0.9 }[spin];
  let speed = (LEVELS[config.level].kmh * pace * (1 + jitter * 0.04)) / 3.6;
  const shot = {
    from: { x: -court * 0.7, y: 2.75, z: -COURT.halfLength + 0.3 },
    to: { x, z },
    topspin: { flat: 12, kick: 42, slice: 12 }[spin],
    sidespin: { flat: 0, kick: 0, slice: 28 }[spin],
  };
  let ball = aim({ ...shot, speed });
  // A flat bomb can only clear the net from so high up: take pace off until it does.
  for (let i = 0; i < 12 && (landing(ball).overNet ?? -1) < 0.06; i++) {
    speed *= 0.96;
    ball = aim({ ...shot, speed });
  }
  return { serve: { court, spin, place, kmh: speed * 3.6 }, ball, rng: r.next };
}

/** Where an untouched serve reaches the returner. */
export function predictCrossing(ball: Ball): { at: Vec; ticks: number } {
  let b = ball;
  for (let i = 0; i < 600; i++) {
    const next = moveThroughAir(b).ball;
    if (next.p.z >= STRIKE_Z) {
      const part = (STRIKE_Z - b.p.z) / (next.p.z - b.p.z);
      return { at: between(b.p, next.p, part), ticks: i + part };
    }
    b = next;
  }
  return { at: b.p, ticks: 600 };
}

function launch(s: SimState): SimState {
  const { serve, ball, rng } = planServe(s.rng, s.config, s.number);
  const { at, ticks } = predictCrossing(ball);
  return emit(
    setFeet({
      ...s,
      phase: 'serve',
      since: s.tick,
      rng,
      ball,
      bounces: 0,
      serve: { ...serve, launchedAt: s.tick, arrives: { at, tick: s.tick + ticks } },
    }),
    'launch',
  );
}

/** Feet are committed this many ticks before the ball arrives, so the swing itself can't switch sides. */
export const COMMIT = 36;
/** How far from the body's centre the ball is met. */
export const ARM = 0.75;

/** Stands beside the coming ball, on the side the racket is held or else the nearer one. */
function setFeet(s: SimState): SimState {
  if (s.phase !== 'serve' || !s.serve || s.serve.arrives.tick - s.tick < COMMIT) return s;
  const { x } = s.serve.arrives.at;
  const side = s.stance ?? (x >= READY_X * s.serve.court ? 1 : -1);
  return { ...s, side, playerTo: x - side * ARM };
}

function moveThroughAir(ball: Ball): { ball: Ball; bounced: Vec | null } {
  const next = fly(ball);
  if (next.p.y > RADIUS || next.v.y >= 0) return { ball: next, bounced: null };
  const bounced = between(ball.p, next.p, Math.min(1, Math.max(0, (ball.p.y - RADIUS) / (ball.p.y - next.p.y || 1))));
  return { ball: bounce({ ...next, p: bounced }), bounced };
}

function moveBall(s: SimState): SimState {
  if (!s.ball) return s;
  const from = s.ball.p;
  const { ball, bounced } = moveThroughAir(s.ball);
  let n: SimState = { ...s, ball };
  if (bounced) {
    const touch = contact(n.tick, bounced, 'floor', s.ball.v.y);
    n = emit({ ...n, bounces: s.bounces + 1, contact: touch }, 'bounce', s.bounces, touch.force);
  }

  if (s.phase === 'serve') {
    if (!s.crossing && ball.p.z >= STRIKE_Z) {
      const part = (STRIKE_Z - from.z) / (ball.p.z - from.z);
      const crossing = { tick: s.tick - 1 + part, at: between(from, ball.p, part), side: s.side };
      n = { ...n, crossing };
      const { window } = LEVELS[s.config.level];
      if (n.swing && Math.abs(n.swing.peak - crossing.tick) <= window) return strike(n, n.swing, crossing, window);
    }
    if (n.crossing && n.tick - n.crossing.tick >= MISS_AFTER) return missed(n, n.crossing.tick);
    return n;
  }

  if (s.phase !== 'return') return n;
  if (from.z > 0 && ball.p.z <= 0) {
    const at = between(from, ball.p, from.z / (from.z - ball.p.z));
    if (at.y - RADIUS < netHeight(at.x) && Math.abs(at.x) < COURT.postX + 0.4) {
      const dropped: Ball = { p: { ...at, z: 0.08 }, v: { x: ball.v.x * 0.15, y: 0, z: -ball.v.z * 0.06 }, w: { x: 0, y: 0, z: 0 } };
      return finish(emit({ ...n, ball: dropped }, 'net'), 'net', null);
    }
  }
  if (bounced) {
    const inCourt = bounced.z < 0 && bounced.z >= -COURT.halfLength - RADIUS && Math.abs(bounced.x) <= COURT.halfWidth + RADIUS;
    const zone = ZONES[s.zone]!;
    const onTarget = Math.hypot(bounced.x - zone.x, bounced.z - zone.z) <= zone.r;
    return finish(n, inCourt ? (onTarget ? 'target' : 'in') : 'out', { x: bounced.x, z: bounced.z });
  }
  return n;
}

/** Radians per second about the vertical for a full wrist roll; the returner hits towards -z. */
const FULL_CURVE = 32 * 2 * Math.PI;
export const sidespin = (curve: number) => -curve * FULL_CURVE;

export function describeSpin({ lift, curve }: Pick<Swing, 'lift' | 'curve'>): string {
  const roll = lift > 0.25 ? 'topspin' : lift < -0.25 ? 'backspin' : '';
  const side = curve > 0.2 ? 'curving right' : curve < -0.2 ? 'curving left' : '';
  return [roll, side].filter(Boolean).join(', ');
}

/** Racket meets ball. Timing steers it, power sets pace and depth, lift sets spin. */
function strike(s: SimState, swing: NonNullable<SimState['swing']>, crossing: NonNullable<SimState['crossing']>, window: number): SimState {
  const error = (swing.peak - crossing.tick) / window; // -1 early to 1 late
  const quality = 1 - Math.abs(error) ** 1.6;
  // Swinging flat out needs topspin to bring the ball down in time.
  const overhit = Math.max(0, 0.9 * swing.power - 0.55 - 0.45 * Math.max(0, swing.lift)) * 6;
  const shot = {
    from: crossing.at,
    // Early contact is out in front and pulls the ball across; late contact sends it down your own side.
    to: { x: crossing.side * error * 5.2, z: -(6.2 + 4.2 * swing.power + overhit) },
    topspin: swing.lift >= 0 ? 8 + 40 * swing.lift : 8 + 48 * swing.lift,
    sidespin: 0,
  };
  let speed = (16 + 21 * swing.power) * (0.78 + 0.22 * quality);
  let ball = aim({ ...shot, speed });
  if (quality < 0.6) {
    // Mistimed: an early swing rolls over the ball and drives it down, a late one pops it up.
    const tilt = (0.6 - quality) * 0.16 * Math.sign(error);
    ball = { ...ball, v: { ...ball.v, y: ball.v.y + speed * tilt } };
  } else {
    // A clean hit finds the pace that clears the net.
    for (let i = 0; i < 14 && (landing(ball).overNet ?? -1) < 0.12; i++) {
      speed *= 0.95;
      ball = aim({ ...shot, speed });
    }
  }
  // Curve is not aimed for: it bends the ball away from where timing sent it.
  ball = { ...ball, w: { ...ball.w, y: sidespin(swing.curve) } };
  const touch = contact(s.tick, crossing.at, 'strings', speed);
  return emit(
    { ...s, phase: 'return', since: s.tick, ball, bounces: 0, contact: touch, hit: { timing: (swing.peak - crossing.tick) * MS_PER_TICK, quality, kmh: speed * 3.6, spin: describeSpin(swing), tick: s.tick, force: touch.force } },
    'hit',
    '',
    touch.force,
  );
}

function missed(s: SimState, crossedAt: number): SimState {
  const swung = s.swing && s.serve && s.swing.peak > s.serve.launchedAt;
  return finish(s, 'miss', null, swung ? (s.swing!.peak - crossedAt) * MS_PER_TICK : null);
}

const POINTS: Record<Outcome, number> = { target: 3, in: 1, out: 0, net: 0, miss: 0 };

function finish(s: SimState, outcome: Outcome, landed: Result['landed'], timing: number | null = s.hit?.timing ?? null): SimState {
  const result: Result = { serve: s.number, outcome, points: POINTS[outcome], timing, kmh: s.hit?.kmh ?? 0, landed, spin: s.hit?.spin ?? '' };
  return emit({ ...s, phase: 'over', since: s.tick, results: [...s.results, result] }, 'result');
}

// ---------- Reading the results ----------

export interface Summary {
  points: number;
  returned: number;
  streak: number;
  bestStreak: number;
  fastest: number;
  /** Median timing in ms over every swing, or null. */
  timing: number | null;
}

export function summarise(results: readonly Result[]): Summary {
  let streak = 0;
  let bestStreak = 0;
  for (const r of results) {
    streak = r.points > 0 ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
  }
  const good = results.filter((r) => r.points > 0);
  const timings = results.flatMap((r) => (r.timing === null ? [] : [r.timing])).sort((a, b) => a - b);
  return {
    points: results.reduce((n, r) => n + r.points, 0),
    returned: good.length,
    streak,
    bestStreak,
    fastest: Math.max(0, ...good.map((r) => r.kmh)),
    timing: timings.length ? timings[Math.floor(timings.length / 2)]! : null,
  };
}
