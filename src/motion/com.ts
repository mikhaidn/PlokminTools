/**
 * Computer players. The lobby has them in the room like anybody else, and to a game each of them is
 * one more phone: what it does arrives as the same messages. What it does is up to the game, which
 * looks at its own state and answers as somebody would who sees the screen and is only human.
 */
import type { PadOut } from './gamepad.ts';
import type { Seat } from './seats.ts';

export const SKILLS = ['easy', 'normal', 'hard'] as const;
export type Skill = (typeof SKILLS)[number];

/** Who it says it is: its place in the lobby, and how well it plays. */
export const comId = (n: number, skill: Skill): string => `computer-${n}-${skill}`;
/** How well this one plays, or null for somebody real. */
export function comSkill(id: string): Skill | null {
  const found = /^computer-\d+-(\w+)$/.exec(id)?.[1];
  return SKILLS.find((s) => s === found) ?? null;
}
export const isComId = (id: string): boolean => comSkill(id) !== null;

/** Looks at the game with every frame while it is on. `t` is the page's clock. */
export type ComHand = (t: number) => void;
export type ComGame = (out: PadOut, seat: () => Seat | null, skill: Skill) => ComHand;

/** 0 to 1, like Math.random. */
export type Roll = () => number;
export const between = (roll: Roll, lo: number, hi: number): number => lo + (hi - lo) * roll();
/** Mostly small, sometimes not: what somebody misses by. `spread` is the standard deviation, and nothing is off by more than three. */
export function slip(roll: Roll, spread: number): number {
  // As good as a bell curve, and it stays finite with any roll.
  return Math.max(-3, Math.min(3, (roll() + roll() + roll() + roll() - 2) * Math.sqrt(3))) * spread;
}
export const pickOne = <T>(roll: Roll, from: readonly T[]): T | undefined => from[Math.min(from.length - 1, Math.floor(roll() * from.length))];

/** Does something once it has had this long to think about it. */
export class Pause {
  private until: number | null = null;
  private about: unknown = null;

  /** True once `ms` have gone by since it was first asked about this `subject`. It is only true once. */
  over(subject: unknown, t: number, ms: () => number): boolean {
    if (subject !== this.about) {
      this.about = subject;
      this.until = t + ms();
    }
    if (this.until === null || t < this.until) return false;
    this.until = null;
    return true;
  }
}
