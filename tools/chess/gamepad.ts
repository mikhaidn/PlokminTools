/** What a gamepad at the big screen does: from square to square, and A picks a piece up and puts it down. */
import { Steps, type PadGame, type Way } from '../../src/motion/gamepad.ts';

export type Nudge = { k: 'step'; way: Way } | { k: 'press' } | { k: 'back' };

export const PAD: PadGame = {
  help: [['Stick', 'go to a square'], ['A', 'pick up, put down'], ['B', 'never mind']],
  hand(out) {
    const steps = new Steps();
    return {
      moment(m) {
        const way = steps.feed(m);
        if (way) out.tell({ k: 'step', way } satisfies Nudge);
        if (m.pressed('a')) out.tell({ k: 'press' } satisfies Nudge);
        if (m.pressed('b')) out.tell({ k: 'back' } satisfies Nudge);
      },
    };
  },
};

const WAYS: readonly Way[] = ['up', 'down', 'left', 'right'];
export function readNudge(data: unknown): Nudge | null {
  const n = data as { k?: unknown; way?: unknown } | null;
  if (n?.k === 'press' || n?.k === 'back') return { k: n.k };
  const way = WAYS.find((w) => w === n?.way);
  return n?.k === 'step' && way ? { k: 'step', way } : null;
}
