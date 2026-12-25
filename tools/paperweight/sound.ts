/** Ringside sounds: a bell, paper, a punch, a crowd. */
import { noise, rumble, tone } from '../../src/motion/synth.ts';

const later = (ms: number, sound: () => void) => void setTimeout(sound, ms);

function bell(times: number): void {
  for (let i = 0; i < times; i++) {
    later(i * 210, () => {
      tone(1318, 1310, 0.9, 0.2, 'triangle');
      tone(2794, 2780, 0.5, 0.07);
      noise(5200, 0.03, 0.4);
    });
  }
}

export type Sound = 'bell' | 'step' | 'land' | 'in' | 'punch' | 'crumple' | 'cheer' | 'belt' | 'hurry';

/** `force` goes up with every punch of a bout. */
export function play(sound: Sound, force = 0): void {
  switch (sound) {
    case 'bell':
      return bell(3);
    case 'step':
      return bell(1);
    case 'land':
      noise(180, 0.22, 2.4);
      return tone(120, 46, 0.2, 0.6);
    case 'in':
      return tone(520, 780, 0.09, 0.14, 'triangle');
    case 'punch':
      noise(420 + force * 60, 0.14, 2.6);
      noise(2600, 0.05, 0.8);
      return tone(190 + force * 14, 58, 0.16, 0.7);
    case 'crumple':
      for (let i = 0; i < 9; i++) later(i * 85 + (i % 3) * 20, () => noise(2200 + ((i * 977) % 2600), 0.07, 0.9));
      return;
    case 'cheer':
      rumble(1500, 1.8, 0.5, 7);
      return later(200, () => rumble(2600, 1.5, 0.3, 9));
    case 'belt':
      [392, 523, 659, 784, 1047].forEach((f, i) => later(i * 110, () => tone(f, f, i === 4 ? 0.8 : 0.24, 0.2, 'triangle')));
      return;
    case 'hurry':
      return tone(880, 870, 0.06, 0.12, 'square');
  }
}

/** Your turn, in the hand. Not every phone can buzz. */
export const buzz = () => void navigator.vibrate?.([40, 60, 40]);
