/** Two thumbs on glass: a stick that starts wherever the left one lands, and five buttons for the right one. On a phone's own page, or over the fight itself. */
import { h } from '../../src/shared/dom.ts';
import { bit, REST, samePad, type Button, type Pad } from './rules.ts';

/** How far the thumb goes for all the way, in CSS pixels. */
const REACH = 46;
/** A thumb this much further out than a button's edge still means that button. */
const NEAR = 1.45;
const LABELS: readonly (readonly [Button, string])[] = [['hit', 'Hit'], ['heavy', 'Heavy'], ['special', 'Special'], ['jump', 'Jump'], ['shield', 'Shield']];

export interface Thumbs {
  /** Lets go of everything. */
  release(): void;
}

export function mountThumbs(into: HTMLElement, changed: (pad: Pad, at: number) => void): Thumbs {
  const knob = h('i', { className: 'knob' });
  const ring = h('div', { className: 'ring' }, knob);
  const stick = h('div', { className: 'stick', ariaHidden: 'true' }, ring);
  const buttons = LABELS.map(([name, label]) => h('span', { className: 'key', dataset: { key: name } }, label));
  const keys = h('div', { className: 'keys', ariaHidden: 'true' }, ...buttons);
  into.append(stick, keys);

  let pad = REST;
  let thumb: { id: number; x: number; y: number } | null = null;
  const pressing = new Map<number, Button | null>();

  function tell(change: Partial<Pad>, at: number): void {
    const next = { ...pad, ...change };
    if (samePad(next, pad)) return;
    pad = next;
    changed(pad, at);
  }

  // ---------- The stick ----------
  const centre = (x: number, y: number) => {
    const box = stick.getBoundingClientRect();
    ring.style.translate = `${x - box.left}px ${y - box.top}px`;
  };
  stick.addEventListener('pointerdown', (e) => {
    if (thumb) return;
    stick.setPointerCapture(e.pointerId);
    thumb = { id: e.pointerId, x: e.clientX, y: e.clientY };
    stick.classList.add('is-held');
    centre(e.clientX, e.clientY);
  });
  stick.addEventListener('pointermove', (e) => {
    if (thumb?.id !== e.pointerId) return;
    let [dx, dy] = [e.clientX - thumb.x, e.clientY - thumb.y];
    const far = Math.hypot(dx, dy);
    if (far > REACH) {
      // The middle comes along, so turning round never takes more than one thumb's width.
      thumb.x = e.clientX - (dx * REACH) / far;
      thumb.y = e.clientY - (dy * REACH) / far;
      [dx, dy] = [e.clientX - thumb.x, e.clientY - thumb.y];
      centre(thumb.x, thumb.y);
    }
    knob.style.translate = `${dx}px ${dy}px`;
    const step = (v: number) => Math.round((v / REACH) * 20) / 20 || 0;
    tell({ x: step(dx), y: step(-dy) }, e.timeStamp);
  });
  const letGo = (at: number) => {
    thumb = null;
    stick.classList.remove('is-held');
    ring.style.translate = knob.style.translate = '';
    tell({ x: 0, y: 0 }, at);
  };
  for (const end of ['pointerup', 'pointercancel'] as const) stick.addEventListener(end, (e) => thumb?.id === e.pointerId && letGo(e.timeStamp));

  // ---------- The buttons ----------
  /** The one under the thumb, or the closest if it is only just beside one. */
  function under(e: PointerEvent): Button | null {
    let best: Button | null = null;
    let least = NEAR;
    for (const el of buttons) {
      const { left, top, width, height } = el.getBoundingClientRect();
      const off = Math.hypot(e.clientX - left - width / 2, e.clientY - top - height / 2) / (width / 2);
      if (off < least) [least, best] = [off, el.dataset.key as Button];
    }
    return best;
  }
  const press = (at: number) => {
    const down = new Set(pressing.values());
    for (const el of buttons) el.classList.toggle('is-down', down.has(el.dataset.key as Button));
    tell({ b: LABELS.reduce((sum, [name]) => sum | (down.has(name) ? bit(name) : 0), 0) }, at);
  };
  keys.addEventListener('pointerdown', (e) => {
    keys.setPointerCapture(e.pointerId);
    pressing.set(e.pointerId, under(e));
    press(e.timeStamp);
  });
  // Thumbs slide from one button to the next without lifting.
  keys.addEventListener('pointermove', (e) => {
    if (!pressing.has(e.pointerId)) return;
    const now = under(e);
    if (now === null || now === pressing.get(e.pointerId)) return;
    pressing.set(e.pointerId, now);
    press(e.timeStamp);
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    keys.addEventListener(end, (e) => {
      if (pressing.delete(e.pointerId)) press(e.timeStamp);
    });

  // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
  into.addEventListener('touchstart', (e) => (e.target as Element).closest('.stick, .keys') && e.preventDefault(), { passive: false });
  into.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    release: () => {
      pressing.clear();
      letGo(performance.now());
      press(performance.now());
    },
  };
}
