/** A gamepad as a disc: turn with the stick, hold A while the mark runs out along the line, and let go. */
import { eased, Windup, type PadGame } from '../../src/motion/gamepad.ts';

/** There and back. */
export const PULL_MS = 2200;
/** From one side to the other takes twice this many seconds with the stick all the way. */
const ACROSS_S = 1.1;

export const discPad: PadGame = {
  gentle: true,
  help: [['Left stick', 'aim'], ['Hold A', 'power, let go to throw'], ['Right stick', 'tilt as you let go'], ['LB, RB', 'another disc'], ['B', 'cancel']],
  hand: (out) => {
    const windup = new Windup(PULL_MS);
    let aim = 0;
    return {
      moment: (m) => {
        if (windup.on && (m.fresh || m.pressed('b'))) {
          windup.stop();
          return out.aim(aim, -1);
        }
        if (windup.on) {
          if (m.down.has('a')) return out.aim(aim, windup.power(m.t));
          out.act('fling', { power: windup.power(m.t), aim, curve: m.right.x });
          windup.stop();
          aim = 0;
          return out.aim(aim, -1);
        }
        const by = (eased(m.way.x) * m.ms) / 1000 / ACROSS_S;
        if (by) {
          aim = Math.min(1, Math.max(-1, aim + by));
          out.aim(aim, -1);
        }
        if (m.pressed('lb')) out.act('disc', { aim: -1 });
        if (m.pressed('rb')) out.act('disc', { aim: 1 });
        if (m.pressed('a')) windup.start(m.t);
      },
    };
  },
};
