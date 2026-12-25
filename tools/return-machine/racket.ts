/** The phone: turns motion (or swipes) into swings and sends them to the screen. */
import { startPhone } from '../../src/motion/phone.ts';
import { fitSwing, STANDARD_SWING, SwingDetector, swingFromSwipe, type Swing, type SwingFeel } from '../../src/motion/swing.ts';
import { racketPad } from './gamepad.ts';
import { buzz, play } from './sound.ts';
import { learned, swingOutcome } from './text.ts';

export function startRacket(secret: string): void {
  document.title = 'Racket · Return Machine';
  let detector = new SwingDetector();
  let swings = 0;

  function swung(s: Swing | null): void {
    const at = s && phone.toScreenTime(s.t);
    if (at !== null) phone.send({ t: 'swing', seq: swings++, at, power: s!.power, lift: s!.lift, curve: s!.curve });
  }

  const phone = startPhone({
    secret,
    prop: 'racket',
    pad: racketPad,
    swipeHelp: 'swipe to swing. Swipe upwards for topspin, in an arc for curve.',
    modes: { motion: 'Swing instead', swipe: 'Swipe instead' },
    tuning: {
      kind: 'racket',
      standard: STANDARD_SWING,
      need: 4,
      one: 'swing',
      many: 'swings',
      how: 'Swing as if a ball were coming, and stop for a second after each one. It beeps when it has one.',
      fit: fitSwing,
      use: (feel) => (detector = new SwingDetector((feel as SwingFeel | null) ?? undefined)),
      learned: (feel) => learned(feel as SwingFeel),
      outcome: swingOutcome,
    },
    cue: (kind, force) => {
      if (kind !== 'hit' && kind !== 'net' && kind !== 'miss') return;
      play(kind, force);
      buzz(kind, force);
    },
    motion: (s) => {
      const swing = detector.feed(s);
      if (phone.playing) swung(swing);
    },
    swipe: (stroke, pad, done) => {
      if (done) swung(swingFromSwipe(stroke, Math.min(pad.width, pad.height)));
    },
  });
}
