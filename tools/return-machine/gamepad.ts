/** A gamepad as a racket: a button for each kind of shot, or a flick of the right stick. */
import { Flick, type PadGame, type PadKey } from '../../src/motion/gamepad.ts';

const SHOTS: readonly (readonly [PadKey, { power: number; lift: number }])[] = [
  ['a', { power: 0.6, lift: 0 }],
  ['b', { power: 0.95, lift: 0.1 }],
  ['y', { power: 0.7, lift: 0.7 }],
  ['x', { power: 0.3, lift: -0.8 }],
];

export const racketPad: PadGame = {
  help: [['A', 'swing'], ['B', 'swing hard'], ['Y', 'topspin'], ['X', 'backspin'], ['Left stick', 'curve'], ['Right stick', 'flick to swing']],
  hand: (out) => {
    const flick = new Flick();
    return {
      moment: (m) => {
        const shot = SHOTS.find(([key]) => m.pressed(key))?.[1];
        if (shot) out.swing({ ...shot, curve: m.way.x });
        const f = flick.feed(m.right, m.t);
        // Up brushes over the ball, down chops under it, and to a side it curves that way.
        if (f) out.swing({ power: 0.3 + 0.7 * f.power, lift: f.y, curve: f.x });
      },
    };
  },
};
