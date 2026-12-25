/** A gamepad as a sword: the left stick guards, and the buttons or a flick of the right stick cut. */
import { Flick, type PadGame, type PadKey, type Stick } from '../../src/motion/gamepad.ts';
import { cutName, guardName, type Cut, type Guard } from './blade.ts';

const CUTS: readonly (readonly [PadKey, Cut])[] = [['a', 'down'], ['y', 'down'], ['x', 'left'], ['b', 'right']];
/** How far the stick goes to guard. */
const RAISED = 0.55;
/** A sword that cuts isn't guarding. It is back up after this long, if the stick is still held. */
const CUTTING_MS = 350;

const guardOf = ({ x, y }: Stick): Guard | null => (Math.max(Math.abs(x), y) < RAISED ? null : y >= Math.abs(x) ? 'head' : x < 0 ? 'left' : 'right');
const cutOf = ({ x, y }: Stick): Cut | null => (Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'down' : null);

export const swordPad: PadGame = {
  help: [['A', 'cut down'], ['X', 'cut left'], ['B', 'cut right'], ['Right stick', 'flick to cut that way'], ['Left stick', 'guard: up for the head, left, right']],
  hand: (out) => {
    const flick = new Flick();
    let guard: Guard | null = null;
    let busyUntil = 0;
    function hold(to: Guard | null): void {
      if (to === guard) return;
      guard = to;
      out.act(guardName(to));
    }
    return {
      moment: (m) => {
        const f = flick.feed(m.right, m.t);
        const cut = CUTS.find(([key]) => m.pressed(key))?.[1] ?? (f && cutOf(f));
        if (cut) {
          hold(null);
          out.act(cutName(cut), { power: f ? f.power : 0.6 });
          busyUntil = m.t + CUTTING_MS;
        }
        if (m.t >= busyUntil) hold(guardOf(m.way));
      },
    };
  },
};
