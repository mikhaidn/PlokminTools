/** The phone: turns a swing (or a flick) into a ball for the screen. */
import { startPhone } from '../../src/motion/phone.ts';
import { $ } from '../../src/shared/dom.ts';
import { ballPad } from './gamepad.ts';
import { fitHand, Hand, STANDARD_HAND, throwFromSwipe, type HandFeel, type Throw } from './hand.ts';
import { feel } from './sound.ts';
import { learned, throwOutcome } from './text.ts';

const STILL: Throw = { power: 0, aim: 0, hook: 0 };
const FOLLOW_THROUGH_MS = 700;

export function startThrower(secret: string): void {
  document.title = 'Ball · Bowling';
  const root = $('#phone');
  let hand = new Hand();
  let sent = 0;

  function act(name: 'step' | 'set' | 'grip' | 'drop' | 'bowl', t: number, { power, aim, hook }: Throw = STILL): void {
    const at = phone.toScreenTime(t);
    if (at !== null && phone.playing) phone.send({ t: 'act', seq: sent++, at, name, power, aim, curve: hook });
  }
  let settling: ReturnType<typeof setTimeout> | undefined;
  function holding(held: boolean): void {
    clearTimeout(settling);
    if (held) root.classList.add('is-held');
    // The arm is still following through.
    else settling = setTimeout(() => root.classList.remove('is-held'), FOLLOW_THROUGH_MS);
  }
  function bowl(t: number, thrown: Throw): void {
    feel('throw');
    act('bowl', t, thrown);
  }

  const phone = startPhone({
    secret,
    prop: 'ball',
    pad: ballPad,
    swipeHelp: 'flick the ball up the screen. Lean the flick to aim, and bend it to hook.',
    modes: { motion: 'Swing instead', swipe: 'Swipe instead' },
    tuning: {
      kind: 'ball',
      standard: STANDARD_HAND,
      need: 3,
      one: 'throw',
      many: 'throws',
      how: 'Point at the screen and hold still for a second. Swing back past your leg, then forward. It beeps when it has one.',
      fit: fitHand,
      use: (to) => (hand = new Hand((to as HandFeel | null) ?? undefined)),
      learned: (to) => learned(to as HandFeel),
      outcome: throwOutcome,
    },
    commands: [
      { id: 'step', title: 'Step to the side before bowling', args: '<left | right>', run: (a) => {
        const way = { left: -1, right: 1 }[a.toLowerCase()];
        if (!way) throw new Error('Step left or right');
        feel('tap');
        act('step', performance.now(), { ...STILL, aim: way });
      } },
    ],
    cue: feel,
    motion: (s) => {
      const e = phone.playing ? hand.feed(s) : null;
      if (!e) return;
      if (e.k === 'bowl') bowl(e.t, e);
      else act(e.k, e.t, e.k === 'grip' ? { ...STILL, aim: e.aim } : STILL);
      if (e.k === 'set') feel('set');
      else holding(e.k === 'grip');
    },
    swipe: (stroke, pad, done) => {
      const { t } = stroke.at(-1)!;
      if (!done) {
        if (stroke.length === 1) act('grip', t);
        return;
      }
      const thrown = throwFromSwipe(stroke, Math.min(pad.width, pad.height));
      if (thrown) bowl(t, thrown);
      else act('drop', t);
    },
  });
  // Fingers resting on the glass are a long press, which some phones answer with a menu.
  $('#pad').addEventListener('contextmenu', (e) => e.preventDefault());
}
