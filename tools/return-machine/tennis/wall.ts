/**
 * The wall game as a pure function. One or two players hit in turn against a wall; the ball
 * may bounce once on the floor before the next player reaches it. Practice is the same for one,
 * without lines, misses or an end: any ball that comes back counts. Same rules of purity as sim.ts.
 *
 * Same axes too: the wall stands at z = 0 and the players at +z, hitting towards -z.
 */
import { random } from '../../../src/motion/random.ts';
import { hold, racketAt, size, times, type Held, type Racket } from './arm.ts';
import { between, bounce, DT, fly, RADIUS, type Ball, type Vec } from './physics.ts';
import { ARM, COMMIT, contact, describeSpin, LEVELS, MS_PER_TICK, sidespin, type Config, type Contact, type GameEvent, type Input, type Level, type Player, type Side, type Swing } from './sim.ts';
import { heldRacket, meet as meetRacket, nudge, squareness, type Grip } from './strings.ts';

export const WALL = {
  halfWidth: 4.6,
  /** The ball must hit above the line and below the top. */
  line: 0.914,
  top: 4.4,
  /** Back edge of the floor. */
  back: 11.5,
} as const;

/** Where a player likes to meet the ball, given time. */
const STRIKE_Z = 9.4;
const HOME: readonly Vec[] = [
  { x: -1.4, y: 0, z: 9.9 },
  { x: 1.4, y: 0, z: 9.9 },
];
/** Where to wait for the next volley. */
const UP_CLOSE = 6.5;
const RUN = 3.4;
/** Practice is about the hit and not the legs. */
const EASY_RUN = 6;
const EASY_REACH = 0.7;
/** Metres short of the ball at which a player is stretched, and beaten. */
const STRETCH = 0.4;
const BEATEN = 1.7;
const PACE: Record<Level, number> = { rally: 0.92, club: 1.06, tour: 1.2 };
const WALL_BOUNCE = 0.82;

export const WIN_AT = 7;
export const LIVES = 3;

export type Fault = 'late' | 'early' | 'no-swing' | 'beaten' | 'low' | 'high' | 'wide' | 'out' | 'short' | 'edge' | 'past';

export interface Arrival {
  /** Where and when the next player can hit the ball. */
  at: Vec;
  tick: number;
  side: Side;
  /** Taken out of the air, close to the wall. */
  volley: boolean;
}

export interface WallPlayer {
  x: number;
  z: number;
  /** Where they are running to. */
  to: { x: number; z: number };
  swing: Swing | null;
  /** Where the racket is held, or null for no preference. */
  stance: Side | null;
  /** A real racket, once its phone has said how it is held. */
  held: Held | null;
}

export interface WallState {
  game: 'wall' | 'practice';
  tick: number;
  config: Config;
  rng: number;
  phase: 'idle' | 'ready' | 'rally' | 'over';
  since: number;
  /** Rallies started in this match. */
  number: number;
  ball: Ball | null;
  bounces: number;
  touchedWall: boolean;
  players: readonly [WallPlayer, WallPlayer];
  /** Who has to hit next. */
  turn: Player;
  /** Null once the ball can't be returned, because the last shot was a fault. */
  arrival: Arrival | null;
  /** Hits in this rally, and the longest rally of the match. */
  shots: number;
  longest: number;
  /** Points each; in solo, score[1] counts misses. */
  score: readonly [number, number];
  /** How the last rally ended. `player` made the mistake. */
  end: { player: Player; fault: Fault; timing: number | null } | null;
  lastHit: { player: Player; /** Null for a real racket: there is no moment it should have been. */ timing: number | null; kmh: number; spin: string; tick: number; side: Side; force: number } | null;
  contact: Contact | null;
  /** Why a real racket didn't meet the ball that has just gone by. */
  missed: 'edge' | 'beaten' | null;
  /** Where the ball last hit the wall, newest last. */
  marks: readonly { x: number; y: number }[];
  timings: readonly { player: Player; timing: number; good: boolean }[];
  events: readonly GameEvent[];
}

/** How long to wait before a ball is fed, and after one is lost. */
const WAIT = { wall: { ready: 110, over: 170 }, practice: { ready: 60, over: 80 } };
const MARKS = 8;
const MISS_AFTER = 48;

const other = (p: Player): Player => (p === 0 ? 1 : 0);
/** A racket the ball can hit at any time. Without a phone's motion there is none, and swings count as usual. */
export const isReal = (s: Pick<WallState, 'game' | 'config' | 'players'>) => s.game === 'practice' && s.config.racket === 'real' && s.players[0].held !== null;
export const alone = (s: Pick<WallState, 'game' | 'config'>) => s.game === 'practice' || s.config.players === 1;
export const matchOver = (s: Pick<WallState, 'game' | 'score' | 'config'>) => (s.game === 'practice' ? false : s.config.players === 1 ? s.score[1] >= LIVES : Math.max(...s.score) >= WIN_AT);

export function initialWall(rng: number, config: Config): WallState {
  const at = (p: Player): WallPlayer => ({ x: HOME[p]!.x, z: HOME[p]!.z, to: HOME[p]!, swing: null, stance: null, held: null });
  return {
    game: config.game === 'practice' ? 'practice' : 'wall',
    tick: 0,
    config,
    rng,
    phase: 'idle',
    since: 0,
    number: 0,
    ball: null,
    bounces: 0,
    touchedWall: false,
    players: [at(0), at(1)],
    turn: 0,
    arrival: null,
    shots: 0,
    longest: 0,
    score: [0, 0],
    end: null,
    lastHit: null,
    contact: null,
    missed: null,
    marks: [],
    timings: [],
    events: [],
  };
}

const emit = (s: WallState, kind: GameEvent['kind'], detail: number | string = '', force = 0.5): WallState => ({ ...s, events: [...s.events.slice(-7), { id: `${s.since}:${s.shots}:${kind}${detail}`, kind, force }] });

const withPlayer = (s: WallState, p: Player, change: Partial<WallPlayer>): WallState => {
  const next = { ...s.players[p], ...change };
  return { ...s, players: p === 0 ? [next, s.players[1]] : [s.players[0], next] };
};

export function stepWall(prev: WallState, inputs: readonly Input[]): WallState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1, players: [run(s.players[0], s.game), run(s.players[1], s.game)] };
  const elapsed = s.tick - s.since;
  const wait = WAIT[s.game];
  switch (s.phase) {
    case 'idle':
      return s;
    case 'ready':
      return elapsed >= wait.ready ? feed(s) : s;
    case 'over':
      if (elapsed < wait.over) return moveBall(s);
      return matchOver(s) ? { ...s, phase: 'idle', since: s.tick, ball: null } : ready(s);
    case 'rally':
      return moveBall(s);
  }
}

function applyInput(s: WallState, i: Input): WallState {
  switch (i.k) {
    case 'start':
      return ready({ ...s, number: 0, score: [0, 0], longest: 0, end: null, lastHit: null, marks: [], timings: [] });
    case 'stop':
      return { ...s, phase: 'idle', since: s.tick, ball: null, arrival: null };
    case 'config':
      return { ...s, config: { ...s.config, ...i.config } };
    case 'swing':
      return withPlayer(s, i.player, { swing: { peak: i.peak, power: i.power, lift: i.lift, curve: i.curve } });
    case 'stance':
      return setFeet(withPlayer(s, i.player, { stance: i.side }));
    case 'pose': {
      const n = withPlayer(s, i.player, { held: i.pose && hold(s.players[i.player].held, i.pose) });
      const a = n.arrival;
      // Lifting the racket in front of you says you want the ball out of the air.
      return a && a.tick - n.tick >= COMMIT && i.player === n.turn && a.volley !== volleying(n) ? expect(n) : setFeet(n);
    }
  }
}

function run(p: WallPlayer, game: WallState['game']): WallPlayer {
  const dx = p.to.x - p.x;
  const dz = p.to.z - p.z;
  const far = Math.hypot(dx, dz);
  const pace = Math.min(far, (game === 'practice' ? EASY_RUN : RUN) * DT);
  return far < 1e-6 ? p : { ...p, x: p.x + (dx / far) * pace, z: p.z + (dz / far) * pace };
}

/** Both walk home; players take it in turns to receive the first ball. */
function ready(s: WallState): WallState {
  const number = s.number + 1;
  const turn: Player = alone(s) || number % 2 === 1 ? 0 : 1;
  let n: WallState = { ...s, phase: 'ready', since: s.tick, number, turn, ball: null, bounces: 0, touchedWall: false, arrival: null, missed: null, shots: 0, end: null, lastHit: s.game === 'practice' ? s.lastHit : null };
  for (const p of [0, 1] as const) n = withPlayer(n, p, { to: HOME[p]! });
  return emit(n, 'load');
}

/** The wall serves: an easy ball out of the middle, towards whoever is receiving. */
function feed(s: WallState): WallState {
  const r = random(s.rng);
  const to = HOME[s.turn]!.x + (r.value * 2 - 1) * 1.2;
  const ball: Ball = { p: { x: 0, y: 1.6, z: 0.1 }, v: { x: to / 0.95, y: 2.6, z: 11 }, w: { x: 0, y: 0, z: 0 } };
  return emit(expect({ ...s, phase: 'rally', since: s.tick, rng: r.next, ball, touchedWall: true, bounces: 0 }), 'launch');
}

// ---------- Ball ----------

interface Moved {
  ball: Ball;
  touched: 'floor' | 'wall' | null;
  at: Vec;
}

export function move(ball: Ball): Moved {
  const next = fly(ball);
  if (ball.p.z > RADIUS && next.p.z <= RADIUS && next.v.z < 0) {
    const at = between(ball.p, next.p, (ball.p.z - RADIUS) / (ball.p.z - next.p.z));
    if (at.y > RADIUS) {
      // The wall mirrors spin as well as direction, so backspin is still backspin and a curve keeps its bend.
      const { v, w } = next;
      return { ball: { p: at, v: { x: v.x, y: v.y, z: -v.z * WALL_BOUNCE }, w: { x: -w.x, y: -w.y, z: w.z } }, touched: 'wall', at };
    }
  }
  if (next.p.y <= RADIUS && next.v.y < 0) {
    const at = between(ball.p, next.p, Math.min(1, Math.max(0, (ball.p.y - RADIUS) / (ball.p.y - next.p.y || 1))));
    return { ball: bounce({ ...next, p: at }), touched: 'floor', at };
  }
  return { ball: next, touched: null, at: next.p };
}

/** With `easy`, as in practice, a ball may hit the wall anywhere and land anywhere. */
const wallFault = ({ x, y }: Vec, easy: boolean): Fault | null => (y < WALL.line && !easy ? 'low' : y > WALL.top ? 'high' : Math.abs(x) > WALL.halfWidth ? 'wide' : null);
const floorFault = ({ x, z }: Vec, easy: boolean): Fault | null => (!easy && (Math.abs(x) > WALL.halfWidth || z > WALL.back) ? 'out' : null);
/** How often the ball may touch the floor on its way to the wall. */
const mayBounce = (easy: boolean) => (easy ? 2 : 0);

/** Follows a shot off the racket to its first floor bounce after the wall. `fault` is the first rule it breaks. */
export function outcome(ball: Ball, easy = false): { fault: Fault | null; at: Vec; wall: Vec | null } {
  let b = ball;
  let wall: Vec | null = null;
  let fault: Fault | null = null;
  let early = 0;
  for (let i = 0; i < 700; i++) {
    const m = move(b);
    if (m.touched === 'wall') {
      wall = m.at;
      fault ??= wallFault(m.at, easy);
    }
    if (m.touched === 'floor' && (wall || ++early > mayBounce(easy))) return { fault: fault ?? (wall ? floorFault(m.at, easy) : 'short'), at: m.at, wall };
    b = m.ball;
  }
  return { fault: 'high', at: b.p, wall };
}

/** Where the next player meets a good ball: at their usual depth, or forward if it dies first. */
export function meet(ball: Ball, bounces: number): { at: Vec; ticks: number } {
  let b = ball;
  let left = 2 - bounces;
  let best: { at: Vec; ticks: number } | null = null;
  for (let ticks = 1; ticks < 700; ticks++) {
    const m = move(b);
    b = m.ball;
    if (b.v.z <= 0) continue; // still on its way to the wall
    if (m.touched === 'floor' && --left === 0) break;
    // On the full if it carries that far, otherwise after the bounce while it is still at a good height.
    // The last such moment gives the player the longest to get there.
    if (left === 1 && (!best || b.p.y >= 0.75 || b.p.y > best.at.y)) best = { at: b.p, ticks };
    if (b.p.z >= STRIKE_Z && b.p.y >= 0.7 && b.p.y <= 1.9) return best ?? { at: b.p, ticks };
    if (b.p.z >= WALL.back + 1) break;
  }
  return best ?? { at: b.p, ticks: 1 };
}

/** The easiest height for a volley. */
const VOLLEY_Y = 1.35;
/** Where the player can best get to the ball before it lands, or null when there is no such place. */
function meetInAir(ball: Ball, bounces: number, from: { x: number; z: number }): { at: Vec; ticks: number } | null {
  if (bounces > 0) return null;
  let b = ball;
  let best: { at: Vec; ticks: number } | null = null;
  const off = (y: number) => Math.abs(y - VOLLEY_Y);
  for (let ticks = 1; ticks < 400; ticks++) {
    const m = move(b);
    b = m.ball;
    if (b.v.z <= 0) continue;
    if (m.touched === 'floor' || b.p.z > STRIKE_Z) break;
    const far = Math.hypot(b.p.x - from.x, b.p.z + ARM - from.z) - ARM;
    if (b.p.y > 0.9 && b.p.y < 1.9 && b.p.z > 2.5 && far <= ticks * EASY_RUN * DT && (!best || off(b.p.y) < off(best.at.y))) best = { at: b.p, ticks };
  }
  return best;
}

/** Held up and in front, a real racket asks for a volley. */
function volleying(s: WallState): boolean {
  const { held } = s.players[s.turn];
  if (!held || !isReal(s)) return false;
  const { shaft } = racketAt(held, held.t);
  return shaft.y > 0.4 && shaft.z < 0.2;
}
const gripOf = (s: WallState, p: WallPlayer): Grip | null => (isReal(s) && p.held ? { x: p.x, z: p.z, held: p.held } : null);
/** The racket as it is held on the court, for whoever has a real one. */
export function racketOf(s: WallState, p: Player, tick: number, ball: Vec | null): Racket | null {
  const grip = gripOf(s, s.players[p]);
  return grip && heldRacket(grip, tick, ball);
}

/** Works out who must go where for the ball now in flight. */
function expect(s: WallState): WallState {
  const me = s.players[s.turn];
  const volley = volleying(s);
  const { at, ticks } = (volley && meetInAir(s.ball!, s.bounces, me)) || meet(s.ball!, s.bounces);
  return setFeet({ ...s, arrival: { at, tick: s.tick + ticks, side: at.x >= me.x ? 1 : -1, volley } }, true);
}

/** Where a real racket will be when it meets the ball, from the feet. One that is drawn back comes through at the side. */
function strikeZone(held: Held): { x: number; z: number } {
  const { middle, shaft } = racketAt(held, held.t);
  const side = Math.sign(middle.x) || 1;
  const back = Math.min(1, Math.max(0, (shaft.z - 0.4) / 0.4));
  return { x: middle.x + (side * Math.max(1, Math.abs(middle.x)) - middle.x) * back, z: Math.min(-0.25, middle.z) };
}

/** Sends the next player to stand beside the ball, on the side they hold the racket. */
function setFeet(s: WallState, fresh = false): WallState {
  const a = s.arrival;
  if (!a || (!fresh && a.tick - s.tick < COMMIT)) return s;
  const me = s.players[s.turn];
  if (me.held && isReal(s)) {
    const { x, z } = strikeZone(me.held);
    return withPlayer({ ...s, arrival: { ...a, side: x >= 0 ? 1 : -1 } }, s.turn, { to: { x: a.at.x - x, z: a.at.z - z } });
  }
  const side = me.stance ?? a.side;
  return withPlayer({ ...s, arrival: { ...a, side } }, s.turn, { to: { x: a.at.x - side * ARM, z: a.at.z + 0.3 } });
}

function moveBall(s: WallState): WallState {
  if (!s.ball) return s;
  const { ball, touched, at } = move(s.ball);
  let n: WallState = { ...s, ball };
  if (touched) {
    const { v } = s.ball;
    // Backspin digs in: the ball gives up a good part of its pace where it lands.
    const bite = touched === 'floor' && s.ball.w.x * v.z < 0 && Math.abs(v.z) - Math.abs(ball.v.z) > 1.8;
    const touch = contact(n.tick, at, touched, touched === 'wall' ? v.z : v.y, bite);
    n = { ...n, contact: touch, bounces: touched === 'wall' ? 0 : s.bounces + 1 };
    if (touched === 'wall') n = { ...n, touchedWall: true, marks: [...n.marks.slice(1 - MARKS), { x: at.x, y: at.y }] };
    n = emit(n, touched === 'wall' ? 'wall' : bite ? 'bite' : 'bounce', s.tick, touch.force);
  }
  if (s.phase !== 'rally') return n;

  // Did the last shot break a rule?
  if (touched && s.shots > 0) {
    const easy = s.game === 'practice';
    const fault = touched === 'wall' ? wallFault(at, easy) : !s.touchedWall ? (n.bounces > mayBounce(easy) ? 'short' : null) : s.bounces === 0 ? floorFault(at, easy) : null;
    if (fault) return finish(n, alone(s) ? 0 : other(s.turn), fault, s.lastHit?.timing ?? null);
  }

  const player = n.players[n.turn];
  const grip = gripOf(n, player);
  if (grip) return s.touchedWall && s.ball.v.z > 0 ? passRacket(n, grip, s.ball) : n;

  const a = s.arrival;
  if (!a) return n;
  const reached = s.game === 'practice' ? Math.max(EASY_REACH, reach(player)) : reach(player);
  if (n.tick === a.tick) {
    const window = LEVELS[s.config.level].window * reached;
    const { swing } = player;
    if (swing && window > 0 && Math.abs(swing.peak - a.tick) <= window) return strike(n, swing, a, window);
    return n;
  }
  if (n.tick - a.tick >= MISS_AFTER) {
    const swing = player.swing && player.swing.peak > a.tick - 90 ? player.swing : null;
    const timing = swing ? (swing.peak - a.tick) * MS_PER_TICK : null;
    const beaten = reached === 0 || (swing && Math.abs(swing.peak - a.tick) <= LEVELS[s.config.level].window);
    return finish(n, n.turn, beaten ? 'beaten' : timing === null ? 'no-swing' : timing < 0 ? 'early' : 'late', timing);
  }
  return n;
}

/** Once a ball is this far behind a player, or has landed this often, it is lost. */
const BEHIND = 1.6;
const LANDINGS = 3;
/** A face less square to the ball than this explains a miss. */
const SQUARE = 0.35;
/** A shot off a real racket has to come back at least this far from the wall, or nobody could get to it. After a volley further, for the next one. */
const CARRY_Z = 3.4;

/** The ball on its way past a real racket: whatever it runs into, it bounces off. */
function passRacket(s: WallState, grip: Grip, before: Ball): WallState {
  const met = meetRacket(grip, s.tick, before, s.ball!);
  if (met && typeof met === 'object') {
    const pace = PACE[s.config.level];
    const ball = nudge({ ...met.ball, v: times(met.ball.v, pace) }, s.bounces ? CARRY_Z : CARRY_Z + 2, (b) => {
      const { fault, at } = outcome(b, true);
      return fault ? -1 : at.z;
    });
    const speed = size(ball.v);
    return struck(s, ball, { at: ball.p, speed, side: ball.p.x >= grip.x ? 1 : -1, timing: null, spin: [s.bounces ? '' : 'volley', spinOf(ball)].filter(Boolean).join(', ') });
  }
  const { p, v } = s.ball!;
  const racket = heldRacket(grip, s.tick, null);
  const goingBy = before.p.z < racket.middle.z && p.z >= racket.middle.z;
  const missed = met === 'edge' || (goingBy && squareness(racket, v) < SQUARE) ? 'edge' : (s.missed ?? met);
  const n: WallState = missed === s.missed ? s : { ...s, missed };
  if (p.z - grip.z < BEHIND && s.bounces < LANDINGS) return n;
  return finish(n, n.turn, missed ?? 'past', null);
}

/** In words, for a ball on its way to the wall. */
function spinOf({ w }: Ball): string {
  const turns = 2 * Math.PI;
  return describeSpin({ lift: -w.x / turns > 12 ? 1 : -w.x / turns < -14 ? -1 : 0, curve: -w.y / turns > 14 ? 1 : -w.y / turns < -14 ? -1 : 0 });
}

/** 1 with feet set, less when stretching, 0 when the ball is past them. */
export function reach(p: WallPlayer): number {
  const gap = Math.hypot(p.to.x - p.x, p.to.z - p.z);
  if (gap >= BEATEN) return 0;
  return gap <= STRETCH ? 1 : 1 - (0.6 * (gap - STRETCH)) / (BEATEN - STRETCH);
}

/** Launches so the ball comes off the wall and lands at `to`, ignoring any curve. */
export function aimOffWall(from: Vec, to: { x: number; z: number }, speed: number, topspin: number): Ball {
  let heading = (to.x - from.x) / (from.z + to.z); // sideways per metre of travel towards the wall and back
  let ball!: Ball;
  for (let pass = 0; pass < 3; pass++) {
    const norm = Math.hypot(1, heading);
    let lo = -0.2;
    let hi = 0.75;
    let landed!: Vec;
    for (let i = 0; i < 14; i++) {
      const up = (lo + hi) / 2;
      const flat = (Math.cos(up) * speed) / norm;
      ball = { p: from, v: { x: heading * flat, y: Math.sin(up) * speed, z: -flat }, w: { x: -topspin * 2 * Math.PI, y: 0, z: 0 } };
      const o = outcome(ball);
      landed = o.at;
      if (!o.wall || o.at.z < to.z) lo = up;
      else hi = up;
    }
    heading += (to.x - landed.x) / (from.z + to.z);
  }
  return ball;
}

function strike(s: WallState, swing: Swing, a: Arrival, window: number): WallState {
  const error = (swing.peak - a.tick) / window;
  const quality = 1 - Math.abs(error) ** 1.6;
  const back = Math.max(0, -swing.lift);
  const top = Math.max(0, swing.lift);
  // Rallies quicken as they go on. Backspin takes pace off and drops short.
  const pace = PACE[s.config.level] * (s.game === 'practice' ? 1 : Math.min(1.25, 1 + s.shots * 0.015));
  const easy = s.game === 'practice';
  // In practice a gentle swing is gentler and a full one fuller, so the ball answers to effort.
  let speed = (easy ? 13 + 19 * swing.power : 15 + 13 * swing.power) * pace * (0.85 + 0.15 * quality) * (1 - 0.25 * back);
  const to = {
    x: a.at.x * 0.15 + a.side * error * 4.4,
    // In practice backspin still lands within reach, so there is time to see it dig in.
    z: easy ? 4.8 + 3.2 * swing.power + 0.8 * top - 1.4 * back : Math.max(1.8, 3.6 + 3.4 * swing.power + 0.8 * top - 3.2 * back),
  };
  const spin = 6 + 36 * top - 46 * back;
  let ball = aimOffWall(a.at, to, speed, spin);
  // A clean hit always gets there: harder if it would fall short of the wall, deeper if it would go under the line.
  for (let i = 1; quality >= 0.5 && i <= 14; i++) {
    const { fault } = outcome(ball, easy);
    if (fault !== 'low' && fault !== 'short') break;
    speed *= fault === 'short' ? 1.08 : 0.98;
    ball = aimOffWall(a.at, { ...to, z: to.z + 0.5 * i }, speed, spin);
  }
  if (quality < 0.5) {
    // Mistimed: early drives it down into the foot of the wall, late balloons it.
    ball = { ...ball, v: { ...ball.v, y: ball.v.y + speed * (0.5 - quality) * (error < 0 ? -0.12 : 0.26) } };
  }
  ball = { ...ball, w: { ...ball.w, y: sidespin(swing.curve) } };

  return struck(s, ball, { at: a.at, speed, side: a.side, timing: (swing.peak - a.tick) * MS_PER_TICK, spin: describeSpin(swing) });
}

/** The ball has just left a racket. */
function struck(s: WallState, ball: Ball, { at, speed, side, timing, spin }: { at: Vec; speed: number; side: Side; timing: number | null; spin: string }): WallState {
  const easy = s.game === 'practice';
  const hitter = s.turn;
  const touch = contact(s.tick, at, 'strings', speed);
  let n: WallState = {
    ...s,
    ball,
    bounces: 0,
    touchedWall: false,
    shots: s.shots + 1,
    longest: Math.max(s.longest, s.shots + 1),
    turn: alone(s) ? 0 : other(hitter),
    arrival: null,
    contact: touch,
    missed: null,
    lastHit: { player: hitter, timing, kmh: speed * 3.6, spin, tick: s.tick, side, force: touch.force },
    timings: timing === null ? s.timings : [...s.timings.slice(-7), { player: hitter, timing, good: true }],
  };
  // After a volley, stay up for the next.
  n = withPlayer(n, hitter, { to: alone(s) ? { x: 0, z: volleying(s) ? UP_CLOSE : HOME[0]!.z } : HOME[hitter]! });
  if (!outcome(ball, easy).fault) n = expect(n);
  return emit(n, 'hit', '', touch.force);
}

function finish(s: WallState, player: Player, fault: Fault, timing: number | null): WallState {
  const winner = other(player);
  const missed = fault === 'late' || fault === 'early';
  const score: [number, number] = alone(s) ? [s.longest, s.score[1] + 1] : [s.score[0] + (winner === 0 ? 1 : 0), s.score[1] + (winner === 1 ? 1 : 0)];
  return emit(
    {
      ...s,
      phase: 'over',
      since: s.tick,
      arrival: null,
      score,
      end: { player, fault, timing },
      timings: missed && timing !== null ? [...s.timings.slice(-7), { player, timing, good: false }] : s.timings,
    },
    'result',
  );
}
