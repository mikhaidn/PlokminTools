/** Two thumbs on glass: the left half is all movement, the right half is big buttons that can be swiped, laid out as chosen. On a phone's own page, or over the fight itself. */
import { h } from '../../src/shared/dom.ts';
import { HANDS, MoveThumb, PressThumb, type Tell } from './gestures.ts';
import { isLayout, LAYOUTS, SWIPED, TALL, type LayoutId } from './layouts.ts';
import { REST, samePad, type Button } from './rules.ts';

const CHOSEN = 'plokmin:topping-out:layout';
/** The one this device had last. */
export function chosenLayout(): LayoutId {
  const stored = localStorage.getItem(CHOSEN);
  return isLayout(stored) ? stored : 'arc';
}
const TURNS = [0, 90, 180, 270] as const;

export interface Thumbs {
  /** Lets go of everything. */
  release(): void;
  /** Moves the buttons, and remembers it. */
  use(layout: LayoutId): void;
}

export function mountThumbs(into: HTMLElement, changed: Tell): Thumbs {
  const knob = h('i', { className: 'knob' });
  const ring = h('div', { className: 'ring' }, knob);
  const stick = h('div', { className: 'stick', ariaHidden: 'true' }, ring);
  const keys = h('div', { className: 'keys', ariaHidden: 'true' });
  into.append(stick, keys);
  into.style.setProperty('--tall', String(TALL));
  let buttons: HTMLElement[] = [];
  /** Those among the buttons, and any that is up in the corner over the stick. */
  let [right, left]: HTMLElement[][] = [[], []];
  function lay(id: LayoutId): void {
    const { keys: all, leaps, heavySwipe } = LAYOUTS[id];
    for (const el of buttons) el.remove();
    [right, left] = [[], []];
    buttons = all.map(({ button, label, side, round: circle, ...place }) => {
      const arrows = SWIPED.has(button) ? TURNS.map((turn) => {
        const arrow = h('i');
        arrow.style.setProperty('--turn', `${turn}deg`);
        return arrow;
      }) : [];
      const el = h('span', { className: `key${circle ? ' is-round' : ''}${side ? ' is-left' : ''}`, dataset: { key: button } }, h('b', {}, label), ...arrows);
      for (const [name, v] of Object.entries(place)) el.style.setProperty(`--${name}`, String(v));
      (side ? stick : keys).append(el);
      (side ? left : right).push(el);
      return el;
    });
    into.dataset.layout = id;
    mover.leaps = leaps;
    presser.heavySwipe = heavySwipe;
  }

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
    const key = left.find((el) => el.contains(e.target as Node));
    if (key) return void press(stick, key.dataset.key as Button, e);
    if (thumb !== null) return;
    stick.setPointerCapture(e.pointerId);
    thumb = e.pointerId;
    mover.down(e.clientX, e.clientY, e.timeStamp);
    show();
  });
  stick.addEventListener('pointermove', (e) => {
    if (thumb !== e.pointerId) return drag(e);
    // Between two frames there may have been several. A quick swipe needs them all.
    const all = e.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e]) mover.move(p.clientX, p.clientY, p.timeStamp);
    show();
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    stick.addEventListener(end, (e) => {
      if (thumb !== e.pointerId) return letGo(e);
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
    return right.reduce((a, b) => (off(b) < off(a) ? b : a)).dataset.key as Button;
  }
  function press(zone: HTMLElement, button: Button, e: PointerEvent): void {
    zone.setPointerCapture(e.pointerId);
    presser.down(e.pointerId, button, e.clientX, e.clientY, e.timeStamp);
    show();
  }
  function drag(e: PointerEvent): void {
    presser.move(e.pointerId, e.clientX, e.clientY, e.timeStamp);
    show();
  }
  function letGo(e: PointerEvent): void {
    presser.lift(e.pointerId, e.timeStamp);
    show();
  }
  keys.addEventListener('pointerdown', (e) => press(keys, under(e), e));
  keys.addEventListener('pointermove', drag);
  for (const end of ['pointerup', 'pointercancel'] as const) keys.addEventListener(end, letGo);

  // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
  into.addEventListener('touchstart', (e) => (e.target as Element).closest('.stick, .keys') && e.preventDefault(), { passive: false });
  into.addEventListener('contextmenu', (e) => e.preventDefault());

  const release = () => {
    const now = performance.now();
    thumb = null;
    mover.drop(now);
    presser.drop(now);
    show();
  };
  lay(chosenLayout());
  return {
    release,
    use: (id) => {
      release();
      lay(id);
      localStorage.setItem(CHOSEN, id);
    },
  };
}
