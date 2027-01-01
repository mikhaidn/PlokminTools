/** Wood on wood. */
import { noise, tone } from '../../src/motion/synth.ts';

const after = (ms: number, play: () => void) => void setTimeout(play, ms);

export function play(sound: 'move' | 'take' | 'check' | 'turn' | 'end'): void {
  switch (sound) {
    case 'move':
      noise(1500, 0.04, 0.8);
      return tone(230, 150, 0.07, 0.35);
    case 'take':
      noise(2200, 0.04, 0.9);
      after(60, () => noise(1200, 0.05, 0.9));
      return after(60, () => tone(190, 110, 0.1, 0.45));
    case 'check':
      tone(230, 150, 0.07, 0.35);
      return [0, 120].forEach((ms) => after(ms + 60, () => tone(660, 655, 0.14, 0.2, 'triangle')));
    case 'turn':
      return tone(784, 780, 0.2, 0.18, 'triangle');
    case 'end':
      return [392, 523, 659, 784].forEach((f, i) => after(i * 130, () => tone(f, f, 0.6, 0.16, 'triangle')));
  }
}
