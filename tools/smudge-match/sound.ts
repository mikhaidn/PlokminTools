/** Everything sounds like a desk: paper, pencils, thumbs, and a brass band that only ever plays one note. */
import { noise, rolling, tone } from '../../src/motion/synth.ts';
import type { Cue } from './reel.ts';

const thud = (deep: number, volume: number) => {
  tone(deep * 2.4, deep, 0.22, volume, 'triangle');
  noise(deep * 9, 0.12, volume * 0.9);
};
const SAYS = {
  paper: () => noise(2600, 0.22, 0.16),
  tear: () => {
    noise(1900, 0.34, 0.26);
    setTimeout(() => noise(3100, 0.2, 0.2), 120);
  },
  ready: () => tone(330, 330, 0.12, 0.12, 'square'),
  draw: () => {
    tone(660, 660, 0.3, 0.16, 'square');
    noise(3200, 0.1, 0.2);
  },
  tick: () => noise(2100, 0.035, 0.3),
  down: () => {
    tone(440, 220, 0.18, 0.14, 'square');
    noise(900, 0.1, 0.3);
  },
  leap: () => tone(280, 760, 0.16, 0.07),
  out: () => tone(900, 130, 0.5, 0.11),
  win: () => [392, 494, 587, 784].forEach((f, i) => setTimeout(() => tone(f, f, i === 3 ? 0.5 : 0.14, 0.13, 'square'), i * 110)),
  lose: () => [330, 311, 294, 220].forEach((f, i) => setTimeout(() => tone(f, f * 0.98, i === 3 ? 0.5 : 0.16, 0.1, 'triangle'), i * 150)),
  press: () => {
    thud(70, 0.3);
    setTimeout(() => noise(1500, 0.3, 0.16), 90);
  },
} as const;
export type Says = keyof typeof SAYS;
export const say = (what: Says): void => SAYS[what]();

export function sayCue({ what, big, fatal, seed }: Cue): void {
  const off = 0.9 + ((seed % 7) + 7) % 7 * 0.035;
  if (big === 'quiet') return tone(620 * off, 400, 0.07, 0.12);
  const loud = big ? 1 : 0.55;
  switch (what.kind) {
    case 'hit':
      thud(82 * off, 0.36 * loud);
      break;
    case 'slam':
      if (!what.on.length) return thud(120, 0.1);
      thud(58 * off, 0.5 * loud);
      break;
    case 'block':
      tone(190 * off, 520 * off, 0.26, 0.17 * loud, 'triangle');
      noise(700, 0.06, 0.5 * loud);
      break;
    case 'clash':
      tone(880 * off, 860 * off, 0.34, 0.1 * loud, 'square');
      tone(1330 * off, 1300 * off, 0.26, 0.07 * loud, 'square');
      noise(4200, 0.08, 0.3 * loud);
      break;
    case 'close':
      return noise(5200, 0.16, 0.09);
    case 'out':
      return say(what.walked ? 'lose' : 'out');
  }
  // A page's worth of brass for what matters.
  if (big && fatal) for (const f of [147, 220, 294]) tone(f * off, f * off * 0.97, 0.42, 0.075, 'sawtooth');
}

/** A pencil, as loud as it is quick. Call it with units a second, and with 0 when it is lifted. */
export function pencil(): (pace: number) => void {
  const scratch = rolling();
  let was = 0;
  return (pace) => {
    if (!pace && !was) return;
    was = pace;
    scratch(1400 + pace * 110, Math.min(0.1, pace * 0.005));
  };
}
