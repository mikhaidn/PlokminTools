/** The phone: a putter to swing, or glass to pull back on. */
import { startPhone } from '../../src/motion/phone.ts';
import type { Quat } from '../../src/motion/quat.ts';
import type { SwipePoint } from '../../src/motion/swing.ts';
import { $ } from '../../src/shared/dom.ts';
import { putterPad } from './gamepad.ts';
import { fitPutter, hangs, pullFrom, Putter, STANDARD_PUTTER, type PutterFeel } from './putter.ts';
import { feel } from './sound.ts';
import { learned, puttOutcome } from './text.ts';

/** The club on the screen follows the phone this often. */
const CLUB_MS = 15;
/** Fingers that hold the phone reach around onto this much of the glass, as a share of its width. */
const EDGE = 0.08;
/** A tap is shorter than this, and moves less than so many pixels. What holds on longer is a hand. */
const TAP_MS = 500;
const TAP_PX = 24;

export function startGolfer(secret: string): void {
  document.title = 'Putter · Mini Golf';
  const root = $('#phone');
  let putter = new Putter();
  /** Which turn the screen has given this phone, or null while others play. */
  let turn: string | null = null;
  let sent = 0;
  let held: Quat | null = null;

  function act(name: 'turn' | 'practice' | 'putt' | 'swing', t: number, aim = 0, power = 0): void {
    const at = phone.toScreenTime(t);
    if (at !== null && phone.playing) phone.send({ t: 'act', seq: sent++, at, name, power, aim, curve: 0 });
  }
  let shownAt = 0;
  function showClub(at: number): void {
    if (at - shownAt < CLUB_MS) return;
    const seen = phone.toScreenTime(at);
    if (seen === null) return;
    shownAt = at;
    phone.send({ t: 'game', data: { ...putter.club, at: seen } }, 'fast');
  }
  /** Pulled back on the glass, 0 to 1. */
  const showPull = (aim: number, back: number) => phone.send({ t: 'aim', x: aim, y: -back }, 'fast');
  /** While the next swing counts, a tap anywhere lets go of the line, and a hand can't press a button. */
  const showLock = () => root.classList.toggle('is-held', putter.locked);
  function putt(name: 'putt' | 'swing', t: number, power: number, aim: number): void {
    feel('putt');
    act(name, t, aim, power);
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
      const { turn: to, away } = (data ?? {}) as { turn?: unknown; away?: unknown };
      root.toggleAttribute('data-away', away === true);
      const next = typeof to === 'string' ? to : null;
      if (next === turn) return;
      turn = next;
      putter.turn(turn !== null);
      showLock();
      if (turn) feel('turn');
    },
    touchToo: true,
    centre: () => {
      if (held && hangs(held)) {
        putter.centre();
        showLock();
        return true;
      }
      putter.forget();
      return false;
    },
    motion: (s) => {
      held = s.q;
      if (!phone.playing) return;
      const swing = putter.feed(s);
      showClub(s.t);
      showLock();
      if (!swing || !turn) return;
      // It can point anywhere around, and a message holds from -1 to 1.
      if (swing.real) putt('swing', swing.t, swing.power, swing.aim / Math.PI);
      else act('practice', swing.t, 0, swing.power);
    },
    swipe: (stroke, pad, done) => {
      if (root.dataset.input === 'motion') return thumb(stroke, pad, done);
      if (!turn) return;
      const pull = pullFrom(stroke, Math.min(pad.width, pad.height));
      const { t } = stroke.at(-1)!;
      if (!done) return showPull(pull?.aim ?? 0, pull?.power ?? 0);
      showPull(0, 0);
      if (pull) putt('putt', t, pull.power, pull.aim);
    },
  });

  /** A tap locks the line, and another lets go of it. Fingers that only hold the phone do nothing. */
  function thumb(stroke: readonly SwipePoint[], pad: DOMRect, done: boolean): void {
    const [a, b] = [stroke[0]!, stroke.at(-1)!];
    const x = (a.x - pad.left) / pad.width;
    // One that the system took away ends as a single point.
    if (!done || !turn || stroke.length < 2 || x < EDGE || x > 1 - EDGE) return;
    if (b.t - a.t > TAP_MS || Math.hypot(b.x - a.x, b.y - a.y) > TAP_PX) return;
    if (!putter.toggle(a.t)) return feel('no');
    showLock();
    feel(putter.locked ? 'lock' : 'unlock');
  }
  // Fingers resting on the glass are a long press, which some phones answer with a menu.
  $('#pad').addEventListener('contextmenu', (e) => e.preventDefault());
}
