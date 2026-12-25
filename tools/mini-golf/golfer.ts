/** The phone: a putter to swing, or glass to pull back on. */
import { startPhone } from '../../src/motion/phone.ts';
import type { Quat } from '../../src/motion/quat.ts';
import type { SwipePoint } from '../../src/motion/swing.ts';
import { isTap } from '../../src/motion/touch.ts';
import { $ } from '../../src/shared/dom.ts';
import { putterPad } from './gamepad.ts';
import { fitPutter, hangs, pullFrom, Putter, STANDARD_PUTTER, type PutterFeel } from './putter.ts';
import { feel } from './sound.ts';
import { learned, puttOutcome } from './text.ts';

const FOLLOW_THROUGH_MS = 900;
/** The club on the screen follows the phone this often. */
const CLUB_MS = 15;
/** Fingers that hold the phone reach around onto this much of the glass, as a share of its width. */
const EDGE = 0.08;

export function startGolfer(secret: string): void {
  document.title = 'Putter · Mini Golf';
  const root = $('#phone');
  let putter = new Putter();
  /** Which turn the screen has given this phone, or null while others play. */
  let turn: string | null = null;
  let sent = 0;
  let held: Quat | null = null;

  function act(name: 'turn' | 'practice' | 'putt', t: number, aim = 0, power = 0): void {
    const at = phone.toScreenTime(t);
    if (at !== null && phone.playing) phone.send({ t: 'act', seq: sent++, at, name, power, aim, curve: 0 });
  }
  let shownAt = 0;
  function showClub(at = performance.now()): void {
    if (at - shownAt < CLUB_MS) return;
    shownAt = at;
    phone.send({ t: 'game', data: putter.club }, 'fast');
  }
  /** Pulled back on the glass, 0 to 1. */
  const showPull = (aim: number, back: number) => phone.send({ t: 'aim', x: aim, y: -back }, 'fast');
  let settling: ReturnType<typeof setTimeout> | undefined;
  /** With a thumb down, the rest of the hand may touch the buttons. */
  function holding(on: boolean): void {
    clearTimeout(settling);
    if (on) root.classList.add('is-held');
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
      use: (to) => {
        putter = new Putter((to as PutterFeel | null) ?? undefined);
        putter.turn(turn !== null);
      },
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
      putter.turn(turn !== null);
      if (turn) feel('turn');
    },
    touchToo: true,
    centre: () => {
      if (held && hangs(held)) {
        putter.centre(held);
        return true;
      }
      putter.forget();
      return false;
    },
    motion: (s) => {
      held = s.q;
      if (!phone.playing) return;
      const e = putter.feed(s);
      if (e?.k === 'turn') {
        // The view and the line change together.
        shownAt = 0;
        act('turn', e.t, e.way);
        feel('tap');
      }
      showClub();
      if (e?.k === 'ready') feel('ready');
      if (e?.k !== 'swing' || !turn) return;
      if (e.real) putt(e.t, e.power, e.aim);
      else act('practice', e.t, e.aim, e.power);
    },
    swipe: (stroke, pad, done) => {
      if (root.dataset.input === 'motion') return thumb(stroke, pad, done);
      if (!turn) return;
      const pull = pullFrom(stroke, Math.min(pad.width, pad.height));
      const { t } = stroke.at(-1)!;
      if (!done) return showPull(pull?.aim ?? 0, pull?.power ?? 0);
      showPull(0, 0);
      if (pull) putt(t, pull.power, pull.aim);
    },
  });

  /** Where each finger that is down now landed. */
  const down = new Set<SwipePoint>();
  /** A thumb held on the glass makes the next swing count. A tap centres. */
  function thumb(stroke: readonly SwipePoint[], pad: DOMRect, done: boolean): void {
    const first = stroke[0]!;
    if (!done && !down.has(first)) {
      const x = (first.x - pad.left) / pad.width;
      if (stroke.length > 1 || !turn || x < EDGE || x > 1 - EDGE) return;
      down.add(first);
      if (down.size === 1) putter.press(first.t);
      return holding(true);
    }
    if (!done || !down.delete(first) || down.size) return;
    if (isTap(stroke) && !putter.ready && held && hangs(held)) {
      putter.centre(held);
      feel('tap');
    }
    putter.lift();
    holding(false);
  }
  // Fingers resting on the glass are a long press, which some phones answer with a menu.
  $('#pad').addEventListener('contextmenu', (e) => e.preventDefault());
}
