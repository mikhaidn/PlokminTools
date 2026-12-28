/** A gamepad as a ball: aim with the stick, hold A while the meter climbs and falls, and let go. */
import { eased, Windup, type PadGame } from '../../src/motion/gamepad.ts';

export const METER_MS = 1700;
/** From the middle to the gutter takes this many seconds with the stick all the way. */
const ACROSS_S = 1.3;

export const ballPad: PadGame = {
  gentle: true,
  help: [['Left stick', 'aim'], ['LB, RB', 'step aside'], ['Hold A', 'power, let go to bowl'], ['Lean the stick as you let go', 'hook'], ['B', 'cancel']],
  hand: (out) => {
    const windup = new Windup(METER_MS);
    let aim = 0;
    const stop = () => {
      windup.stop();
      out.act('drop');
      out.aim(aim, -1);
    };
    return {
      moment: (m) => {
        if (m.fresh && windup.on) stop();
        if (windup.on) {
          if (m.pressed('b')) return stop();
          if (m.down.has('a')) return out.aim(aim, windup.power(m.t));
          out.act('bowl', { power: windup.power(m.t), aim, curve: m.right.x || m.way.x });
          windup.stop();
          // Straight again for the next one.
          aim = 0;
          return out.aim(aim, -1);
        }
        const by = (eased(m.way.x) * m.ms) / 1000 / ACROSS_S;
        if (by) {
          aim = Math.min(1, Math.max(-1, aim + by));
          out.aim(aim, -1);
        }
        if (m.pressed('lb')) out.act('step', { aim: -1 });
        if (m.pressed('rb')) out.act('step', { aim: 1 });
        if (m.pressed('a')) {
          windup.start(m.t);
          out.act('grip', { aim });
        }
      },
    };
  },
};
