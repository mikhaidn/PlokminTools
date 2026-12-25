/** A reel to wind with a finger, on the phone or on a screen that is played by touch. */
import { h } from '../../src/shared/dom.ts';
import { Crank } from './rod.ts';
import { feel } from './sound.ts';

/** Often enough to look smooth, and few enough messages for eight phones. */
const REPORT_MS = 70;
const CLICKS = 10;

export interface Reel {
  /** The handle goes back to the top, for the next time it's needed. */
  letGo(): void;
}

/** `wound` hears how many turns it went, 0 to 1, a few times a second while it goes round. */
export function makeReel(dial: HTMLElement, on: { wanted(): boolean; wound(turns: number): void }): Reel {
  const spool = h('div', { className: 'reel-spool' }, h('i'), h('i'), h('i'), h('i'), h('i'), h('i'));
  const arm = h('div', { className: 'reel-arm' }, h('b', { className: 'reel-knob' }));
  dial.replaceChildren(h('div', { className: 'reel-face' }, spool, arm));

  const crank = new Crank();
  let finger: number | null = null;
  let angle = -Math.PI / 2;
  let clicked = 0;
  const show = () => {
    arm.style.rotate = `${angle}rad`;
    spool.style.rotate = `${angle * 2}rad`;
  };
  function letGo(): void {
    finger = null;
    crank.lift();
    crank.take();
    dial.classList.remove('is-turning');
  }

  function follow(e: PointerEvent): void {
    const { left, top, width, height } = dial.getBoundingClientRect();
    const [x, y] = [(e.clientX - left) / width - 0.5, (e.clientY - top) / height - 0.5];
    const by = crank.move(x * 2, y * 2);
    if (Math.hypot(x, y) > 0.08) angle = Math.atan2(y, x);
    show();
    clicked += Math.abs(by);
    if (clicked < (2 * Math.PI) / CLICKS) return;
    clicked = 0;
    feel('click');
  }

  dial.addEventListener('pointerdown', (e) => {
    if (!on.wanted()) return;
    // Otherwise the pad around it takes this finger for a swipe.
    e.stopPropagation();
    finger = e.pointerId;
    crank.lift();
    dial.setPointerCapture(e.pointerId);
    dial.classList.add('is-turning');
    follow(e);
  });
  dial.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    for (const each of e.getCoalescedEvents?.() ?? []) follow(each);
    follow(e);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== finger) return;
    const turns = crank.take();
    if (turns > 0.01 && on.wanted()) on.wound(turns);
    letGo();
  };
  dial.addEventListener('pointerup', end);
  dial.addEventListener('pointercancel', end);
  setInterval(() => {
    if (finger === null) return;
    const turns = crank.take();
    if (turns > 0.01 && on.wanted()) on.wound(turns);
  }, REPORT_MS);

  show();
  return { letGo };
}
