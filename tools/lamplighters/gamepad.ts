/** A gamepad at the big screen: A throws the die, and the cross goes through whatever there is to pick. */
import { Steps, type PadGame } from '../../src/motion/gamepad.ts';
import type { Ask } from './view.ts';

export const townPad: PadGame = {
  help: [['A', 'throw, or pick'], ['Left and right', 'another way']],
  hand: (out) => {
    const steps = new Steps();
    const ask = (a: Ask) => out.tell(a);
    return {
      moment: (m) => {
        const way = steps.feed(m);
        if (way === 'left' || way === 'right') ask({ k: 'turn', by: way === 'left' ? -1 : 1 });
        if (m.pressed('a')) ask({ k: 'go' });
      },
    };
  },
};
