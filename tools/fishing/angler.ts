/** The phone: a rod to cast, lean and pull up with, and a reel to wind. */
import type { MotionSample } from '../../src/motion/peak.ts';
import { startPhone } from '../../src/motion/phone.ts';
import { $ } from '../../src/shared/dom.ts';
import { rodPad } from './gamepad.ts';
import { makeReel } from './reel.ts';
import { aimOf, castFromSwipe, fitRod, leanFrom, Pull, Rod, STANDARD_ROD, type Cast, type Lean, type RodEvent, type RodFeel } from './rod.ts';
import { feel } from './sound.ts';
import { castOutcome, learned, NOT_THROWN, readRodView, type RodView } from './text.ts';

/** The screen has this long to agree that the line is out. */
const AGREE_MS = 1000;

export function startAngler(secret: string): void {
  document.title = 'Rod · Fishing';
  const root = $('#phone');
  const grip = $('#grip');
  let rod = new Rod();
  const pull = new Pull();
  let view: RodView = { phase: 'wait', tension: 0, run: null };
  let lean: Lean = 0;
  let sent = 0;

  function act(name: 'cast' | 'reel' | 'pull' | 'lean', t: number, { power = 0, aim = 0 }: Partial<Cast> = {}): void {
    const at = phone.toScreenTime(t);
    if (at !== null && phone.playing) phone.send({ t: 'act', seq: sent++, at, name, power, aim, curve: 0 });
  }

  // ---------- What the thumb is for ----------

  let agree: ReturnType<typeof setTimeout> | undefined;
  function show({ phase, tension, run }: RodView): void {
    root.dataset.line = phase;
    root.dataset.pull = run === null ? '' : run < 0 ? 'left' : 'right';
    root.style.setProperty('--tension', String(tension));
    if (phase !== 'in') letGo();
  }
  function cast(t: number, how: Cast): void {
    feel('cast');
    act('cast', t, how);
    // The reel is there at once, for the thumb that has just lifted.
    show({ ...view, phase: 'air' });
    clearTimeout(agree);
    agree = setTimeout(() => show(view), AGREE_MS);
  }

  const reel = makeReel($('#dial'), {
    wanted: () => phone.playing && ['out', 'bite', 'fight'].includes(view.phase),
    wound: (turns) => act('reel', performance.now(), { power: turns }),
  });

  // ---------- The rod ----------

  const thumbs = new Set<number>();
  function letGo(): void {
    thumbs.clear();
    rod.cancel();
    root.classList.remove('is-held');
  }
  const moving = () => root.dataset.input === 'motion';
  function did(e: RodEvent | null): void {
    if (!e) return;
    if (e.k === 'cast') cast(e.t, e);
    else {
      $('#phone-title').textContent = NOT_THROWN;
      $('#phone-detail').textContent = 'Tip it back, then flick forward and let go';
    }
  }
  grip.addEventListener('pointerdown', (e) => {
    if (!moving() || !phone.playing || view.phase !== 'in') return;
    grip.setPointerCapture(e.pointerId);
    thumbs.add(e.pointerId);
    root.classList.add('is-held');
    if (thumbs.size > 1) return;
    feel('hold');
    rod.hold();
  });
  // Part of the hand may rest on the glass. Whichever finger lifts lets the line go.
  grip.addEventListener('pointerup', (e) => {
    if (!thumbs.delete(e.pointerId)) return;
    root.classList.remove('is-held');
    thumbs.clear();
    did(rod.letGo(performance.now()));
  });
  grip.addEventListener('pointercancel', (e) => thumbs.has(e.pointerId) && letGo());

  function move(s: MotionSample): void {
    did(rod.feed(s));
    if (pull.feed(s) && view.phase === 'bite') act('pull', s.t);
    const aim = aimOf(s.q);
    const to = aim === null ? lean : leanFrom(aim, lean);
    if (to === lean) return;
    lean = to;
    act('lean', s.t, { aim: lean });
  }

  const phone = startPhone({
    secret,
    prop: 'rod',
    pad: rodPad,
    swipeHelp: 'pull down on the screen and flick up to cast. Then wind the reel with a finger.',
    modes: { motion: 'Move the phone instead', swipe: 'Swipe instead' },
    tuning: {
      kind: 'rod',
      standard: STANDARD_ROD,
      need: 3,
      one: 'cast',
      many: 'casts',
      how: 'Tip the phone back, flick it forward the way you would cast, and stop for a second. No need to touch the screen. It beeps when it has one.',
      fit: fitRod,
      use: (to) => (rod = new Rod((to as RodFeel | null) ?? undefined)),
      learned: (to) => learned(to as RodFeel),
      outcome: castOutcome,
    },
    cue: feel,
    message: (data) => {
      const next = readRodView(data);
      if (!next) return;
      clearTimeout(agree);
      if (next.phase === 'in' && view.phase !== 'in') reel.letGo();
      if (next.phase === 'fight' && view.phase !== 'fight') act('lean', performance.now(), { aim: lean });
      view = next;
      show(view);
    },
    motion: (s) => phone.playing && move(s),
    swipe: (stroke, pad, done) => {
      const how = done && view.phase === 'in' ? castFromSwipe(stroke, Math.min(pad.width, pad.height)) : null;
      if (how) cast(stroke.at(-1)!.t, how);
    },
  });
  show(view);
  // Fingers resting on the glass are a long press, which some phones answer with a menu or a magnifier.
  const pad = $('#pad');
  pad.addEventListener('contextmenu', (e) => e.preventDefault());
  for (const el of [grip, $('#dial')]) el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
}
