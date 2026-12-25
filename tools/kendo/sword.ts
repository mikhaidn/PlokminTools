/** The phone: turns motion (or swipes) into cuts and guards and sends them to the screen. */
import { startPhone } from '../../src/motion/phone.ts';
import { headDirection } from '../../src/motion/quat.ts';
import { CutDetector, cutName, GuardWatch, guardName, type CutMade } from './blade.ts';
import { FingerSword } from './finger.ts';
import { swordPad } from './gamepad.ts';
import { feel } from './sound.ts';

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

  const finger = new FingerSword({ cut: made, guard: (guard, t) => act(guardName(guard), t) });

  const phone = startPhone({
    secret,
    prop: 'sword',
    pad: swordPad,
    swipeHelp: 'swipe down, left or right to cut. Rest a finger at the top, left or right to guard there.',
    modes: { motion: 'Use as a sword', swipe: 'Swipe instead' },
    cue: feel,
    motion: (s) => {
      made(cuts.feed(s));
      const since = guards.update(headDirection(s.q), s.t);
      if (since !== null) act(guardName(guards.guard), since);
    },
    swipe: (stroke, pad, done) => finger.stroke(stroke, pad, done),
  });
}
