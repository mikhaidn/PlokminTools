/** What practice says about a throw, about several of them, and about what the camera sees right now. Pure. */
import { opened } from '../../src/camera/fingers.ts';
import { LEAST_USUAL, MOST_USUAL } from '../../src/camera/grab.ts';

/** An upper body, in centimetres, near enough. */
const BODY_CM = 50;
/** A lean this small, in upper bodies, is standing still. */
export const STEADY = 0.08;
/** Leaning this far, in upper bodies, aims all the way to the side. */
export const LEAN = 0.75;
/** Throws it takes to say what is normal, and how many are looked at. */
const [FEWEST, LATEST] = [3, 5];

/** How far to the side a lean aims, -1 to 1. */
export const aimOf = (lean: number): number => Math.sign(lean) * Math.min(1, Math.max(0, Math.abs(lean) - STEADY) / (LEAN - STEADY));

export interface Thrown {
  /** Where the body was, in upper bodies to the right of where it stood. */
  lean: number;
  /** 0 to 1, and how fast the hand was, in upper bodies a second. */
  power: number;
  peak: number;
  /** Metres, and how many of them to the right of the basket's line. */
  far: number;
  off: number;
}

const middle = (list: readonly number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;

/** The peak of a normal throw, once there have been a few. */
export function usualOf(peaks: readonly number[]): number | null {
  return peaks.length < FEWEST ? null : Math.min(MOST_USUAL, Math.max(LEAST_USUAL, middle(peaks.slice(-LATEST))));
}

const sideOf = (v: number) => (v < 0 ? 'left' : 'right');
const cm = (lean: number) => Math.round((Math.abs(lean) * BODY_CM) / 5) * 5;

/** "4 m left of the line". */
export const offText = (off: number): string => (Math.abs(off) < 1 ? 'Straight' : `${Math.round(Math.abs(off))} m ${sideOf(off)} of the line`);

/** What the last few throws have in common, and why. */
export function adviceFor(throws: readonly Thrown[]): string {
  const last = throws.slice(-LATEST);
  if (last.length < FEWEST) return `${last.length ? '' : 'Throw as you normally would. '}After ${FEWEST - last.length} more it knows how hard you usually throw.`;
  const aims = last.map((t) => aimOf(t.lean));
  const same = aims.filter((a) => a && Math.sign(a) === Math.sign(middle(aims))).length;
  if (same >= last.length - 1) {
    const lean = middle(last.map((t) => t.lean));
    return `They go ${sideOf(lean)} because your body was about ${cm(lean)} cm ${sideOf(lean)} of where you stood before you reached. If it wasn’t, the camera is wrong about you: more light, or a step back, helps most.`;
  }
  if (aims.every((a) => Math.abs(a) < 0.12)) return 'You throw straight. Lean to a side before you draw your arm back, and the line goes with you.';
  return 'They go to both sides. Stand still while you draw your arm back: the aim locks at that moment.';
}

export type Step = 'grab' | 'aim' | 'throw';
export interface Live {
  holds: boolean;
  /** A hand is at a disc. */
  near: boolean;
  /** Of the hand that matters, or null when no fingers were found. */
  stretch: number | null;
  lean: number;
  locked: boolean;
}
export const stepOf = ({ holds, locked }: Live): Step => (!holds ? 'grab' : locked ? 'throw' : 'aim');

export function fingersText(stretch: number | null): string {
  if (stretch === null) return 'Fingers not found';
  const open = opened(stretch);
  return open === null ? 'Hand half closed' : open ? 'Hand open' : 'Hand closed';
}
export function aimText({ holds, lean, locked }: Live): string {
  if (!holds) return 'Where you stand now is straight ahead';
  const aim = aimOf(lean);
  const way = aim ? `${cm(lean)} cm to the ${sideOf(lean)}` : 'Straight';
  return locked ? `${way}, locked` : way;
}
export const grabText = ({ holds, near, stretch }: Live): string => (holds ? 'You have it' : near ? `At a disc. ${fingersText(stretch)}` : 'Put a hand on one of the circles');
