/** A gamepad as a throwing star: the stick moves the mark, and A or the right trigger throws at it. */
import { eased, type PadGame } from '../../src/motion/gamepad.ts';

/** Half screens a second, and how much more that is upwards: the screen is wider than it is tall. */
const SPEED = 2;
const TALLER = 16 / 9;
const POWER = 0.6;
/** A mark that nobody moves fades, so it is mentioned this often. */
const REMIND_MS = 200;

const edge = (v: number) => Math.min(1, Math.max(-1, v));

export const starPad: PadGame = {
  gentle: true,
  help: [['Left stick', 'aim'], ['A or RT', 'throw']],
  hand: (out) => {
    let [x, y, told] = [0, 0, -Infinity];
    return {
      moment: (m) => {
        const step = (SPEED * m.ms) / 1000;
        const way = m.way.x || m.way.y ? m.way : m.right;
        const [dx, dy] = [eased(way.x) * step, eased(way.y) * step * TALLER];
        [x, y] = [edge(x + dx), edge(y + dy)];
        if (dx || dy || m.t - told > REMIND_MS) {
          told = m.t;
          out.aim(x, y);
        }
        if (m.pressed('a') || m.pressed('rt')) out.act('throw', { power: POWER, aim: x, curve: y });
      },
    };
  },
};
