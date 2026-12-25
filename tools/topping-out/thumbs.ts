/** Two thumbs on glass: the left half is all movement, the right half is four big buttons that can be swiped. On a phone's own page, or over the fight itself. */
import { h } from '../../src/shared/dom.ts';
import { HANDS, MoveThumb, PressThumb, type Tell } from './gestures.ts';
import { REST, samePad, type Button } from './rules.ts';

/** The two used most are where the thumb rests. */
const LABELS: readonly (readonly [Button, string])[] = [['shield', 'Shield'], ['heavy', 'Heavy'], ['special', 'Special'], ['hit', 'Hit']];
const TURNS = [0, 90, 180, 270] as const;

export interface Thumbs {
  /** Lets go of everything. */
  release(): void;
}

export function mountThumbs(into: HTMLElement, changed: Tell): Thumbs {
  const knob = h('i', { className: 'knob' });
  const ring = h('div', { className: 'ring' }, knob);
  const stick = h('div', { className: 'stick', ariaHidden: 'true' }, ring);
  const buttons = LABELS.map(([name, label]) => {
    const arrows = TURNS.map((turn) => {
      const arrow = h('i');
      arrow.style.setProperty('--turn', `${turn}deg`);
      return arrow;
    });
    return h('span', { className: 'key', dataset: { key: name } }, h('b', {}, label), ...arrows);
  });
  const keys = h('div', { className: 'keys', ariaHidden: 'true' }, ...buttons);
  into.append(stick, keys);

  const pads = HANDS.map(() => REST);
  const tell: Tell = (hand, pad, at) => {
    if (samePad(pads[hand]!, pad)) return;
    pads[hand] = pad;
    changed(hand, pad, at);
  };
  const mover = new MoveThumb(tell);
  const presser = new PressThumb(tell);

  /** Some things mean something only once a moment has passed without anything else happening. */
  let ticking = false;
  function tick(): void {
    const now = performance.now();
    mover.wait(now);
    presser.wait(now);
    ticking = mover.busy || presser.busy;
    if (ticking) requestAnimationFrame(tick);
  }
  function show(): void {
    const { at } = mover;
    stick.classList.toggle('is-held', at !== null);
    const box = stick.getBoundingClientRect();
    ring.style.translate = at ? `${at.middle.x - box.left}px ${at.middle.y - box.top}px` : '';
    knob.style.translate = at ? `${at.thumb.x - at.middle.x}px ${at.thumb.y - at.middle.y}px` : '';
    for (const el of buttons) {
      const aim = presser.held.findLast((f) => f.button === el.dataset.key)?.aim;
      el.classList.toggle('is-down', aim !== undefined);
      const turn = aim && (aim.x || aim.y) ? (Math.round(Math.atan2(aim.x, aim.y) / (Math.PI / 2)) * 90 + 360) % 360 : null;
      el.querySelectorAll('i').forEach((arrow, i) => arrow.classList.toggle('is-aimed', TURNS[i] === turn));
    }
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(tick);
    }
  }

  // ---------- The left half ----------
  let thumb: number | null = null;
  stick.addEventListener('pointerdown', (e) => {
    if (thumb !== null) return;
    stick.setPointerCapture(e.pointerId);
    thumb = e.pointerId;
    mover.down(e.clientX, e.clientY, e.timeStamp);
    show();
  });
  stick.addEventListener('pointermove', (e) => {
    if (thumb !== e.pointerId) return;
    // Between two frames there may have been several. A small circle needs them all.
    const all = e.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e]) mover.move(p.clientX, p.clientY, p.timeStamp);
    show();
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    stick.addEventListener(end, (e) => {
      if (thumb !== e.pointerId) return;
      thumb = null;
      mover.lift(e.timeStamp);
      show();
    });

  // ---------- The right half ----------
  /** The one under the thumb, or the closest: the gaps and edges belong to somebody. */
  function under(e: PointerEvent): Button {
    const off = (el: HTMLElement) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return Math.hypot((e.clientX - left - width / 2) / width, (e.clientY - top - height / 2) / height);
    };
    return buttons.reduce((a, b) => (off(b) < off(a) ? b : a)).dataset.key as Button;
  }
  keys.addEventListener('pointerdown', (e) => {
    keys.setPointerCapture(e.pointerId);
    presser.down(e.pointerId, under(e), e.clientX, e.clientY, e.timeStamp);
    show();
  });
  keys.addEventListener('pointermove', (e) => {
    presser.move(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    show();
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    keys.addEventListener(end, (e) => {
      presser.lift(e.pointerId, e.timeStamp);
      show();
    });

  // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
  into.addEventListener('touchstart', (e) => (e.target as Element).closest('.stick, .keys') && e.preventDefault(), { passive: false });
  into.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    release: () => {
      const now = performance.now();
      thumb = null;
      mover.drop(now);
      presser.drop(now);
      show();
    },
  };
}
