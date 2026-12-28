/** Whether the camera is good enough to play with, and what to do about it if not. Pure. */
import { between, SEEN, sizeOf, type Body } from './body.ts';

// ---------- Standing in the right place ----------

export type Fit = 'missing' | 'closer' | 'back' | 'left' | 'right' | 'ok';
/** How much of somebody a game wants to see. */
export type Needs = 'arms' | 'all';

/** The outline of somebody: between the shoulders, and the length of the upper body, in heights of the picture. */
export interface Outline {
  x: number;
  y: number;
  size: number;
}

/** Room for the arms on either side, and above the head. Two people may reach into each other's. */
const ROOM = { side: 1.25, up: 1.45, arms: 1.15, all: 3.1 };

/** Where people could stand, until they are seen. Then it is where they stand. */
export function outlines(count: number, width: number, needs: Needs): Outline[] {
  const own = width / count;
  const size = Math.min(own / 2 / ROOM.side, 1 / (ROOM.up + ROOM[needs])) * 0.88;
  // As far down as it goes with the rest of the body still in the picture.
  const y = Math.min(0.97 - size * ROOM[needs], 0.03 + size * ROOM.up + (1 - size * (ROOM.up + ROOM[needs])) / 2);
  return Array.from({ length: count }, (_, i) => ({ x: own * (i + 0.5), y, size }));
}

/** Further away than this, or closer, the tracker isn't sure enough. */
const SIZE = { least: 0.11, most: 0.62 };
/** So much of the upper body has to be in the picture, from the shoulders down. */
const CHEST = 0.6;

/** What is wrong with where somebody stands, as they see themselves. Rooms are small, so nearly anywhere is fine: the game follows them around. */
export function fitOf(b: Body | null, width: number, needs: Needs): Fit {
  if (!b || b.shoulders.some((s) => s.seen < SEEN)) return 'missing';
  const { x, y } = between(b.shoulders);
  const size = sizeOf(b);
  if (size > SIZE.most || y < 0 || (needs === 'all' ? b.ankles.every((p) => p.seen < SEEN || p.y > 1.02) : y + CHEST * size > 1)) return 'back';
  if (size < SIZE.least) return 'closer';
  return x < 0.25 * size ? 'right' : x > width - 0.25 * size ? 'left' : 'ok';
}

// ---------- The verdict ----------

export interface Readings {
  /** Pictures a second that came back with somebody in them. */
  rate: number;
  /** 0 to 1. */
  light: number;
  /** Null when the claps didn't say. */
  lag: number | null;
}

/** Pictures a second, from when each came. The middle one of the gaps counts, because the first pictures after turning a camera on take far longer. */
export function rateOf(times: readonly number[]): number {
  const gaps = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b);
  const gap = gaps[gaps.length >> 1];
  return gap ? 1000 / gap : 0;
}

/** `good` as it is, `fair` with bigger targets, `poor` better after doing something about it. */
export type Grade = 'good' | 'fair' | 'poor';
export interface Finding {
  what: 'light' | 'rate' | 'lag';
  grade: Grade;
  /** What it is like, and what helps. */
  text: string;
  tip?: string;
}
export interface Verdict {
  grade: Grade;
  findings: Finding[];
  /** How much bigger targets should be. */
  reach: number;
}

const REACH: Record<Grade, number> = { good: 1, fair: 1.35, poor: 1.6 };
const ORDER: readonly Grade[] = ['good', 'fair', 'poor'];
/** The least for each grade, or the most for the lag. */
const LIGHT = { good: 0.2, fair: 0.1 };
const RATE = { good: 22, fair: 12 };
const LAG = { good: 260, fair: 420 };

const atLeast = (v: number, { good, fair }: { good: number; fair: number }): Grade => (v >= good ? 'good' : v >= fair ? 'fair' : 'poor');

export const rateGrade = (rate: number): Grade => atLeast(rate, RATE);

export function judge({ rate, light, lag }: Readings): Verdict {
  const bright = atLeast(light, LIGHT);
  const quick = rateGrade(rate);
  // Without claps it is played with a guess, which is usually close.
  const late: Grade = lag === null ? 'fair' : lag <= LAG.good ? 'good' : lag <= LAG.fair ? 'fair' : 'poor';
  const findings: Finding[] = [
    { what: 'light', grade: bright, text: { good: 'The light is good', fair: 'It is a bit dark', poor: 'It is too dark' }[bright], ...(bright !== 'good' && { tip: 'Turn on a light in front of you, not behind you.' }) },
    { what: 'rate', grade: quick, text: `It sees you ${Math.round(rate)} times a second`, ...(quick !== 'good' && { tip: bright === 'good' ? 'Close other tabs and apps, and plug the computer in.' : 'More light makes the camera faster too.' }) },
    { what: 'lag', grade: late, text: lag === null ? 'The claps didn’t agree on the lag' : `It runs ${(lag / 1000).toFixed(2)} s behind you, and that is allowed for`, ...(lag === null ? { tip: 'Clap with your hands well apart in between.' } : late !== 'good' && { tip: 'Put the TV in game mode, or play on the computer’s own screen.' }) },
  ];
  const grade = ORDER[Math.max(...findings.map((f) => ORDER.indexOf(f.grade)))]!;
  return { grade, findings, reach: REACH[grade] };
}

export const VERDICTS: Record<Grade, string> = { good: 'Good to go', fair: 'Playable, with bigger targets', poor: 'Try this first' };

export const FITS: Record<Fit, string> = { missing: 'Step into the picture', closer: 'Come closer', back: 'Step back', left: 'A step to your left', right: 'A step to your right', ok: 'Stay there' };
