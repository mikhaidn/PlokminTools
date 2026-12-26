/** Two thumbs on glass: the left half moves the feet, the right half is the blade. On a phone's own page, or under the play itself. */
import { h } from '../../src/shared/dom.ts';
import { BladeThumb, FeetThumb, type Tell } from './gestures.ts';
import { clamp, HANDS, HIGH, LOW, MID, REST, samePad, type Guard } from './rules.ts';

const HEIGHTS: readonly (readonly [Guard, string])[] = [[HIGH, 'High'], [MID, 'Middle'], [LOW, 'Low']];

export interface Thumbs {
  /** Lets go of everything. */
  release(): void;
  /** How the blade is held on the stage, for as long as no thumb says otherwise. */
  show(guard: Guard, armed: boolean): void;
}

export function mountThumbs(into: HTMLElement, changed: Tell): Thumbs {
  const arrow = (way: string) => h('i', { className: 'arrow', dataset: { way } });
  const cross = h('div', { className: 'cross' }, ...['left', 'right', 'up', 'down'].map(arrow));
  const feet = h('div', { className: 'feet', ariaHidden: 'true' }, cross, h('p', {}, 'Slide a little to walk, further to run. Swipe up to jump, down to duck and crawl.'));
  const rows = HEIGHTS.map(([guard, name]) => h('span', { className: 'height', dataset: { guard: String(guard) } }, h('b', {}, name), h('i', { className: 'foil' })));
  const throws = h('span', { className: 'toss' }, '');
  const hint = h('p', {}, '');
  const blade = h('div', { className: 'blade', ariaHidden: 'true' }, ...rows, throws, hint);
  into.append(feet, blade);

  const pads = HANDS.map(() => REST);
  const tell: Tell = (hand, pad, at) => {
    if (samePad(pads[hand]!, pad)) return;
    pads[hand] = pad;
    changed(hand, pad, at);
  };
  const walker = new FeetThumb(tell);
  const fencer = new BladeThumb(tell);

  let ticking = false;
  function tick(): void {
    const now = performance.now();
    walker.wait(now);
    fencer.wait(now);
    ticking = walker.busy || fencer.busy;
    if (ticking) requestAnimationFrame(tick);
  }
  function lit(guard: Guard): void {
    for (const row of rows) row.classList.toggle('is-held', row.dataset.guard === String(guard));
  }
  function draw(): void {
    const { at } = walker;
    feet.classList.toggle('is-held', at !== null);
    const box = feet.getBoundingClientRect();
    cross.style.translate = at ? `${at.x - box.left}px ${at.y - box.top}px` : '';
    cross.dataset.going = [at && at.pace > 0 && 'right', at && at.pace < 0 && 'left', at && Math.abs(at.pace) === 1 && 'fast', at?.ducking && 'down'].filter(Boolean).join(' ');
    lit(fencer.guard);
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(tick);
    }
  }

  let foot: number | null = null;
  feet.addEventListener('pointerdown', (e) => {
    if (foot !== null) return;
    feet.setPointerCapture(e.pointerId);
    foot = e.pointerId;
    walker.down(e.clientX, e.clientY, e.timeStamp);
    draw();
  });
  feet.addEventListener('pointermove', (e) => {
    if (foot !== e.pointerId) return;
    walker.move(e.clientX, e.clientY, e.timeStamp);
    draw();
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    feet.addEventListener(end, (e) => {
      if (foot !== e.pointerId) return;
      foot = null;
      walker.lift(e.timeStamp);
      draw();
    });

  const high = (e: PointerEvent) => {
    const { top } = rows[0]!.getBoundingClientRect();
    const { bottom } = rows.at(-1)!.getBoundingClientRect();
    return clamp((e.clientY - top) / Math.max(1, bottom - top));
  };
  blade.addEventListener('pointerdown', (e) => {
    if (throws.contains(e.target as Node)) {
      fencer.toss(e.timeStamp);
      return draw();
    }
    blade.setPointerCapture(e.pointerId);
    fencer.down(e.pointerId, e.clientX, e.clientY, high(e), e.timeStamp);
    draw();
  });
  blade.addEventListener('pointermove', (e) => {
    fencer.move(e.pointerId, e.clientX, e.clientY, high(e), e.timeStamp);
    draw();
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    blade.addEventListener(end, (e) => {
      fencer.lift(e.pointerId, e.timeStamp);
      draw();
    });

  // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
  into.addEventListener('touchstart', (e) => (e.target as Element).closest('.feet, .blade') && e.preventDefault(), { passive: false });
  into.addEventListener('contextmenu', (e) => e.preventDefault());

  let shown = '';
  const thumbs: Thumbs = {
    release: () => {
      const now = performance.now();
      foot = null;
      walker.drop(now);
      fencer.drop(now);
      draw();
    },
    show: (guard, armed) => {
      if (!fencer.held && fencer.guard !== guard) {
        fencer.guard = guard;
        lit(guard);
      }
      if (shown === String(armed)) return;
      shown = String(armed);
      blade.classList.toggle('is-bare', !armed);
      throws.textContent = armed ? 'Throw' : 'No sword!';
      hint.textContent = armed ? 'Tap a height to lunge there.' : 'Walk over a sword to pick it up. Tap to shove.';
    },
  };
  lit(fencer.guard);
  thumbs.show(fencer.guard, true);
  return thumbs;
}
