/** The phone: a disc to throw, or something to swipe on. */
import { startPhone } from '../../src/motion/phone.ts';
import { fitSwing, STANDARD_SWING, SwingDetector, type SwingFeel } from '../../src/motion/swing.ts';
import { noise, tone } from '../../src/motion/synth.ts';
import { $ } from '../../src/shared/dom.ts';
import { flickFrom, type Flick } from './flick.ts';
import { discPad } from './gamepad.ts';

export function startDisc(secret: string): void {
  document.title = 'My disc · Fetch';
  let detector = new SwingDetector();
  let throws = 0;

  function fling(f: Flick, t: number): void {
    const at = phone.toScreenTime(t);
    if (at !== null) phone.send({ t: 'act', seq: throws++, at, name: 'fling', ...f });
  }

  const phone = startPhone({
    secret,
    prop: 'disc',
    pad: discPad,
    swipeHelp: 'swipe up to throw. The disc goes where you swipe, and bends the way your swipe does.',
    modes: { motion: 'Throw instead', swipe: 'Swipe instead' },
    tuning: {
      // The same arm as with a racket, so nobody is measured twice.
      kind: 'racket',
      standard: STANDARD_SWING,
      need: 4,
      one: 'throw',
      many: 'throws',
      how: 'Throw as if the phone were a disc, but hold on to it, and stop for a second after each one. It beeps when it has one.',
      fit: fitSwing,
      use: (feel) => (detector = new SwingDetector((feel as SwingFeel | null) ?? undefined)),
      learned: (feel) => [`Anything under ${Math.round((feel as SwingFeel).peak / 10) * 10}° a second, such as reaching back, isn’t a throw.`, 'Your normal throw goes a medium distance, so there is room above it.'],
      outcome: (title, detail) => (/to go|throw/.test(detail) ? `${title}. ${detail}` : null),
    },
    commands: [{ id: 'disc', title: 'Take another disc', args: '<-1 | 1>', run: (by) => void phone.send({ t: 'act', seq: throws++, at: phone.toScreenTime(performance.now()) ?? 0, name: 'disc', power: 0, aim: by === '-1' ? -1 : 1, curve: 0 }) }],
    cue: (kind, force = 0.6) => {
      if (kind === 'hit') {
        for (let i = 0; i < 8; i++) setTimeout(() => tone(2400 + 2000 * Math.random(), 2300, 0.1, 0.1 * force), i * 45);
        navigator.vibrate?.([60, 40, 60, 40, 120]);
      } else if (kind === 'miss') {
        noise(500, 0.08, 1.2 * force);
        navigator.vibrate?.(35);
      }
    },
    message: (data) => $('#phone').toggleAttribute('data-away', (data as { away?: unknown } | null)?.away === true),
    motion: (s) => {
      const swing = detector.feed(s);
      if (phone.playing && swing) fling({ power: swing.power, aim: 0, curve: swing.curve }, swing.t);
    },
    swipe: (stroke, pad, done) => {
      const flick = done ? flickFrom(stroke, Math.min(pad.width, pad.height)) : null;
      if (flick) fling(flick, performance.now());
    },
  });
}
