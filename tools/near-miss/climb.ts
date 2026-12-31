/**
 * The climb as a pure `(state, inputs) -> state` at 60 Hz. How a fighter moves is Topping Out's own fight, with nobody
 * else in it: every tick it is told what is around them as one of its stages, and what a stage doesn't have (walls,
 * ceilings, things that kill) is seen to here afterwards.
 */
import { BODY, BUILDS, initialFight, liveHits, stepFight, WALL, type Fight, type Fighter, type Shot } from '../topping-out/fight.ts';
import { WINCH } from '../topping-out/moves.ts';
import { bit, clamp, FIGHTERS, type FighterKind, type FightEvent, type Pad } from '../topping-out/rules.ts';
import { siteFor, type Site } from '../topping-out/site.ts';
import { FLOORS } from './floors.ts';
import { dropAt, DROPS, floodAt, inZone, liftAt, nailsAt, planOf, popOut, SAW, sawAt, spikes, TILE, wireAt, wireEnd, WIDE, type Box, type Hold, type Plan, type Way } from './plan.ts';

/** What got them. */
export type Cause = 'fell' | 'rebar' | 'saw' | 'loo' | 'beam' | 'bucket' | 'nail' | 'wire' | 'flood';
export type Input = { k: 'pad'; pad: Pad; hand?: 0 | 1 | 2 } | { k: 'floor'; floor: number }
  /** Somebody else to climb with. Only between climbs. */
  | { k: 'who'; who: FighterKind }
  | { k: 'retry' } | { k: 'stop' };
export type NoiseKind = 'dead' | 'back' | 'hook' | 'shy' | 'trip' | 'loose' | 'crash' | 'pop' | 'glass' | 'smash' | 'gate' | 'top';
export interface Noise {
  id: string;
  tick: number;
  kind: NoiseKind;
  x: number;
  y: number;
}

export interface Climb {
  tick: number;
  /** `up` rides the hook to the next floor, and `top` is where there is none. */
  phase: 'idle' | 'play' | 'dead' | 'up' | 'top';
  /** Ticks into `dead` or `up`. */
  clock: number;
  floor: number;
  /** Who is climbing. */
  who: FighterKind;
  /** Ticks into this try. Every trap goes by it, so every try is the same. */
  t: number;
  /** Where the fighter is, in the units of the map. */
  fight: Fight;
  /** When each thing was set off, by its id: -1 is not yet. */
  trips: readonly number[];
  /** The same for each loose piece. */
  gone: readonly number[];
  /** Which glass has been touched, and so can be seen from now on. It stays that way between tries. */
  smudged: readonly number[];
  /** Which targets are broken, by id. */
  broken: readonly number[];
  /** When the gate opened, or -1. */
  opened: number;
  /** Which of its places the hook is at, and since when. */
  spot: number;
  spotAt: number;
  /** The edge that is held, or that the winch has hold of. */
  grip: number | null;
  /** Accidents: on this floor, and in all since the climb began. */
  tries: number;
  falls: number;
  /** Floors in a row without one. */
  streak: number;
  /** Ticks spent on this floor over all tries, and in all. */
  spent: number;
  total: number;
  how: Cause | null;
  /** Where they were lost on this floor, for the hats. */
  hats: readonly { x: number; y: number }[];
  noises: readonly Noise[];
  said: number;
}

export const DEAD = 32;
export const RIDE = 62;
/** Where they stand once there is nothing left to climb. */
export const SUMMIT = { x: 104, y: 48 };
/** Any press gets you up sooner, from here on. */
const HURRY = 9;
const HATS = 40;
const KEEP = 15;
/** Loose pieces hold this long. What only looks like concrete holds hardly at all. */
export const LOOSE = { plank: 16, fake: 3 };
const HALF = 2;
const TALL = 16;
const EPS = 1e-6;
const SHY_TICKS = 16;
const GRAB_HOOK = 8;
/** Whoever goes further than this in a tick is looked at on the way too. Only the slip is that fast. */
const STRIDE = 4;
/** This far below the top of something, a slip still ends up on it. */
const LIP = 1.6;

const plansFor = (who: FighterKind): readonly Plan[] => FLOORS.map(({ instead, ...floor }) => planOf({ ...floor, ...instead?.[who] }));
/** Some floors are built another way for one of them. */
export const PLANS = Object.fromEntries(FIGHTERS.map((who) => [who, plansFor(who)])) as Record<FighterKind, readonly Plan[]>;
export const planHere = (c: Pick<Climb, 'floor' | 'who'>): Plan => PLANS[c.who][c.floor]!;

/** Far too large to leave. What is past the edge is seen to here. */
const EDGE = { side: 1e6, top: 1e6, bottom: -1e6 };
const seen = (plan: Plan): Site => ({ ...siteFor(2, plan.floor.hour), edge: EDGE });
const FRESH: Fighter = initialFight().fighters[0]!;

const fightOn = (plan: Plan, kind: FighterKind, before?: Fighter): Fight => {
  const { start: { x, y }, tops } = plan;
  const under = tops.findIndex((t) => t.y === y && x > t.x0 && x < t.x1);
  const ready = { x, y, face: x > WIDE / 2 ? (-1 as const) : (1 as const), floor: under + 1, act: 'stand' as const, kind };
  return {
    ...initialFight(), phase: 'play', site: seen(plan),
    // Whoever has let go and pushed again while they waited is off at once. Whoever only held on walks.
    fighters: [{ ...FRESH, since: FRESH.since.slice(), ...ready, ...(before && { pad: before.pad, hands: before.hands, flickX: before.flickX && FRESH.flickX }) }],
  };
};
const freshTry = (floor: number, who: FighterKind, before?: Fighter, plan = PLANS[who][floor]!) => ({
  phase: 'play' as const, clock: 0, floor, who, t: 0, fight: fightOn(plan, who, before), trips: plan.things.map(() => -1), gone: plan.loose.map(() => -1),
  broken: [], opened: -1, spot: 0, spotAt: -99, grip: null, how: null,
});
const freshFloor = (floor: number, who: FighterKind, before?: Fighter) => ({ ...freshTry(floor, who, before), smudged: [], tries: 0, spent: 0, hats: [] });

export const initialClimb = (floor = 0, who: FighterKind = 'rigger'): Climb => ({ tick: 0, ...freshFloor(floor, who), phase: 'idle', falls: 0, streak: 0, total: 0, noises: [], said: 0 });
export const riggerOf = (c: Climb): Fighter => c.fight.fighters[0]!;

/** Where the hook is, on its way from one place to the next. */
export function hookAt(c: Pick<Climb, 'floor' | 'who' | 'spot' | 'spotAt'>, t: number): { x: number; y: number; moving: boolean } {
  const { spots } = planHere(c);
  const to = spots[c.spot]!;
  const from = spots[Math.max(0, c.spot - 1)]!;
  const k = clamp((t - c.spotAt) / SHY_TICKS);
  const s = k * k * (3 - 2 * k);
  return { x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s, moving: k < 1 };
}

// ---------- What is around them ----------

/** Something to stand on right now. */
interface Ledge {
  x0: number;
  x1: number;
  y: number;
  thin: boolean;
}
const OFF: Ledge = { x0: 0, x1: 0, y: -1e5, thin: true };

const isGone = (c: Climb, plan: Plan, i: number, t: number): boolean => c.gone[i]! >= 0 && t - c.gone[i]! >= (plan.loose[i]!.fake ? LOOSE.fake : LOOSE.plank);

function ledges(c: Climb, plan: Plan, t: number): Ledge[] {
  return plan.tops.map((top): Ledge => {
    if ((top.loose !== null && isGone(c, plan, top.loose, t)) || (top.gate && c.opened >= 0)) return OFF;
    if (top.lift === null) return top;
    const lift = plan.things[top.lift]!;
    const by = lift.k === 'lift' ? liftAt(lift, t) : { x: 0, y: 0 };
    return { x0: top.x0 + by.x, x1: top.x1 + by.x, y: top.y + by.y, thin: true };
  });
}

/** What only looks like concrete is as good as concrete, until somebody stands on it. */
const walls = (c: Climb, plan: Plan, t: number): readonly Box[] => [
  ...plan.solids, ...plan.glass, ...(c.opened >= 0 ? [] : plan.gates),
  ...plan.loose.flatMap((b, i) => (b.fake && !isGone(c, plan, i, t) ? [{ ...b, y0: b.y1 - b.deep }] : [])),
];
const bodyIn = (boxes: readonly Box[], x: number, y: number): Box | undefined => boxes.find((b) => x + HALF > b.x0 + EPS && x - HALF < b.x1 - EPS && y + TALL > b.y0 + EPS && y < b.y1 - EPS);
const pointIn = (boxes: readonly Box[], x: number, y: number): Box | undefined => boxes.find((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1);

/** Nothing solid between somebody and the edge they reach for. */
function clear(boxes: readonly Box[], from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 4);
  for (let i = 1; i <= steps; i++) if (bodyIn(boxes, from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)) return false;
  return true;
}
/** Feet while hanging, as Topping Out has it. */
const hangAt = (h: Hold) => ({ x: h.x + h.side * 3.2, y: h.y - 14.5 });

/** Which side of a wall they are close enough to for kicking off it. */
function wallBeside(boxes: readonly Box[], f: Fighter): 1 | -1 | 0 {
  if (!BUILDS[f.kind].walls) return 0;
  const by = (way: 1 | -1) => (way > 0 ? f.x < WALL.reach : f.x > WIDE - WALL.reach) || bodyIn(boxes, f.x - way * (WALL.reach - HALF), f.y) !== undefined;
  // In a shaft it is the wall behind them, away from where they want to go.
  const first = f.pad.x < 0 ? -1 : 1;
  return by(first) ? first : by(-first as 1 | -1) ? (-first as 1 | -1) : 0;
}

/** Topping Out's fighters know one slab with two edges. Here it is whichever edge is in reach. */
function reachable(c: Climb, plan: Plan, f: Fighter, boxes: readonly Box[]): number | null {
  if (f.act === 'hang' || f.act === 'climb' || f.hook) return c.grip;
  if (f.floor !== null) return null;
  const winching = f.act === 'move' && f.move === 'winch' && f.t + 1 >= WINCH.at && f.t < WINCH.until;
  let best: number | null = null;
  let least = winching ? WINCH.snap : 24;
  plan.holds.forEach((h, i) => {
    const to = hangAt(h);
    const far = Math.hypot(to.x - f.x, to.y - f.y);
    if (far >= least || (f.x - h.x) * h.side < HALF || !clear(boxes, f, to)) return;
    least = far;
    best = i;
  });
  return best;
}

// ---------- One tick ----------

export function stepClimb(prev: Climb, inputs: readonly Input[]): Climb {
  const c: Climb = { ...prev, tick: prev.tick + 1, noises: prev.noises.filter((n) => prev.tick + 1 - n.tick < KEEP) };
  const pads: Extract<Input, { k: 'pad' }>[] = [];
  for (const input of inputs) {
    if (input.k === 'pad') pads.push(input);
    else if (input.k === 'stop') c.phase = 'idle';
    else if (input.k === 'floor' && FLOORS[input.floor]) Object.assign(c, freshFloor(input.floor, c.who, riggerOf(c)), { falls: 0, streak: 0, total: 0 });
    else if (input.k === 'who' && c.phase === 'idle') Object.assign(c, freshFloor(c.floor, input.who, riggerOf(c)), { phase: 'idle' });
    else if (input.k === 'retry' && c.phase === 'play') lose(c, null);
  }
  const { legs } = planHere(c).floor;
  const mask = legs ? ~bit('special') : ~0;
  const told = pads.map(({ pad, hand }) => ({ k: 'pad' as const, player: 0, hand, pad: { ...pad, b: pad.b & mask } }));

  // The first tick of a floor is the same whether they chose it or rode up to it.
  if (c.phase === 'play' && prev.phase === 'play' && c.floor === prev.floor && c.t === prev.t) return play(c, told);
  // They still say what their thumbs are doing, for when it goes on.
  const before = riggerOf(c).pad.b;
  const still = stepFight({ ...c.fight, phase: 'idle' }, told);
  // Grab swaps fighters over there. Here they are who they are.
  c.fight = { ...still, phase: c.fight.phase, fighters: still.fighters.map((f) => ({ ...f, kind: c.who })) };
  if (c.phase === 'play') return c;
  c.clock++;
  const pressed = (riggerOf(c).pad.b & ~before) !== 0;
  if (c.phase === 'dead' && (c.clock >= DEAD || (pressed && c.clock >= HURRY))) {
    const spent = c.spent;
    Object.assign(c, freshTry(c.floor, c.who, riggerOf(c)), { spent });
    noise(c, 'back', riggerOf(c));
  } else if (c.phase === 'up') {
    const f = { ...riggerOf(c) };
    f.t++;
    f.y += 0.02 * c.clock + (c.clock > 14 ? (c.clock - 14) * 0.11 : 0);
    c.fight = { ...c.fight, fighters: [f] };
    if (c.clock >= RIDE) {
      if (FLOORS[c.floor + 1]) Object.assign(c, freshFloor(c.floor + 1, c.who, f));
      else {
        c.phase = 'top';
        c.clock = 0;
        c.fight = { ...c.fight, fighters: [{ ...f, act: 'stand', t: 0, floor: 1, ...SUMMIT, face: 1 }] };
        noise(c, 'top', { x: SUMMIT.x + 24, y: SUMMIT.y + 40 });
      }
    }
  }
  return c;
}

function noise(c: Climb, kind: NoiseKind, at: { x: number; y: number }): void {
  c.said++;
  c.noises = [...c.noises, { id: `${kind}-${c.said}`, tick: c.tick, kind, x: at.x, y: at.y }];
}

/** `how` is null for whoever gave up. That is an accident too. */
function lose(c: Climb, how: Cause | null): void {
  const f = riggerOf(c);
  noise(c, 'dead', { x: f.x, y: Math.max(f.y, -4) + 8 });
  c.hats = [...c.hats, { x: f.x, y: f.y }].slice(-HATS);
  c.fight = { ...c.fight, shots: [], fighters: [{ ...f, act: 'out', t: 0, move: null, vx: 0, vy: 0, kx: 0, ky: 0, floor: null, hook: 0 }] };
  Object.assign(c, { phase: 'dead', clock: 0, how, streak: 0, tries: c.tries + 1, falls: c.falls + 1 });
}

function play(prev: Climb, told: readonly ({ k: 'pad'; player: number; hand: 0 | 1 | 2 | undefined; pad: Pad })[]): Climb {
  const plan = planHere(prev);
  const c: Climb = { ...prev, t: prev.t + 1, spent: prev.spent + 1, total: prev.total + 1 };
  const { t } = c;
  const f: Fighter = { ...riggerOf(prev) };
  const boxes = walls(c, plan, t);
  const [was, now] = [ledges(c, plan, t - 1), ledges(c, plan, t)];

  // ---------- Whatever they stand on takes them along, or goes ----------
  if (f.floor !== null) {
    const i = f.floor - 1;
    if (now[i] === OFF) {
      f.floor = null;
      f.vy = 0;
      if (f.act !== 'move') Object.assign(f, { act: 'air', t: 0, move: null });
    } else {
      f.x += now[i]!.x0 - was[i]!.x0;
      f.y = now[i]!.y;
    }
  } else {
    // A lift can come up under somebody who is hardly falling.
    now.forEach((l, i) => l !== OFF && l.y > was[i]!.y && f.y >= was[i]!.y - 0.001 && f.y < l.y && f.x >= l.x0 && f.x <= l.x1 && (f.y = l.y));
  }

  // ---------- One tick of Topping Out, with this floor as its stage ----------
  const grip = reachable(prev, plan, f, boxes);
  const hold = grip === null ? null : plan.holds[grip]!;
  const own = hold && plan.tops[hold.top]!;
  const [ox, oy, half] = own ? [(own.x0 + own.x1) / 2, own.y, (own.x1 - own.x0) / 2] : [0, -1000, 1];
  let here = f.floor === null ? null : f.floor - 1;
  const reach = here === null ? null : stretch(now, here, f.x);
  if (reach) {
    here = reach.i;
    f.floor = here + 1;
  }
  const site: Site = {
    ...prev.fight.site,
    wall: f.floor === null ? wallBeside(boxes, f) : 0,
    floors: [{ x: 0, half, y: 0, thin: false }, ...now.map((l, i) => {
      const { x0, x1 } = i === here ? reach! : l;
      return { x: (x0 + x1) / 2 - ox, half: (x1 - x0) / 2, y: l.y - oy, thin: l.thin };
    })],
  };
  const moved = (s: Shot, by: 1 | -1): Shot => ({ ...s, x: s.x - ox * by, y: s.y - oy * by });
  const next = stepFight({ ...prev.fight, phase: 'play', run: null, site, shots: prev.fight.shots.map((s) => moved(s, 1)), fighters: [{ ...f, x: f.x - ox, y: f.y - oy }] }, told);
  const g: Fighter = { ...next.fighters[0]!, kind: c.who };
  g.x += ox;
  g.y += oy;
  if (g.floor === 0) g.floor = hold ? hold.top + 1 : null;
  c.grip = g.hook || g.act === 'hang' || g.act === 'climb' ? grip : null;
  const events: FightEvent[] = next.events.map((e) => (e.tick === next.tick ? { ...e, x: e.x + ox, y: e.y + oy } : e));

  // ---------- Walls and ceilings ----------
  if (g.act !== 'hang' && g.act !== 'climb') {
    const from = { x: f.x, y: f.y };
    // Too fast to look only at where they end up.
    const strides = Math.ceil(Math.abs(g.x - from.x) / STRIDE);
    for (let i = 1; i < strides || (strides > 1 && i === strides); i++) {
      const x = from.x + ((g.x - from.x) * i) / strides;
      const hit = bodyIn(boxes, x, g.y);
      if (!hit) continue;
      if (hit.y1 - g.y < LIP && !bodyIn(boxes, x, hit.y1)) g.y = hit.y1;
      else {
        g.x = x;
        break;
      }
    }
    const level = g.floor !== null ? g.y : from.y;
    const wall = bodyIn(boxes, g.x, level);
    if (wall) {
      g.x = (g.x === from.x ? g.x < (wall.x0 + wall.x1) / 2 : g.x > from.x) ? wall.x0 - HALF : wall.x1 + HALF;
      g.vx = g.kx = 0;
      touch(c, plan, wall);
    }
    const flat = bodyIn(boxes, g.x, g.y);
    if (flat && g.y > from.y) {
      g.y = flat.y0 - TALL;
      g.vy = Math.min(0, g.vy);
      g.ky = 0;
      touch(c, plan, flat);
    } else if (flat) {
      // Past a corner on the way down.
      g.x = g.x < (flat.x0 + flat.x1) / 2 ? flat.x0 - HALF : flat.x1 + HALF;
      g.vx = 0;
    }
    if (g.x < HALF || g.x > WIDE - HALF) {
      g.x = clamp(g.x, HALF, WIDE - HALF);
      g.vx = g.kx = 0;
    }
    // The winch has hold of an edge it can't get to after all.
    if (g.hook && Math.hypot(g.x - f.x, g.y - f.y) < 1) Object.assign(g, { hook: 0, t: WINCH.until });
  }
  if (g.floor !== null) {
    const top = plan.tops[g.floor - 1]!;
    const under = now.findIndex((l, i) => l.y === now[g.floor! - 1]!.y && g.x >= l.x0 && g.x <= l.x1 && plan.tops[i]!.loose !== null);
    const piece = under >= 0 ? plan.tops[under]!.loose! : top.loose;
    if (piece !== null && c.gone[piece]! < 0) {
      c.gone = c.gone.map((v, i) => (i === piece ? t : v));
      noise(c, 'loose', { x: (plan.loose[piece]!.x0 + plan.loose[piece]!.x1) / 2, y: plan.loose[piece]!.y1 });
    }
    plan.glass.forEach((b) => Math.abs(b.y1 - g.y) < 0.01 && g.x > b.x0 - HALF && g.x < b.x1 + HALF && touch(c, plan, b));
  }

  c.fight = { ...next, site: prev.fight.site, events, fighters: [g], shots: next.shots.map((s) => moved(s, -1)).filter((s) => !pointIn(boxes, s.x, s.y) && s.x > 0 && s.x < WIDE) };
  targets(c, plan, g);
  spring(c, plan, g);

  // Nor does anybody get past a saw by being quick.
  const strides = Math.max(1, Math.ceil(Math.abs(g.x - f.x) / STRIDE));
  let how: Cause | null = null;
  for (let i = 1; i <= strides && !how; i++) how = danger(c, plan, i < strides ? { ...g, x: f.x + ((g.x - f.x) * i) / strides } : g);
  if (how) {
    lose(c, how);
    return c;
  }
  const hook = hookAt(c, t);
  const far = Math.hypot(g.x - hook.x, g.y + 8 - hook.y);
  if (c.spot < plan.spots.length - 1 && !hook.moving && far < plan.floor.shy!.near * TILE) {
    Object.assign(c, { spot: c.spot + 1, spotAt: t });
    noise(c, 'shy', hook);
  } else if (!hook.moving && far < GRAB_HOOK) {
    noise(c, 'hook', hook);
    Object.assign(c, { phase: 'up', clock: 0, streak: c.streak + 1 });
    c.fight = { ...c.fight, shots: [], fighters: [{ ...g, act: 'ride', t: 0, move: null, x: hook.x, y: hook.y - 12, vx: 0, vy: 0, kx: 0, ky: 0, floor: null, freeze: 0, safe: 0, fast: false }] };
  }
  return c;
}

/** Everything next to each other at the same height is one thing to walk on. */
function stretch(now: readonly Ledge[], from: number, x: number): Ledge & { i: number } {
  const { y } = now[from]!;
  let { x0, x1 } = now[from]!;
  let i = from;
  const level = now.flatMap((l, j) => (l !== OFF && Math.abs(l.y - y) < 0.01 ? [{ l, j }] : []));
  for (let grew = true; grew; ) {
    grew = false;
    for (const { l } of level)
      if (l.x0 <= x1 + 0.01 && l.x1 >= x0 - 0.01 && (l.x0 < x0 || l.x1 > x1)) {
        [x0, x1] = [Math.min(x0, l.x0), Math.max(x1, l.x1)];
        grew = true;
      }
  }
  for (const { l, j } of level) if (x >= l.x0 && x <= l.x1 && l.x0 >= x0 && l.x1 <= x1 && !(x >= now[i]!.x0 && x <= now[i]!.x1)) i = j;
  return { x0, x1, y, thin: now[i]!.thin, i };
}

/** Glass shows once there is a hand on it. */
function touch(c: Climb, plan: Plan, box: Box): void {
  const i = plan.glass.indexOf(box);
  if (i < 0 || c.smudged.includes(i)) return;
  c.smudged = [...c.smudged, i];
  noise(c, 'glass', { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 });
}

export const TARGET = 5;
function targets(c: Climb, plan: Plan, g: Fighter): void {
  const left = plan.things.filter((s) => s.k === 'target' && !c.broken.includes(s.id));
  if (!left.length) return;
  const blows = liveHits(g).map((h) => ({ x: h.x, y: h.y, r: h.hit.r }));
  const shots = c.fight.shots.map((s) => ({ x: s.x - s.vx / 2, y: s.y, r: 3.8 }));
  for (const s of left) {
    if (![...blows, ...shots].some((b) => Math.hypot(b.x - s.x, b.y - s.y) <= b.r + TARGET)) continue;
    c.broken = [...c.broken, s.id];
    noise(c, 'smash', s);
    if (c.broken.length < plan.things.filter((q) => q.k === 'target').length) continue;
    c.opened = c.t;
    for (const b of plan.gates) noise(c, 'gate', { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
  }
}

/** Sets off whatever they have walked into the zone of. */
function spring(c: Climb, plan: Plan, g: Fighter): void {
  for (const s of plan.things) {
    if (s.k !== 'drop' && s.k !== 'pop') continue;
    const since = c.trips[s.id]!;
    if (since < 0) {
      if (!inZone(s.zone, plan.rows, g.x, g.y)) continue;
      c.trips = c.trips.map((v, i) => (i === s.id ? c.t : v));
      noise(c, 'trip', s);
    } else if (s.k === 'pop' && c.t - since === (s.delay ?? 8)) noise(c, 'pop', s);
    else if (s.k === 'drop' && dropAt(s, plan.reach[s.id]!, c.t - since) === null && dropAt(s, plan.reach[s.id]!, c.t - since - 1) !== null) noise(c, 'crash', { x: s.x, y: s.y - plan.reach[s.id]! });
  }
}

/** What can be hit of them is smaller than they are: an upright line, this thick. */
const BONE = 2.1;
/** The solver walks around with more room than anybody needs, so that the way it finds isn't a matter of a hair. */
export const care = { more: 0 };
export const popBox = (s: { x: number; y: number }, way: Way, out: number): Box => spikes({ x0: s.x - TILE / 2, x1: s.x + TILE / 2, y0: s.y - TILE / 2, y1: s.y + TILE / 2 }, way, out);

function danger(c: Climb, plan: Plan, g: Fighter): Cause | null {
  const { t } = c;
  const bone = BONE + care.more;
  if (g.y < -22) return 'fell';
  if (plan.floor.flood && g.y + 4 < floodAt(plan.floor, t)) return 'flood';
  // Whoever is flashing can't be hit. The same goes for Topping Out.
  if (g.safe > 0) return null;
  const low = g.y + BODY[g.kind].low + 0.4;
  const top = g.act === 'crouch' ? g.y + 6 : g.y + BODY[g.kind].top - 0.4;
  const inBox = (b: Box) => g.x + bone > b.x0 && g.x - bone < b.x1 && top + bone > b.y0 && low - bone < b.y1;
  const inBall = (x: number, y: number, r: number) => Math.hypot(x - g.x, y - clamp(y, low, top)) < r + bone;

  for (const b of plan.rebar) if (inBox(spikes(b, b.way))) return 'rebar';
  for (const s of plan.things) {
    const since = c.trips[s.id]! < 0 ? null : t - c.trips[s.id]!;
    if (s.k === 'saw') {
      const at = sawAt(s, t);
      if (inBall(at.x, at.y, (s.r ?? SAW) * 0.86)) return 'saw';
    } else if (s.k === 'nailer') {
      for (const n of nailsAt(s, plan.reach[s.id]!, t)) if (inBall(n.x, n.y, 1)) return 'nail';
    } else if (s.k === 'pop') {
      const out = popOut(s, since);
      if (out > 0.3 && inBox(popBox(s, s.way ?? 'up', out))) return 'rebar';
    } else if (s.k === 'drop') {
      const at = dropAt(s, plan.reach[s.id]!, since);
      const { w, h } = DROPS[s.what];
      if (at?.falling && inBox({ x0: at.x - w / 2 + 1, x1: at.x + w / 2 - 1, y0: at.y - h / 2, y1: at.y + h / 2 - 2 })) return s.what;
    } else if (s.k === 'wire' && wireAt(s, t) === 1) {
      const end = wireEnd(s);
      const steps = Math.ceil(Math.hypot(end.x - s.x, end.y - s.y) / 2);
      for (let i = 0; i <= steps; i++) if (inBall(s.x + ((end.x - s.x) * i) / steps, s.y + ((end.y - s.y) * i) / steps, 0.7)) return 'wire';
    }
  }
  return null;
}
