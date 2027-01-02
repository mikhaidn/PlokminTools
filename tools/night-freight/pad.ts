/** A gamepad at the big screen. Pure. */
import type { PadGame } from '../../src/motion/gamepad.ts';
import { MS_PER_TICK, STICK_SPEED } from './rules.ts';
import type { Steer } from './wire.ts';

/** A stick, as the phone would have said it. */
export const PAD: PadGame = {
  help: [['Stick', 'steers'], ['A', 'opens your parcels']],
  gentle: true,
  hand: (out) => {
    const said: Steer = { k: 'steer', x: 0, y: 0, opens: 0 };
    return {
      moment: (m) => {
        const far = (STICK_SPEED * m.ms) / MS_PER_TICK;
        said.x += m.way.x * far;
        said.y -= m.way.y * far;
        if (m.pressed('a') || m.pressed('x') || m.pressed('rb')) said.opens++;
        out.tell({ ...said });
      },
    };
  },
};
