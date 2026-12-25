/** The phone: turns motion (or swipes) into cuts and guards and sends them to the screen. */
import { startPhone } from '../../src/motion/phone.ts';
import { headDirection } from '../../src/motion/quat.ts';
import type { SwipePoint } from '../../src/motion/swing.ts';
import { CutDetector, cutFromSwipe, cutName, GuardWatch, guardName, type CutMade, type Guard } from './blade.ts';
import { feel } from './sound.ts';

/** A finger that rests this long is a guard, not the start of a swipe. */
const REST_MS = 110;

export function startSword(secret: string): void {
  document.title = 'Sword · Kendo';
  const cuts = new CutDetector();
  const guards = new GuardWatch();
  let sent = 0;

  function act(name: string, t: number, power = 0): void {
    const at = phone.toScreenTime(t);
    if (at !== null && phone.playing) phone.send({ t: 'act', seq: sent++, at, name, power, aim: 0, curve: 0 });
  }
  const made = (c: CutMade | null) => c && act(cutName(c.cut), c.t, c.power);

  let pressed: Guard | null = null;
  let resting: ReturnType<typeof setTimeout> | undefined;
  function hold(guard: Guard | null): void {
    if (guard === pressed) return;
    pressed = guard;
    act(guardName(guard), performance.now());
  }

  const phone = startPhone({
    secret,
    prop: 'sword',
    swipeHelp: 'swipe down, left or right to cut. Rest a finger at the top, left or right to guard there.',
    modes: { motion: 'Use as a sword', swipe: 'Swipe instead' },
    cue: feel,
    motion: (s) => {
      made(cuts.feed(s));
      const since = guards.update(headDirection(s.q), s.t);
      if (since !== null) act(guardName(guards.guard), since);
    },
    swipe: (stroke: readonly SwipePoint[], pad, done) => {
      const first = stroke[0]!;
      const last = stroke.at(-1)!;
      const size = Math.min(pad.width, pad.height);
      if (stroke.length === 1 && !done) {
        clearTimeout(resting);
        const side: Guard = first.y < pad.top + pad.height / 3 ? 'head' : first.x < pad.left + pad.width / 2 ? 'left' : 'right';
        resting = setTimeout(() => hold(side), REST_MS);
      }
      if (Math.hypot(last.x - first.x, last.y - first.y) > size * 0.06) clearTimeout(resting);
      if (!done) return;
      clearTimeout(resting);
      hold(null);
      made(cutFromSwipe(stroke, size));
    },
  });
}
