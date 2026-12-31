/** Every way to hit somebody, as data: when, where, and how hard. */
import type { FighterKind, Kind } from './rules.ts';

export interface Hit {
  /** First and last tick it can land. */
  from: number;
  to: number;
  /** Where from the feet, forwards and up, and how big. */
  x: number;
  y: number;
  r: number;
  damage: number;
  /** Which way it sends people, in degrees: 0 is forwards, 90 is up, 270 is down. */
  angle: number;
  /** Knockback that is always there, and knockback that grows with damage. */
  base: number;
  growth: number;
  /** Hits of one group land once between them. */
  group?: number;
  /** Sends people away from the middle of the attacker, whichever way they face. */
  around?: boolean;
}

export interface Move {
  ticks: number;
  hits: readonly Hit[];
  /** From here on, anything else can start. */
  free?: number;
  /** For moves in the air: how long landing in the middle of one takes. */
  lag?: number;
  /** Hold the button and it winds up at this tick. */
  windUp?: number;
  /** A push forwards: from this tick to that one, at this speed. */
  push?: readonly [from: number, to: number, speed: number];
}

/**
 * The Glazier's shine is a pane kicked out ahead that comes back by itself. How far ahead it is
 * at tick `t` of the move, or null while there is none.
 */
export const PANE = { from: 3, to: 21, near: 9, far: 30, y: 7.5, r: 4.6 };
export const paneAt = (t: number): number | null => (t < PANE.from || t > PANE.to ? null : PANE.near + (PANE.far - PANE.near) * Math.sin((Math.PI * (t - PANE.from)) / (PANE.to - PANE.from)));
/** Almost straight up, whichever part of it lands, so that they stay within reach. */
const SHINE = { damage: 6, angle: 88, base: 62, growth: 34 };

const move = <const T extends Record<string, Move>>(moves: T): Record<keyof T, Move> => moves;

export const MOVES = move({
  // ---------- On the ground ----------
  jab: { ticks: 18, free: 15, hits: [{ from: 3, to: 4, x: 9, y: 10, r: 3.6, damage: 3, angle: 15, base: 24, growth: 40 }] },
  jab2: { ticks: 24, free: 20, hits: [{ from: 4, to: 6, x: 10, y: 9.5, r: 4.2, damage: 5, angle: 45, base: 34, growth: 60 }] },
  side: { ticks: 30, free: 26, hits: [{ from: 7, to: 10, x: 13, y: 9, r: 4.8, damage: 10, angle: 38, base: 14, growth: 92 }, { from: 7, to: 10, x: 7, y: 9, r: 3.6, damage: 8, angle: 38, base: 10, growth: 90 }] },
  up: { ticks: 27, free: 22, hits: [{ from: 5, to: 7, x: 9, y: 13, r: 5, damage: 8, angle: 92, base: 30, growth: 96 }, { from: 8, to: 11, x: 0, y: 21, r: 6, damage: 8, angle: 94, base: 30, growth: 96 }] },
  down: { ticks: 24, free: 19, hits: [{ from: 6, to: 8, x: 12, y: 2, r: 4.2, damage: 7, angle: 78, base: 30, growth: 66 }] },
  dashing: { ticks: 34, free: 30, push: [0, 14, 1.75], hits: [{ from: 6, to: 9, x: 8, y: 7, r: 5, damage: 10, angle: 64, base: 38, growth: 66 }, { from: 10, to: 15, x: 7, y: 7, r: 4, damage: 7, angle: 72, base: 30, growth: 60 }] },
  heavySide: { ticks: 48, free: 44, windUp: 9, push: [10, 13, 0.9], hits: [{ from: 15, to: 18, x: 14, y: 9, r: 5.6, damage: 18, angle: 40, base: 26, growth: 100 }, { from: 15, to: 18, x: 7, y: 9, r: 4, damage: 14, angle: 40, base: 22, growth: 94 }] },
  heavyUp: { ticks: 44, free: 38, windUp: 6, hits: [{ from: 10, to: 12, x: 9, y: 14, r: 5.5, damage: 15, angle: 86, base: 32, growth: 100 }, { from: 13, to: 17, x: 0, y: 22, r: 7, damage: 16, angle: 90, base: 34, growth: 102 }] },
  heavyDown: { ticks: 44, free: 40, windUp: 5, hits: [{ from: 9, to: 11, x: 12, y: 3, r: 5, damage: 14, angle: 28, base: 30, growth: 88 }, { from: 15, to: 17, x: -12, y: 3, r: 5, damage: 12, angle: 152, base: 30, growth: 84 }] },
  // ---------- In the air ----------
  airNeutral: { ticks: 40, free: 34, lag: 14, hits: [{ from: 4, to: 8, x: 1, y: 8, r: 8, damage: 11, angle: 40, base: 18, growth: 94, around: true }, { from: 9, to: 24, x: 1, y: 8, r: 6.5, damage: 7, angle: 42, base: 14, growth: 84, around: true }] },
  airForward: { ticks: 34, free: 30, lag: 16, hits: [{ from: 6, to: 9, x: 12, y: 10, r: 5.4, damage: 11, angle: 44, base: 22, growth: 84 }] },
  airBack: { ticks: 32, free: 28, lag: 16, hits: [{ from: 6, to: 8, x: -11, y: 8, r: 5, damage: 14, angle: 143, base: 20, growth: 98 }, { from: 9, to: 14, x: -10, y: 8, r: 4, damage: 9, angle: 143, base: 12, growth: 90 }] },
  airUp: { ticks: 32, free: 27, lag: 14, hits: [{ from: 5, to: 10, x: 2, y: 19, r: 6.4, damage: 11, angle: 84, base: 24, growth: 88 }] },
  airDown: { ticks: 42, free: 38, lag: 22, hits: [{ from: 11, to: 14, x: 3, y: -1, r: 5.2, damage: 13, angle: 280, base: 18, growth: 92 }, { from: 15, to: 19, x: 2, y: 0, r: 4.5, damage: 9, angle: 66, base: 14, growth: 80 }] },
  // ---------- Specials ----------
  /** Fires a rivet: see SHOT. */
  rivet: { ticks: 32, free: 29, lag: 8, hits: [] },
  haul: { ticks: 46, push: [14, 30, 2.9], lag: 20, hits: [{ from: 14, to: 20, x: 7, y: 8, r: 5.4, damage: 12, angle: 48, base: 42, growth: 76 }, { from: 21, to: 30, x: 6, y: 8, r: 4.5, damage: 8, angle: 60, base: 34, growth: 64 }] },
  /** Waits, then flies the way the stick points: see WINCH. */
  winch: { ticks: 40, lag: 18, hits: [{ from: 15, to: 34, x: 0, y: 10, r: 6, damage: 10, angle: 70, base: 40, growth: 62, around: true }] },
  weld: { ticks: 26, free: 24, lag: 6, hits: [{ from: 1, to: 2, x: 0, y: 8, r: 10, damage: 6, angle: 74, base: 56, growth: 36, around: true }] },
  /** Fires a short red beam: see SHOTS. */
  laser: { ticks: 30, free: 26, lag: 6, hits: [] },
  /** There before anybody has seen it leave. */
  slip: { ticks: 42, push: [13, 18, 11], lag: 20, hits: [{ from: 13, to: 19, x: -2, y: 8, r: 6.6, damage: 7, angle: 78, base: 48, growth: 58 }] },
  /** Hangs there burning, then flies the way the stick points: see TORCH. */
  torch: { ticks: 60, lag: 22, hits: [{ from: 10, to: 14, x: 0, y: 8, r: 8, damage: 3, angle: 82, base: 34, growth: 20, around: true }, { from: 27, to: 50, x: 0, y: 8, r: 6.6, damage: 13, angle: 66, base: 40, growth: 72, around: true, group: 1 }] },
  /** At once all around, and then as far as the pane goes. */
  shine: {
    ticks: 30, free: 26, lag: 6,
    hits: [{ ...SHINE, from: 1, to: 2, x: 0, y: 8, r: 8.6, around: true }, ...Array.from({ length: PANE.to - PANE.from + 1 }, (_, i): Hit => ({ ...SHINE, from: PANE.from + i, to: PANE.from + i, x: paneAt(PANE.from + i)!, y: PANE.y, r: PANE.r }))],
  },
  // ---------- Hands ----------
  grab: { ticks: 32, hits: [] },
  throwForward: { ticks: 26, free: 24, hits: [] },
  throwBack: { ticks: 30, free: 28, hits: [] },
  throwUp: { ticks: 28, free: 24, hits: [] },
  throwDown: { ticks: 30, free: 26, hits: [] },
});
export type MoveName = keyof typeof MOVES;

/** What the Glazier does another way than the Rigger. */
const GLAZIER: Partial<Record<MoveName, Move>> = {
  up: { ticks: 25, free: 20, hits: [{ from: 5, to: 7, x: 7, y: 12, r: 5.2, damage: 9, angle: 96, base: 28, growth: 100 }, { from: 8, to: 12, x: -3, y: 18, r: 5.4, damage: 8, angle: 98, base: 28, growth: 98 }] },
  down: { ticks: 27, free: 22, hits: [{ from: 6, to: 9, x: 13, y: 2, r: 4.6, damage: 10, angle: 80, base: 30, growth: 80 }] },
  heavySide: { ticks: 44, free: 40, windUp: 8, push: [9, 12, 1.2], hits: [{ from: 13, to: 16, x: 13, y: 8, r: 5.4, damage: 15, angle: 36, base: 26, growth: 96 }] },
  airBack: { ticks: 34, free: 28, lag: 14, hits: [{ from: 4, to: 7, x: -11, y: 8, r: 5.2, damage: 14, angle: 145, base: 16, growth: 96 }, { from: 8, to: 16, x: -10, y: 8, r: 4, damage: 9, angle: 145, base: 10, growth: 88 }] },
  /** Out early, for long, and straight down: the other half of a pillar. */
  airDown: { ticks: 40, free: 36, lag: 16, hits: [{ from: 5, to: 10, x: 2, y: 0, r: 5.8, damage: 11, angle: 278, base: 38, growth: 56 }, { from: 11, to: 22, x: 1, y: 0, r: 5, damage: 8, angle: 282, base: 32, growth: 54 }] },
};
export const moveOf = (kind: Kind, name: MoveName): Move => (kind === 'glazier' && GLAZIER[name]) || MOVES[name];

export const SPECIALS: Record<FighterKind, Record<'none' | 'side' | 'up' | 'down', MoveName>> = {
  rigger: { none: 'rivet', side: 'haul', up: 'winch', down: 'weld' },
  glazier: { none: 'laser', side: 'slip', up: 'torch', down: 'shine' },
};

/** The grab reaches out here. */
export const GRAB = { from: 7, to: 9, x: 9, y: 8, r: 4.6 };
/** Hit, while holding somebody: a knee, which lands at `at` and takes `ticks` in all. */
export const PUMMEL = { ticks: 14, at: 6, damage: 2 };
/** Letting go happens at `at`, and counts as this hit. */
export const THROWS: Partial<Record<MoveName, Pick<Hit, 'damage' | 'angle' | 'base' | 'growth'> & { at: number }>> = {
  throwForward: { at: 10, damage: 8, angle: 42, base: 62, growth: 62 },
  throwBack: { at: 14, damage: 9, angle: 138, base: 62, growth: 68 },
  throwUp: { at: 11, damage: 7, angle: 90, base: 68, growth: 56 },
  throwDown: { at: 14, damage: 6, angle: 76, base: 54, growth: 38 },
};
/** What flies off by itself, by the move that lets it go `at` that tick. */
export const SHOTS = {
  rivet: { at: 11, x: 10, y: 9, speed: 3.6, life: 46, r: 2, hit: { damage: 4, angle: 30, base: 14, growth: 14 } },
  laser: { at: 9, x: 11, y: 8.5, speed: 5.4, life: 34, r: 1.8, hit: { damage: 3, angle: 12, base: 20, growth: 6 } },
};
export type ShotKind = keyof typeof SHOTS;
export const SHOT_KINDS = Object.keys(SHOTS) as ShotKind[];
export const isShot = (name: MoveName): name is ShotKind => name in SHOTS;
/** A shot that meets the pane goes back this much faster, up to a point. */
export const MIRROR = { faster: 1.2, most: 8, around: 10 };
/** With the edge within `snap`, as far as the whole flight goes, the hook takes it and reels you in. */
const FLIGHT = { at: 14, until: 34, speed: 3.15 };
export const WINCH = { ...FLIGHT, snap: (FLIGHT.until - FLIGHT.at) * FLIGHT.speed, reel: 3.9 };
/** The torch holds on to nothing by itself, but burns for longer than the winch flies. */
export const TORCH = { at: 26, until: 50, speed: 3.35 };
/** Moves that fly the way they are aimed, and those that go straight ahead. After either, falling is all that is left. */
export const FLIGHTS: Partial<Record<MoveName, { at: number; until: number; speed: number }>> = { winch: WINCH, torch: TORCH };
export const CHARGES: ReadonlySet<MoveName> = new Set<MoveName>(['haul', 'slip']);
/** These can be jumped out of from here. */
export const JUMP_OUT: Partial<Record<MoveName, number>> = { weld: 4, shine: 3 };
/** A direction and a hit this close together are one heavy hit. */
export const TOGETHER = 4;
export const JAB_AGAIN = 7;
/** Holding a heavy hit for this long makes it this much stronger. */
export const WIND_UP = { ticks: 60, more: 0.4 };
