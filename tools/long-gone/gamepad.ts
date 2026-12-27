/** A gamepad as a bat: a button, or a flick of the right stick. */
import { Flick, type PadGame } from '../../src/motion/gamepad.ts';

export const batPad: PadGame = {
  help: [['A', 'swing'], ['B', 'swing hard'], ['Left stick', 'up for a fly ball'], ['Right stick', 'flick to swing']],
  hand: (out) => {
    const flick = new Flick();
    return {
      moment: (m) => {
        const power = m.pressed('b') ? 0.9 : m.pressed('a') ? 0.55 : null;
        if (power !== null) out.swing({ power, lift: m.way.y, curve: 0 });
        const f = flick.feed(m.right, m.t);
        if (f) out.swing({ power: 0.3 + 0.7 * f.power, lift: f.y, curve: 0 });
      },
    };
  },
};
