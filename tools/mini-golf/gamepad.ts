/** A gamepad as a putter: turn with the stick, hold A to swing back, and let go to putt. */
import { eased, Windup, type PadGame } from '../../src/motion/gamepad.ts';
import { AIM_FULL } from './game.ts';

export const METER_MS = 2600;
/** Radians a second with the stick all the way, so a hair's breadth is still possible with a little. */
const TURNING = 0.7;
const GENTLEST = 0.03;

export const putterPad: PadGame = {
  gentle: true,
  help: [['Left stick', 'aim'], ['LB, RB', 'turn around the ball'], ['Hold A', 'swing back, let go to putt'], ['B', 'cancel']],
  hand: (out) => {
    const windup = new Windup(METER_MS);
    let aim = 0;
    let turn: string | null = null;
    /** `y` is how far back the putter is, downwards. */
    const show = (power = 0) => out.aim(aim, -power);
    return {
      message: (data) => {
        const to = (data as { turn?: unknown } | null)?.turn;
        const next = typeof to === 'string' ? to : null;
        if (next === turn) return;
        turn = next;
        aim = 0;
        windup.stop();
      },
      moment: (m) => {
        if (!turn) return;
        if (windup.on && (m.fresh || m.pressed('b'))) {
          windup.stop();
          return show();
        }
        if (windup.on) {
          if (m.down.has('a')) return show(windup.power(m.t));
          out.act('putt', { power: Math.max(GENTLEST, windup.power(m.t)), aim });
          windup.stop();
          // Until the screen says that it is this player's turn again.
          turn = null;
          return;
        }
        const by = (eased(m.way.x) * TURNING * m.ms) / 1000 / AIM_FULL;
        if (by) {
          aim = Math.min(1, Math.max(-1, aim + by));
          show();
        }
        if (m.pressed('lb')) out.act('turn', { aim: -1 });
        if (m.pressed('rb')) out.act('turn', { aim: 1 });
        if (m.pressed('a')) windup.start(m.t);
      },
    };
  },
};
