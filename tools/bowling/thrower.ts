/** The phone: turns a grip, a swing and a lifted thumb into a ball for the screen. */
import { startPhone } from '../../src/motion/phone.ts';
import { $ } from '../../src/shared/dom.ts';
import { Hand, throwFromSwipe, type Throw } from './hand.ts';
import { feel } from './sound.ts';

export function startThrower(secret: string): void {
  document.title = 'Ball · Bowling';
  const root = $('#phone');
  const hand = new Hand();
  let sent = 0;

  function act(name: 'grip' | 'drop' | 'bowl', t: number, { power, aim, hook }: Throw): void {
    const at = phone.toScreenTime(t);
    if (at !== null) phone.send({ t: 'act', seq: sent++, at, name, power, aim, curve: hook });
  }
  const still = { power: 0, aim: 0, hook: 0 };
  function grip(t: number, aim: number): void {
    root.classList.add('is-held');
    feel('grip');
    act('grip', t, { ...still, aim });
  }
  function letGo(t: number, thrown: Throw | null): void {
    root.classList.remove('is-held');
    if (thrown) feel('throw');
    act(thrown ? 'bowl' : 'drop', t, thrown ?? still);
  }

  const phone = startPhone({
    secret,
    prop: 'ball',
    swipeHelp: 'flick the ball up the screen. Lean the flick to aim, and bend it to hook.',
    modes: { motion: 'Swing instead', swipe: 'Swipe instead' },
    cue: feel,
    motion: (s) => hand.feed(s),
    grip: (what, t) => {
      if (what === 'hold') {
        hand.grip(t);
        return grip(t, hand.aim);
      }
      const thrown = hand.release(t);
      letGo(t, what === 'release' ? thrown : null);
    },
    swipe: (stroke, pad, done) => {
      const { t } = stroke.at(-1)!;
      if (done) letGo(t, throwFromSwipe(stroke, Math.min(pad.width, pad.height)));
      else if (stroke.length === 1) grip(t, 0);
    },
  });
  // A thumb held on the ball is a long press, which some phones answer with a menu.
  $('#pad').addEventListener('contextmenu', (e) => e.preventDefault());
}
