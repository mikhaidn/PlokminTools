/**
 * The play as a pure `(state, inputs) -> state`, one tick at a time. `stepPlay` copies what it is
 * given and works on the copy, so an old state can be gone back to when an input turns up late.
 */
import { ALL_BUTTONS, bit, BUTTONS, clamp, ease, HIGH, MID, other, PLAYERS, REST, wayOf, type Button, type EventKind, type Guard, type Input, type Kind, type Length, type Level, type Pad, type Player, type PlayEvent } from './rules.ts';
import { CELLAR, doorOf, floorAt, HALF, setAt, WIDE } from './stage.ts';
import { think, type Mind } from './understudy.ts';

export type Act =
  | 'stand' | 'run' | 'air' | 'duck' | 'roll'
  | 'lunge' | 'shove' | 'kick' | 'toss'
  | 'stagger' | 'down' | 'touched' | 'away' | 'enter';

export interface Fencer {
  kind: Kind;
  act: Act;
  /** Ticks since `act` began. */
  t: number;
  /** How long a stagger, a sit-down or a time under the stage lasts. */
  wait: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: 1 | -1;
  /** Feet on the boards. */
  on: boolean;
  guard: Guard;
  /** The height that a lunge or a throw goes at. It doesn't change on the way. */
  cut: Guard;
  /** Whether there is a sword in their hand, and for how many ticks there hasn't been. */
  armed: boolean;
  bare: number;
  /** Ticks that somebody has been behind them. */
  behind: number;
  /** Ticks left behind in a set that the play has moved on from. */
  lost: number;
  /** When they were last knocked over. */
  fell: number;
  /** Down was pushed with the blade already low, which is ducking, until it is let go. */
  sunk: boolean;
  /** Everything their controller says, and the parts it says it in. */
  pad: Pad;
  hands: readonly [Pad, Pad, Pad];
  /** Ticks since each button went down, in the order of BUTTONS. */
  since: number[];
  /** What the understudy is up to. */
  mind: Mind | null;
}

/** A sword that nobody holds. */
export interface Loose {
  id: number;
  /** `fly` is thrown and can touch somebody, `spin` is on its way to the floor. */
  how: 'fly' | 'spin' | 'lie';
  owner: Player;
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
}

export interface Play {
  tick: number;
  phase: 'idle' | 'ready' | 'play' | 'over';
  /** Ticks left of `ready`. In `over`, ticks since it began. */
  clock: number;
  /** Ticks played. */
  time: number;
  length: Length;
  level: Level;
  /** The set that is on. */
  set: number;
  /** Who has the right of way: they alone can leave the set, towards their exit. */
  lead: Player | null;
  fencers: readonly [Fencer, Fencer];
  loose: readonly Loose[];
  /** Everybody holds still for a moment after a touch. */
  hold: number;
  /** Blades are against each other. */
  crossed: boolean;
  /** Touches made by each. */
  touches: readonly [number, number];
  winner: Player | null;
  /** The last quarter of a second of them. */
  events: readonly PlayEvent[];
  /** How many of each there have been, for their ids. */
  said: Readonly<Record<string, number>>;
}

export const READY = 110;
export const OVER = 330;
const KEEP_EVENTS = 15;

// ---------- How a fencer moves ----------
const GRAVITY = 0.19;
const JUMP = 3.7;
const RUN = 2.05;
/** Slow enough to keep the blade up, and to stop at the edge of a gap. */
const WALK = 1.1;
const CRAWL = 0.8;
/** Whoever is behind is a little faster. */
const CHASE = 2.28;
const STEP = 1.25;
const BACK = 1.15;
const ROLL = 3;
const ROLL_TICKS = 22;
/** From here on, two people facing each other are on guard. */
export const NEAR = 95;
/** Somebody who has been got past takes this long to turn round. */
const TURN = 14;
/** A press still counts this many ticks later. */
const EARLY = 6;
/** The highest step that needs no jump. */
const KERB = 5;

const HALF_BODY = 5;
const TALL = 36;
const DUCKED = 15;
const SAT = 18;

// ---------- Swords ----------
export const HEIGHTS: readonly [number, number, number] = [9, 20, 31];
const DUCK_HEIGHT = 8;
/** Two blades closer than this in height are the same height. */
const SAME = 5.5;
export const REACH = 23;
export const LUNGE = { from: 6, until: 12, ticks: 24, back: 16, reach: 40 };
export const SHOVE = { from: 5, until: 9, ticks: 20, reach: 17 };
export const TOSS = { at: 5, ticks: 16, speed: 6.4 };
/** With the same height, blades keep people this far apart. */
const APART = REACH * 2 - 3;
/** Closer than this, a blade that moves into another's height knocks it away. */
const BEAT = 41;
const SWOON = 24;
const PARRIED = 22;
const KNOCKED = 46;
/** Back on their feet, nobody can be knocked over again for this long. */
const STEADY = 60;
/** Under the stage, before anybody comes back. Late in a long play it takes longer, so that it ends. */
const AWAY = 22;
const LONG = 60 * 150;
/** Nobody drops in on top of somebody. */
const CLEAR = 85;
const ENTER = 28;
export const LOFT = 150;
/** Without a sword for this long, one comes down from the loft. */
const PROP = 210;
/** Feet this close to a sword that lies there pick it up. */
const HANDY = 11;
const LOST = 50;
const NEVER = 999;

const newcomer = (player: Player, kind: Kind): Fencer => ({
  kind, act: 'stand', t: 0, wait: 0, x: -wayOf(player) * 72, y: 0, vx: 0, vy: 0, face: wayOf(player), on: true, guard: MID, cut: MID, armed: true, bare: 0,
  behind: 0, lost: 0, fell: -NEVER, sunk: false, pad: REST, hands: [REST, REST, REST], since: BUTTONS.map(() => NEVER), mind: null,
});

export const initialPlay = (): Play => ({
  tick: 0, phase: 'idle', clock: 0, time: 0, length: 5, level: 'calm', set: 0, lead: null, fencers: [newcomer(0, 'person'), newcomer(1, 'understudy')],
  loose: [], hold: 0, crossed: false, touches: [0, 0], winner: null, events: [], said: {},
});

// ---------- Small questions ----------

export const lastSet = (s: Pick<Play, 'length'>): number => (s.length - 1) / 2;
/** On the stage, and somebody to reckon with. */
export const present = (f: Fencer): boolean => f.act !== 'touched' && f.act !== 'away' && f.act !== 'enter';
export const tallness = (f: Fencer): number => (f.act === 'duck' || f.act === 'roll' ? DUCKED : f.act === 'down' ? SAT : TALL);
const holds = (f: Fencer, b: Button) => (f.pad.b & bit(b)) !== 0;
const side = (v: number): -1 | 0 | 1 => (v > 0.35 ? 1 : v < -0.35 ? -1 : 0);
const hurries = (f: Fencer) => Math.abs(f.pad.x) > 0.75;

/** Uses up a press, if there was one just now. */
function take(f: Fencer, b: Button): boolean {
  const i = BUTTONS.indexOf(b);
  if (f.since[i]! > EARLY) return false;
  f.since[i] = NEVER;
  return true;
}
const go = (f: Fencer, act: Act, wait = 0) => Object.assign(f, { act, wait, t: 0 });

export interface Blade {
  tip: number;
  y: number;
  /** In the middle of a lunge. */
  out: boolean;
}
/** Where somebody's blade is, if it is in anybody's way. */
export function bladeOf(f: Fencer): Blade | null {
  if (!f.armed) return null;
  const at = (reach: number, height: number, out = false): Blade => ({ tip: f.x + f.face * reach, y: f.y + height, out });
  if (f.act === 'stand') return at(REACH, HEIGHTS[f.guard]);
  // Whoever crawls has both hands on the floor.
  if (f.act === 'duck') return Math.abs(f.vx) > 0.3 ? null : at(REACH, DUCK_HEIGHT);
  if (f.act !== 'lunge') return null;
  if (f.t < LUNGE.from) return at(REACH - 5, HEIGHTS[f.cut]);
  return f.t < LUNGE.until ? at(LUNGE.reach, HEIGHTS[f.cut], true) : null;
}

/** On guard, rather than running: there is somebody in front, and they aren't running away. */
export function engaged(f: Fencer, foe: Fencer): boolean {
  const ahead = (foe.x - f.x) * f.face;
  return present(foe) && ahead > 0 && ahead < NEAR && !(foe.face === f.face && foe.act !== 'stand');
}

const addUp = (hands: readonly Pad[]): Pad => ({
  x: hands.find((h) => h.x)?.x ?? 0,
  y: hands.find((h) => h.y)?.y ?? 0,
  g: hands.find((h) => h.g !== null)?.g ?? null,
  b: hands.reduce((b, h) => b | h.b, 0),
});

/** What a controller says has changed. */
function listen(f: Fencer, pad: Pad): void {
  const pressed = pad.b & ~f.pad.b & ALL_BUTTONS;
  BUTTONS.forEach((b, i) => pressed & bit(b) && (f.since[i] = 0));
  const [was, is] = [side(f.pad.y), side(pad.y)];
  if (is !== was) {
    f.sunk = false;
    if (is > 0) f.guard = Math.min(HIGH, f.guard + 1) as Guard;
    // Running, or with the blade as low as it goes, down is for ducking.
    else if (is < 0 && f.guard > 0 && f.act !== 'run' && f.act !== 'air') f.guard = (f.guard - 1) as Guard;
    else if (is < 0) {
      f.sunk = true;
      f.since[BUTTONS.indexOf('duck')] = 0;
    }
  }
  if (pad.g !== null) f.guard = pad.g;
  f.pad = pad;
}

// ---------- One tick ----------

type Say = (kind: EventKind, player: Player, x: number, y: number, power?: number) => void;

export function stepPlay(prev: Play, inputs: readonly Input[]): Play {
  const s: Play & { fencers: [Fencer, Fencer]; loose: Loose[]; touches: [number, number] } = {
    ...prev,
    tick: prev.tick + 1,
    fencers: prev.fencers.map((f) => ({ ...f, since: f.since.map((n) => (prev.hold ? n : Math.min(NEVER, n + 1))) })) as [Fencer, Fencer],
    loose: prev.loose.map((l) => ({ ...l })),
    touches: [...prev.touches],
  };
  const events = prev.events.filter((e) => s.tick - e.tick < KEEP_EVENTS);
  s.events = events;
  const say: Say = (kind, player, x, y, power = 0.5) => {
    const key = `${kind}-${player}`;
    s.said = { ...s.said, [key]: (s.said[key] ?? 0) + 1 };
    events.push({ id: `${key}-${s.said[key]}`, tick: s.tick, kind, player, x, y, power });
  };

  for (const input of inputs) {
    if (input.k === 'start') {
      s.fencers = PLAYERS.map((p) => ({ ...newcomer(p, input.kinds[p]), pad: s.fencers[p].pad, hands: s.fencers[p].hands })) as [Fencer, Fencer];
      Object.assign(s, { phase: 'ready', clock: READY, time: 0, length: input.length, level: input.level, set: 0, lead: null, loose: [], hold: 0, crossed: false, touches: [0, 0], winner: null });
      say('ready', 0, 0, 0);
    } else if (input.k === 'stop') s.phase = 'idle';
    else {
      const f = s.fencers[input.player];
      if (f.kind === 'understudy') continue;
      f.hands = f.hands.map((h, i) => (i === (input.hand ?? 0) ? input.pad : h)) as unknown as Fencer['hands'];
      listen(f, addUp(f.hands));
    }
  }

  if (s.phase === 'ready' && --s.clock <= 0) {
    s.phase = 'play';
    say('go', 0, 0, 0);
  } else if (s.phase === 'over') {
    s.clock++;
    if (s.clock === BEAR.at) say('bear', s.winner!, doorOf(s.winner!, lastSet(s)), 0);
    if (s.clock >= OVER) s.phase = 'idle';
  }
  if (s.phase !== 'play' && s.phase !== 'over') return s;
  if (s.hold > 0) {
    s.hold--;
    return s;
  }
  s.time++;

  // Both decide by how things stood before either moved, so neither goes first.
  const was = prev.fencers;
  for (const p of PLAYERS) {
    const f = s.fencers[p];
    const foe = was[other(p)];
    f.t++;
    if (f.kind === 'understudy' && s.phase === 'play') {
      const { pad, mind } = think(f, foe, s, p);
      listen(f, pad);
      f.mind = mind;
    }
    if (s.phase === 'play' || !present(f)) decide(f, p, foe, s, say);
    else f.vx *= 0.8;
    travel(f, p, s, say);
  }
  if (s.phase === 'play') {
    fence(s, was, say);
    swords(s, say);
    rightOfWay(s, say);
  }
  return s;
}

// ---------- What they do ----------

function decide(f: Fencer, p: Player, foe: Fencer, s: Play, say: Say): void {
  f.bare = f.armed ? 0 : f.bare + 1;
  switch (f.act) {
    case 'stand':
    case 'run':
    case 'duck':
      return onFeet(f, p, foe, s, say);
    case 'air':
      f.vx = ease(f.vx, side(f.pad.x) * RUN, 0.13);
      if (take(f, 'lunge')) {
        go(f, 'kick');
        Object.assign(f, { vx: f.face * 3.4, vy: Math.min(f.vy, 0) - 1.6 });
        say('swish', p, f.x, f.y + 10, 0.8);
      } else if (f.armed && take(f, 'throw')) toss(f);
      return;
    case 'kick':
      return;
    case 'roll':
      f.vx = f.face * ROLL * (f.t > ROLL_TICKS - 6 ? 0.8 : 1);
      if (f.t >= ROLL_TICKS) go(f, holds(f, 'duck') || f.sunk ? 'duck' : 'stand');
      return;
    case 'lunge':
      // A lunge out of a run carries the run with it.
      if (f.t === LUNGE.from) f.vx = f.face * Math.max(2.2, Math.abs(f.vx) * 1.35);
      if (f.t > LUNGE.until) f.vx *= 0.75;
      if (f.t >= LUNGE.ticks) go(f, 'stand');
      return;
    case 'shove':
      f.vx = f.t < SHOVE.until ? f.face * 1.6 : f.vx * 0.7;
      if (f.t >= SHOVE.ticks) go(f, 'stand');
      return;
    case 'toss':
      if (f.on) f.vx *= 0.8;
      if (f.t === TOSS.at) {
        f.armed = false;
        const id = s.tick * 2 + p;
        (s.loose as Loose[]).push({ id, how: 'fly', owner: p, x: f.x + f.face * 14, y: f.y + HEIGHTS[f.cut], vx: f.face * TOSS.speed, vy: 0, t: 0 });
        say('toss', p, f.x, f.y + HEIGHTS[f.cut]);
      }
      if (f.t >= TOSS.ticks) go(f, f.on ? 'stand' : 'air');
      return;
    case 'stagger':
    case 'down':
      if (f.on) f.vx *= 0.88;
      if (f.t >= f.wait) go(f, f.on ? 'stand' : 'air');
      return;
    case 'touched':
      if (!f.on) f.t = Math.min(f.t, 1); // they swoon once they've landed
      f.vx *= f.on ? 0.8 : 0.98;
      if (f.t === SWOON) say('trap', p, f.x, f.y);
      return;
    case 'away':
      return;
    case 'enter': {
      const down = floorAt(f.x) ?? 0;
      f.y = down + (LOFT - down) * (1 - f.t / ENTER) ** 1.4;
      if (f.t < ENTER) return;
      Object.assign(f, { y: down, on: true });
      say('land', p, f.x, down, 0.6);
      go(f, 'stand');
      return;
    }
  }
}

const toss = (f: Fencer) => Object.assign(go(f, 'toss'), { cut: f.guard });

function onFeet(f: Fencer, p: Player, foe: Fencer, s: Play, say: Say): void {
  const x = side(f.pad.x);
  if (take(f, 'jump')) {
    Object.assign(go(f, 'air'), { vy: JUMP, vx: x * RUN, on: false });
    if (x && !engaged(f, foe)) f.face = x;
    return say('jump', p, f.x, f.y);
  }
  if (holds(f, 'duck') || f.sunk) {
    if (x && hurries(f) && take(f, 'duck')) {
      Object.assign(go(f, 'roll'), { face: x });
      return say('roll', p, f.x, f.y);
    }
    if (x && !engaged(f, foe)) f.face = x;
    f.vx = x ? ease(f.vx, x * CRAWL, 0.12) : f.vx * 0.7;
    if (f.act !== 'duck') go(f, 'duck');
  } else if (f.act === 'duck') go(f, 'stand');
  if (take(f, 'lunge')) {
    if (f.act === 'duck') go(f, 'stand');
    Object.assign(go(f, f.armed ? 'lunge' : 'shove'), { cut: f.guard });
    return say('lunge', p, f.x, f.y + HEIGHTS[f.guard]);
  }
  if (f.armed && take(f, 'throw')) return void toss(f);
  if (f.act === 'duck') return;

  if (engaged(f, foe)) {
    f.behind = 0;
    if (f.act !== 'stand') go(f, 'stand');
    f.vx = ease(f.vx, x * (x === f.face ? STEP : BACK) * (hurries(f) ? 1 : 0.6), 0.22);
    return;
  }
  if (x) {
    f.behind = 0;
    f.face = x;
    if (!hurries(f)) {
      if (f.act !== 'stand') go(f, 'stand');
      f.vx = ease(f.vx, x * WALK, 0.2);
      return;
    }
    if (f.act !== 'run') go(f, 'run');
    const chasing = s.lead !== null && s.lead !== p && present(foe) && (foe.x - f.x) * x > 0;
    f.vx = ease(f.vx, x * (chasing ? CHASE : RUN), 0.17);
    return;
  }
  if (f.act !== 'stand') go(f, 'stand');
  f.vx = ease(f.vx, 0, 0.35);
  // Turns to whoever is there, but not at once.
  f.behind = present(foe) && (foe.x - f.x) * f.face < 0 ? f.behind + 1 : 0;
  if (f.behind >= TURN) Object.assign(f, { face: -f.face, behind: 0 });
}

// ---------- Where that takes them ----------

function travel(f: Fencer, p: Player, s: Play, say: Say): void {
  if (f.act === 'away' || f.act === 'enter') return;
  if (f.act === 'touched' && f.t >= SWOON) {
    // Through the trapdoor.
    f.vy -= GRAVITY * 1.3;
    f.y += f.vy;
    if (f.y <= CELLAR) land(f, p, s, say);
    return;
  }

  let x = f.x + f.vx;
  const under = f.on ? floorAt(f.x) : null;
  // On guard, walking or crawling, nobody steps into a gap. Running, rolling and being pushed are another matter.
  if (under !== null && floorAt(x) === null && (f.act === 'stand' || f.act === 'duck' || f.act === 'lunge' || f.act === 'shove')) x = f.x;
  // Something in the way: the side of a step, or of a gap.
  const ahead = floorAt(x, 1);
  if (ahead !== null && ahead > f.y + KERB) {
    x = f.x;
    f.vx = 0;
  }
  x = within(f, p, s, x);
  f.x = x;

  if (f.on) {
    const floor = floorAt(x, undefined, f.y + KERB);
    if (floor !== null && floor >= f.y - KERB) f.y = floor;
    else {
      f.on = false;
      f.vy = 0;
      if (f.act === 'stand' || f.act === 'run' || f.act === 'duck' || f.act === 'roll') go(f, 'air');
    }
    return;
  }
  const from = f.y;
  f.vy -= GRAVITY;
  f.y += f.vy;
  const floor = floorAt(x, undefined, from + 0.01);
  if (floor !== null && f.vy <= 0 && f.y <= floor) {
    say('land', p, x, floor, clamp(-f.vy / 6));
    Object.assign(f, { y: floor, vy: 0, on: true });
    if (f.act === 'kick') Object.assign(go(f, 'stagger', 12), { vx: f.face * 0.8 });
    else if (f.act === 'air') go(f, 'stand');
  } else if (f.y <= CELLAR) {
    if (f.act !== 'touched') gives(s, p);
    land(f, p, s, say);
  }
}

/** Down on the mattress. */
function land(f: Fencer, p: Player, s: Play, say: Say): void {
  const late = Math.max(0, s.time - LONG) / 60;
  Object.assign(go(f, 'away', AWAY + Math.min(80, Math.round(late))), { y: CELLAR, vx: 0, vy: 0, on: false, armed: true, bare: 0 });
  say('thud', p, f.x, CELLAR);
}

/** The curtains at the sides of the set. Only whoever has the right of way gets past, and only towards their exit. */
function within(f: Fencer, p: Player, s: Play, x: number): number {
  const [left, right] = [s.set * WIDE - HALF + 6, s.set * WIDE + HALF - 6];
  const goes = s.lead === p && present(f) ? wayOf(p) : 0;
  let to = x;
  if (goes !== 1 && x > right) to = Math.max(right, Math.min(x, f.x));
  if (goes !== -1 && x < left) to = Math.min(left, Math.max(x, f.x));
  if (to !== x) f.vx = 0;
  return to;
}

// ---------- Swordplay ----------

function gives(s: Play, loser: Player): void {
  if (present(s.fencers[other(loser)])) s.lead = other(loser);
}

function touched(s: Play, p: Player, say: Say, push: number): void {
  const f = s.fencers[p];
  if (f.armed) drop(s, p, push * 0.5);
  Object.assign(go(f, 'touched'), { vx: push, vy: f.on ? 0 : Math.max(f.vy, 1), armed: false });
  s.touches = s.touches.map((n, i) => n + Number(i === other(p))) as [number, number];
  s.hold = 6;
  say('touch', p, f.x, f.y + 20, 1);
}

/** Their sword goes flying, and comes down somewhere behind them. */
function drop(s: Play, p: Player, vx: number): void {
  const f = s.fencers[p];
  f.armed = false;
  f.bare = 0;
  (s.loose as Loose[]).push({ id: s.tick * 2 + p, how: 'spin', owner: p, x: f.x + f.face * 10, y: f.y + 24, vx, vy: 2.6, t: 0 });
}

/** Both blades, and whom they reach. */
function fence(s: Play, was: readonly [Fencer, Fencer], say: Say): void {
  const [a, b] = s.fencers;
  const blades = s.fencers.map(bladeOf) as [Blade | null, Blade | null];
  const hit: [boolean, boolean] = [false, false];
  const [first, second] = blades;
  const facing = a.face !== b.face && (b.x - a.x) * a.face > 0;
  const crossing = facing && first !== null && second !== null && (first.tip - second.tip) * a.face > 0 && Math.abs(first.y - second.y) < SAME;

  if (crossing) {
    const [x, y] = [(first.tip + second.tip) / 2, (first.y + second.y) / 2];
    const gap = Math.abs(a.x - b.x);
    const moved = PLAYERS.map((p) => {
      const before = bladeOf(was[p]);
      return before !== null && Math.abs(before.y - blades[p]!.y) > SAME;
    });
    const beater = PLAYERS.find((p) => moved[p] && !moved[other(p)]);
    if (first.out || second.out) {
      for (const p of PLAYERS) {
        const f = s.fencers[p];
        if (blades[p]!.out) Object.assign(go(f, 'stagger', PARRIED), { vx: -f.face * 2.7 });
        else f.vx = -f.face * 0.9;
      }
      say('clash', first.out ? 0 : 1, x, y, first.out && second.out ? 1 : 0.7);
    } else if (beater !== undefined && gap < BEAT) {
      const loser = s.fencers[other(beater)];
      drop(s, other(beater), -loser.face * 1.3);
      Object.assign(go(loser, 'stagger', 12), { vx: -loser.face * 1.4 });
      say('beat', beater, x, y, 0.8);
    } else {
      if (!s.crossed) say('clash', 0, x, y, 0.2);
      const push = Math.min(3, (APART - gap) / 2);
      if (push > 0) for (const f of s.fencers) if (floorAt(f.x - f.face * push) !== null) f.x = clamp(f.x - f.face * push, s.set * WIDE - HALF + 6, s.set * WIDE + HALF - 6);
    }
  }
  s.crossed = crossing;

  for (const p of PLAYERS) {
    const [f, foe, blade] = [s.fencers[p], s.fencers[other(p)], blades[p]];
    if (!present(f) || !present(foe)) continue;
    const ahead = (foe.x - f.x) * f.face;
    const within = (y: number) => y >= foe.y && y <= foe.y + tallness(foe);
    // Two can stand in the same place. A lunge still counts there.
    if (blade && !crossing && ahead > (blade.out ? -HALF_BODY : 0) && (blade.tip - foe.x) * f.face >= -HALF_BODY && within(blade.y)) hit[other(p)] = true;
    const boots = f.act === 'kick' && Math.abs(f.x + f.face * 8 - foe.x) < 9 && f.y + 2 <= foe.y + tallness(foe) && f.y + 8 >= foe.y;
    const hands = f.act === 'shove' && f.t >= SHOVE.from && f.t < SHOVE.until && ahead > 0 && ahead < SHOVE.reach && Math.abs(f.y - foe.y) < 14;
    if ((boots || hands) && s.tick - foe.fell > KNOCKED + STEADY) {
      if (foe.armed) drop(s, other(p), f.face * 1.2);
      Object.assign(go(foe, 'down', KNOCKED), { vx: f.face * 2.4, fell: s.tick });
      if (boots) Object.assign(go(f, 'air'), { vy: 2.4, vx: -f.face * 1.1 });
      say('knock', p, foe.x, foe.y + 14, 0.7);
    }
  }
  // Walking onto a blade that is held still is the walker's mistake.
  if (hit[0] && hit[1] && !first!.out && !second!.out) {
    const walks = PLAYERS.map((p) => s.fencers[p].vx * s.fencers[p].face > 0.4);
    for (const p of PLAYERS) if (walks[other(p)] && !walks[p]) hit[p] = false;
  }
  for (const p of PLAYERS) if (hit[p]) touched(s, p, say, s.fencers[other(p)].face * 1.8);
  if (hit[0] || hit[1]) for (const p of PLAYERS) if (hit[p]) gives(s, p);
}

function swords(s: Play & { loose: Loose[] }, say: Say): void {
  const fall = (l: Loose) => {
    l.vy -= GRAVITY * 0.9;
    const from = l.y;
    l.y += l.vy;
    const floor = floorAt(l.x, 1, from + 1);
    if (floor !== null && l.vy < 0 && l.y <= floor) {
      Object.assign(l, { how: 'lie', y: floor, vx: 0, vy: 0, t: 0 });
      say('clang', l.owner, l.x, floor, 0.3);
    }
  };
  for (const l of s.loose) {
    l.t++;
    l.x += l.vx;
    const ahead = floorAt(l.x, 1);
    if (l.how === 'spin') {
      if (ahead !== null && ahead > l.y + KERB) Object.assign(l, { x: l.x - l.vx, vx: -l.vx * 0.4 });
      fall(l);
    }
    if (l.how !== 'fly') continue;
    const foe = s.fencers[other(l.owner)];
    const blade = bladeOf(foe);
    const way = Math.sign(l.vx);
    const bounce = () => {
      Object.assign(l, { how: 'spin', vx: -way * 1.2, vy: 2.2 });
      say('clash', other(l.owner), l.x, l.y, 0.6);
    };
    if (ahead !== null && ahead > l.y) bounce();
    else if (blade && foe.face !== way && (l.x + way * 12 - blade.tip) * way > 0 && (foe.x - l.x) * way > -HALF_BODY && Math.abs(blade.y - l.y) < SAME) bounce();
    else if (present(foe) && Math.abs(l.x + way * 8 - foe.x) < HALF_BODY + 4 && l.y >= foe.y && l.y <= foe.y + tallness(foe)) {
      touched(s, other(l.owner), say, way * 1.8);
      gives(s, other(l.owner));
      Object.assign(l, { how: 'spin', vx: -way * 0.6, vy: 2 });
    }
  }

  for (const p of PLAYERS) {
    const f = s.fencers[p];
    if (f.armed || !present(f)) continue;
    const found = f.on && f.act !== 'down' && f.act !== 'stagger' && f.act !== 'toss' && s.loose.find((l) => l.how === 'lie' && Math.abs(l.x - f.x) < HANDY && Math.abs(l.y - f.y) < 6);
    if (found) {
      s.loose = s.loose.filter((l) => l !== found);
      f.armed = true;
      say('pick', p, f.x, f.y);
    } else if (f.bare === PROP) s.loose.push({ id: s.tick * 2 + p, how: 'spin', owner: p, x: f.x, y: LOFT, vx: 0, vy: 0, t: 0 });
  }
  // Nobody misses the ones that were left behind, or fell through.
  s.loose = s.loose.filter((l) => l.y > CELLAR && Math.abs(l.x - s.set * WIDE) < (l.how === 'lie' ? HALF : WIDE));
}

// ---------- Tug of war ----------

function rightOfWay(s: Play & { fencers: [Fencer, Fencer] }, say: Say): void {
  const last = lastSet(s);
  if (s.lead !== null) {
    const f = s.fencers[s.lead];
    const way = wayOf(s.lead);
    if (present(f) && Math.abs(s.set) === last && Math.sign(s.set) === way && (f.x - doorOf(s.lead, last)) * way >= 0 && f.on) {
      Object.assign(s, { phase: 'over', clock: 0, winner: s.lead });
      Object.assign(go(f, 'stand'), { armed: true });
      const foe = s.fencers[other(s.lead)];
      if (present(foe)) Object.assign(go(foe, 'touched'), { vy: 0 });
      return say('win', s.lead, f.x, f.y, 1);
    }
    if (present(f) && (f.x - s.set * WIDE) * way > HALF && Math.abs(s.set + way) <= last) {
      s.set += way;
      say('cross', s.lead, f.x, f.y);
    }
  }

  for (const p of PLAYERS) {
    const f = s.fencers[p];
    const outside = present(f) && setAt(f.x) !== s.set;
    f.lost = outside ? f.lost + 1 : 0;
    // Too far behind to catch up: they go round the back.
    if (f.lost > LOST) Object.assign(go(f, 'away', 0), { y: CELLAR, vx: 0, vy: 0, on: false, armed: true, bare: 0, lost: 0 });
  }

  const middle = s.set * WIDE;
  const spot = (way: number) => middle + way * (Math.abs(s.set) === last ? 92 : 112);
  const bothGone = s.fencers.every((f) => f.act === 'away');
  if (bothGone) {
    if (s.fencers.every((f) => f.t >= f.wait)) for (const p of PLAYERS) arrive(s, p, spot(-wayOf(p)), say);
    return;
  }
  for (const p of PLAYERS) {
    const [f, foe] = [s.fencers[p], s.fencers[other(p)]];
    if (f.act !== 'away' || f.t < f.wait || foe.act === 'touched' || foe.act === 'away') continue;
    // In front of whoever has the right of way, or else at the next set. If they won't go on, wherever there is room.
    const front = spot(-wayOf(p));
    const way = wayOf(other(p));
    if ((front - foe.x) * way >= CLEAR) arrive(s, p, front, say);
    else if (f.t > f.wait + 150) arrive(s, p, Math.abs(front - foe.x) > Math.abs(spot(-way) - foe.x) ? front : spot(-way), say);
  }
}

function arrive(s: Play, p: Player, x: number, say: Say): void {
  const f = s.fencers[p];
  Object.assign(go(f, 'enter'), { x, y: LOFT, vx: 0, vy: 0, on: false, armed: true, bare: 0, lost: 0, guard: MID, face: x > s.fencers[other(p)].x ? -1 : 1 });
  say('enter', p, x, LOFT);
}

// ---------- The end ----------

/** When the door opens, and when whoever won has seen what was behind it. */
export const BEAR = { at: 95, seen: 118, speed: 3.05 };
