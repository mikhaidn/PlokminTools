/** What the Dojo remembers about you, on this device. Pure, so it can be tested. */
import { challenges, type Challenge } from './challenges.ts';

export interface Work {
  code?: string;
  /** Your code from before you last started over, so you can get it back. */
  before?: string;
  /** Hints you've opened. */
  hints?: number;
  runs?: number;
  /** When you first typed something, in ms. Cleared by starting over. */
  since?: number;
  /** When you first passed, as an ISO date. */
  passed?: string;
  /** How often you've passed, and your quickest time from the first keystroke, in ms. */
  passes?: number;
  best?: number;
}

export interface Progress {
  v: 1;
  work: Record<string, Work>;
}

/** Longer than this from first keystroke to passing means you took a break, so it's no time to keep. */
const ONE_SITTING = 3 * 3_600_000;

export const empty = (): Progress => ({ v: 1, work: {} });

export function parseProgress(raw: string | null): Progress {
  try {
    const p = JSON.parse(raw ?? '') as Progress;
    return p?.v === 1 && p.work && typeof p.work === 'object' ? p : empty();
  } catch {
    return empty();
  }
}

export const workOn = (p: Progress, id: string): Work => (p.work[id] ??= {});
export const hasPassed = (p: Progress, id: string): boolean => !!p.work[id]?.passed;
export const codeFor = (p: Progress, c: Challenge): string => p.work[c.id]?.code ?? c.start;

/** The first challenge you haven't passed yet, in order. */
export const nextUp = (p: Progress): Challenge | undefined => challenges.find((c) => !hasPassed(p, c.id));

export function edited(w: Work, code: string, now: number): void {
  w.code = code;
  w.since ??= now;
}

/** Marks a pass. Returns how long it took, if it was done in one sitting. */
export function pass(w: Work, now: number): number | undefined {
  const took = w.since !== undefined && now - w.since <= ONE_SITTING ? now - w.since : undefined;
  w.passed ??= new Date(now).toISOString();
  w.passes = (w.passes ?? 0) + 1;
  if (took !== undefined) w.best = Math.min(w.best ?? Infinity, took);
  return took;
}

/** Back to the starting code. Your own stays in `before`. */
export function startOver(w: Work, c: Challenge): void {
  if (w.code !== undefined && w.code !== c.start) w.before = w.code;
  delete w.code;
  delete w.since;
}

/** Swaps your earlier code back in. */
export function bringBack(w: Work): boolean {
  if (w.before === undefined) return false;
  [w.code, w.before] = [w.before, w.code];
  return true;
}

export function minutes(ms: number): string {
  const m = Math.round(ms / 60_000);
  return m < 1 ? 'under a minute' : m === 1 ? '1 minute' : `${m} minutes`;
}

/** Your answer as text for a reviewer, who should point at problems and leave the fixing to you. */
export function forReview(c: Challenge, code: string): string {
  return [
    `I'm practicing without help, so please review this and don't rewrite it. Point at what's wrong or risky, one thing at a time, and let me fix it.`,
    `**${c.title}** (${c.skill})\n\n${c.story.join('\n\n')}\n\n${c.rules.map((r) => `- ${r}`).join('\n')}`,
    '```js\n' + code.trimEnd() + '\n```',
  ].join('\n\n');
}
