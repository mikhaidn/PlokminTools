/** A kitchen: an egg timer, pipes, pans, and what happens to eggs. */
import { noise, rolling, tone } from '../../src/motion/synth.ts';
import type { Happening } from './trial.ts';

const SAYS = {
  card: () => {
    noise(1800, 0.16, 0.14);
    tone(392, 392, 0.12, 0.1, 'triangle');
  },
  draw: () => [523, 784].forEach((f, i) => setTimeout(() => tone(f, f, 0.16, 0.16, 'triangle'), i * 90)),
  tick: () => noise(3400, 0.025, 0.26),
  hurry: () => {
    noise(3400, 0.03, 0.4);
    tone(1180, 1180, 0.05, 0.09, 'square');
  },
  lift: () => tone(620, 410, 0.07, 0.1),
  set: () => [0, 70, 150].forEach((ms) => setTimeout(() => tone(260 + ms, 520 + ms, 0.07, 0.15), ms)),
  /** The timer rings, and it is still in one piece. */
  ding: () => {
    for (const [f, v] of [[2093, 0.16], [2794, 0.09], [4186, 0.05]] as const) tone(f, f * 0.999, 1.3, v);
    [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, f, 0.3, 0.1, 'triangle'), 140 + i * 90));
  },
  lost: () => [311, 294, 277, 233].forEach((f, i) => setTimeout(() => tone(f, f * 0.96, i === 3 ? 0.55 : 0.17, 0.11, 'triangle'), 350 + i * 170)),
  end: () => [392, 523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f, i === 4 ? 0.7 : 0.16, 0.12, 'triangle'), i * 120)),
} as const;
export type Says = keyof typeof SAYS;
export const say = (what: Says): void => void SAYS[what]();

/** Everybody holds their breath: each number a little lower, and louder. */
export function sayCount(n: number): void {
  const f = 330 + 55 * n;
  tone(f, f * 0.98, 0.2, 0.26 - 0.03 * n, 'triangle');
  noise(2600, 0.03, 0.4);
}

let lastBump = 0;
export function sayCue(what: Happening): void {
  if (what.kind === 'done') return say(what.ok ? 'ding' : 'lost');
  if (what.kind === 'fried') {
    noise(2600, 0.06, 0.6);
    tone(210, 70, 0.14, 0.3, 'triangle');
    setTimeout(() => noise(6200, 1.1, 0.16), 90);
    return;
  }
  // Ten at once are one sound.
  const now = performance.now();
  if (now - lastBump < 45) return;
  lastBump = now;
  const loud = Math.min(1, what.force / 12);
  if (what.who === 'hail' || what.on === 'hail') return tone(1500 + what.force * 60, 900, 0.05, 0.08 * loud);
  // Pipes ring, and eggs knock.
  if (what.who === 'line' && what.on !== 'egg') {
    tone(330 + (what.at % 5) * 40, 300, 0.16, 0.13 * loud, 'triangle');
    noise(1200, 0.04, 0.3 * loud);
  } else tone(760, 430, 0.05, 0.22 * loud);
}

/** A fat pen on enamel, as loud as it is quick. */
export function squeak(): (pace: number) => void {
  const voice = rolling();
  let was = 0;
  return (pace) => {
    if (!pace && !was) return;
    was = pace;
    voice(700 + pace * 60, Math.min(0.09, pace * 0.006));
  };
}
