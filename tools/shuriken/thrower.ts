/** The phone: pointing it moves the mark on the screen, and swiping up on it throws. */
import { startPhone } from '../../src/motion/phone.ts';
import { $ } from '../../src/shared/dom.ts';
import { starPad } from './gamepad.ts';
import { Pointer, swipedUp, type Aim } from './pointer.ts';
import { feel } from './sound.ts';

/** How often the screen hears where the mark is. */
const AIM_MS = 16;
/** A star thrown by lifting a finger, which has no speed worth measuring. */
const FINGER_POWER = 0.6;

/** Where a finger on the pad is on the screen: the pad is the screen, only smaller. */
const aimOn = (pad: DOMRect, { x, y }: Aim): Aim => {
  const across = (v: number, from: number, size: number) => Math.min(1, Math.max(-1, ((v - from) / size) * 2 - 1));
  return { x: across(x, pad.left, pad.width), y: -across(y, pad.top, pad.height) };
};

export function startThrower(secret: string): void {
  document.title = 'Star · Shuriken';
  const root = $('#phone');
  const star = $('#phone-star');
  const pointer = new Pointer();
  let sent = 0;
  let told = 0;

  function show(aim: Aim | null, t: number): void {
    if (!aim || !phone.playing || t - told < AIM_MS) return;
    told = t;
    phone.send({ t: 'aim', ...aim }, 'fast');
  }
  function launch(t: number, { x, y }: Aim, power: number): void {
    const at = phone.toScreenTime(t);
    if (at === null || !phone.playing) return;
    phone.send({ t: 'act', seq: sent++, at, name: 'throw', power, aim: x, curve: y });
    feel('throw');
    star.classList.remove('is-thrown');
    star.getBoundingClientRect(); // starts the animation again
    star.classList.add('is-thrown');
  }

  /** Swipes that have thrown. The rest of the same swipe does nothing. */
  const spent = new WeakSet<object>();

  const phone = startPhone({
    secret,
    prop: 'star',
    pad: starPad,
    swipeHelp: 'use your finger. Slide to aim, and lift it to throw.',
    modes: { motion: 'Aim by pointing', swipe: 'Aim with a finger' },
    touchToo: true,
    cue: feel,
    motion: (s) => {
      pointer.feed(s);
      show(pointer.aim(), s.t);
    },
    swipe: (stroke, rect, done) => {
      const end = stroke.at(-1)!;
      if (root.dataset.input === 'motion') {
        // One that lifts off is a list of its own, so go by where it began.
        const swipe = spent.has(stroke[0]!) ? null : swipedUp(stroke, Math.min(rect.width, rect.height));
        const aim = swipe && pointer.aim(swipe.t);
        if (!aim) return;
        spent.add(stroke[0]!);
        return launch(end.t, aim, swipe.power);
      }
      const aim = aimOn(rect, end);
      if (!done) show(aim, end.t);
      // A finger the system took away ends as a single point, and throws nothing.
      else if (stroke.length > 1) launch(end.t, aim, FINGER_POWER);
    },
  });
  // Both buttons that say "it's pointing at the screen now".
  document.addEventListener('click', (e) => (e.target as Element).closest('[data-cmd="centre"]') && pointer.centre());
  // Fingers resting on the glass are a long press, which some phones answer with a menu.
  $('#pad').addEventListener('contextmenu', (e) => e.preventDefault());
}
