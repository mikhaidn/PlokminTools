/** The phone: a bat to swing, or something to swipe on. */
import { startPhone } from '../../src/motion/phone.ts';
import { fitSwing, STANDARD_SWING, SwingDetector, swingFromSwipe, tapFrom, type Swing, type SwingFeel } from '../../src/motion/swing.ts';
import { noise, tone } from '../../src/motion/synth.ts';
import { $ } from '../../src/shared/dom.ts';
import { batPad } from './gamepad.ts';

export function startBat(secret: string): void {
  document.title = 'My bat · Long Gone';
  let detector = new SwingDetector();
  let swings = 0;

  function swung(s: Pick<Swing, 't' | 'power' | 'lift'> | null): void {
    const at = s && phone.toScreenTime(s.t);
    if (at !== null) phone.send({ t: 'swing', seq: swings++, at, power: s!.power, lift: s!.lift, curve: 0 });
  }

  const phone = startPhone({
    secret,
    prop: 'bat',
    pad: batPad,
    swipeHelp: 'swipe across to swing. Swipe upwards for a fly ball.',
    modes: { motion: 'Swing instead', swipe: 'Swipe instead' },
    tuning: {
      // The same arm as with a racket, so nobody is measured twice.
      kind: 'racket',
      standard: STANDARD_SWING,
      need: 4,
      one: 'swing',
      many: 'swings',
      how: 'Swing as if a ball were coming, and stop for a second after each one. It beeps when it has one.',
      fit: fitSwing,
      use: (feel) => (detector = new SwingDetector((feel as SwingFeel | null) ?? undefined)),
      learned: (feel) => [`Anything under ${Math.round((feel as SwingFeel).peak / 10) * 10}° a second, such as taking the bat back, isn’t a swing.`, 'Your normal swing hits at medium pace, so there is room above it.'],
      outcome: (title, detail) => (/early|late|on time/.test(detail) ? `${title}. ${detail}` : null),
    },
    cue: (kind, force = 0.6) => {
      if (kind === 'hit') {
        noise(2100, 0.06, 1 + force);
        tone(820, 300, 0.09, 0.4, 'triangle');
        navigator.vibrate?.(40 + 60 * force);
      } else if (kind === 'miss') navigator.vibrate?.(20);
    },
    message: (data) => $('#phone').toggleAttribute('data-away', (data as { away?: unknown } | null)?.away === true),
    motion: (s) => {
      const swing = detector.feed(s);
      if (phone.playing) swung(swing);
    },
    swipe: (stroke, pad, done) => {
      if (!done) return;
      const size = Math.min(pad.width, pad.height);
      const tapped = tapFrom(stroke, size);
      swung(swingFromSwipe(stroke, size) ?? (tapped === null ? null : { t: tapped, power: 0.45, lift: 0 }));
    },
  });
}
