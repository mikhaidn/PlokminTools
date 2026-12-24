/** The phone: turns motion (or swipes) into swings and sends them to the screen. */
import { startPhone } from '../../src/motion/phone.ts';
import { SwingDetector, swingFromSwipe, type Swing } from '../../src/motion/swing.ts';
import { play } from './sound.ts';

export function startRacket(secret: string): void {
  document.title = 'Racket · Return Machine';
  const detector = new SwingDetector();
  let swings = 0;

  function swung(s: Swing | null): void {
    const at = s && phone.toScreenTime(s.t);
    if (at !== null) phone.send({ t: 'swing', seq: swings++, at, power: s!.power, lift: s!.lift, curve: s!.curve });
  }

  const phone = startPhone({
    secret,
    prop: 'racket',
    swipeHelp: 'swipe to swing. Swipe upwards for topspin, in an arc for curve.',
    modes: { motion: 'Swing instead', swipe: 'Swipe instead' },
    cue: (kind) => {
      if (kind !== 'hit' && kind !== 'net' && kind !== 'miss') return;
      play(kind);
      navigator.vibrate?.(kind === 'hit' ? 35 : 12);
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
