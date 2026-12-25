/** The phone: a putter to point, put down and swing, or glass to pull back on. */
import type { MotionSample } from '../../src/motion/peak.ts';
import { startPhone } from '../../src/motion/phone.ts';
import { $ } from '../../src/shared/dom.ts';
import { putterPad } from './gamepad.ts';
import { fitPutter, hangs, pullFrom, Putter, STANDARD_PUTTER, type PutterFeel } from './putter.ts';
import { feel } from './sound.ts';
import { learned, puttOutcome } from './text.ts';

const FOLLOW_THROUGH_MS = 900;
/** The line on the screen follows the phone this often. */
const AIM_MS = 30;

export function startGolfer(secret: string): void {
  document.title = 'Putter · Mini Golf';
  const root = $('#phone');
  let putter = new Putter();
  /** Which turn the screen has given this phone, or null while others play. */
  let turn: string | null = null;
  let sent = 0;
  let last: MotionSample | null = null;

  function act(name: 'turn' | 'set' | 'grip' | 'rest' | 'drop' | 'putt', t: number, aim = 0, power = 0): void {
    const at = phone.toScreenTime(t);
    if (at !== null && phone.playing) phone.send({ t: 'act', seq: sent++, at, name, power, aim, curve: 0 });
  }
  let shownAt = 0;
  /** `back` is how far the putter is from the ball, 0 to 1. */
  function show(aim: number, back: number): void {
    const now = performance.now();
    if (now - shownAt < AIM_MS) return;
    shownAt = now;
    phone.send({ t: 'aim', x: aim, y: -back }, 'fast');
  }
  let settling: ReturnType<typeof setTimeout> | undefined;
  function holding(held: boolean): void {
    clearTimeout(settling);
    if (held) root.classList.add('is-held');
    else settling = setTimeout(() => root.classList.remove('is-held'), FOLLOW_THROUGH_MS);
  }
  function putt(t: number, power: number, aim: number): void {
    feel('putt');
    act('putt', t, aim, power);
    turn = null;
  }

  const phone = startPhone({
    secret,
    prop: 'putter',
    pad: putterPad,
    swipeHelp: 'pull back on the screen and let go. The further you pull, the harder the putt.',
    modes: { motion: 'Swing instead', swipe: 'Pull instead' },
    tuning: {
      kind: 'putter',
      standard: STANDARD_PUTTER,
      need: 3,
      one: 'putt',
      many: 'putts',
      how: 'Let the phone hang like a putter and keep it still for a second. Swing back, then through. It beeps when it has one.',
      gentle: { moving: 35, quiet: 20 },
      fit: fitPutter,
      use: (to) => (putter = new Putter((to as PutterFeel | null) ?? undefined)),
      learned: (to) => learned(to as PutterFeel),
      outcome: puttOutcome,
    },
    commands: [
      { id: 'turn', title: 'Turn around the ball', args: '<left | right>', run: (a) => {
        const way = { left: -1, right: 1 }[a.toLowerCase()];
        if (!way) throw new Error('Turn left or right');
        feel('tap');
        act('turn', performance.now(), way);
      } },
    ],
    cue: feel,
    message: (data) => {
      const to = (data as { turn?: unknown } | null)?.turn;
      const next = typeof to === 'string' ? to : null;
      if (next === turn) return;
      turn = next;
      putter.reset();
      root.classList.remove('is-held');
      if (turn) feel('turn');
    },
    centre: (tapped) => {
      // Waiting for a turn, a hand on the glass means nothing.
      if (tapped && !turn) return true;
      if (!last || !hangs(last.q)) {
        putter.reset();
        return false;
      }
      if (!turn) throw new Error('Point the phone at the screen, then centre it');
      const e = putter.centre(last);
      feel('set');
      if (!e) return true;
      act('grip', e.t);
      holding(true);
      return true;
    },
    motion: (s) => {
      last = s;
      if (!phone.playing || !turn) return;
      const e = putter.feed(s);
      show(putter.aim, putter.swung);
      if (!e) return;
      if (e.k === 'putt') {
        putt(e.t, e.power, e.aim);
        return holding(false);
      }
      act(e.k, e.t, e.k === 'turn' ? e.way : 0);
      if (e.k === 'turn') {
        // The view and the line change together.
        shownAt = 0;
        show(putter.aim, putter.swung);
        feel('tap');
      }
      if (e.k === 'set' || e.k === 'rest') feel(e.k);
      if (e.k === 'grip') holding(true);
      if (e.k === 'drop') holding(false);
    },
    swipe: (stroke, pad, done) => {
      if (!turn) return;
      const pull = pullFrom(stroke, Math.min(pad.width, pad.height));
      const { t } = stroke.at(-1)!;
      if (!done) return show(pull?.aim ?? 0, pull?.power ?? 0);
      shownAt = 0;
      show(0, 0);
      if (pull) putt(t, pull.power, pull.aim);
    },
  });
  // Fingers resting on the glass are a long press, which some phones answer with a menu.
  $('#pad').addEventListener('contextmenu', (e) => e.preventDefault());
}
