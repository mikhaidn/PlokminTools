/** Shows two people their sides: a small map of where they stand, and an arrow for whoever comes too close to the line. */
import { h } from '../shared/dom.ts';
import type { Body } from './body.ts';
import { Sides, type Side } from './sides.ts';

export interface SideGuide {
  /** Call this with everybody by place, with every picture. Only shows something while two are playing, and then has each one's side. */
  see(playing: boolean, found: readonly (Body | null)[], at: number, width: number): readonly Side[];
}

const WORDS = { left: 'A step to your left', right: 'A step to your right' } as const;
const OVER = 'Back to your side';
const ARROWS = { left: '←', right: '→' } as const;

export function sideGuide(into: HTMLElement): SideGuide {
  const dots = [1, 2].map((n) => h('i', { dataset: { player: String(n) } }));
  const nudges = [1, 2].map((n) => h('p', { className: 'side-nudge', role: 'status', hidden: true, dataset: { player: String(n) } }));
  const all = h('div', { className: 'side-guide' }, h('div', { className: 'side-map', ariaHidden: 'true' }, ...dots), ...nudges);
  let sides: Sides | null = null;
  return {
    see(playing, found, at, width) {
      if (!playing || found.length !== 2) {
        all.remove();
        sides = null;
        return [];
      }
      if (!sides) into.append(all);
      const now = (sides ??= new Sides()).see(found, at, width);
      now.forEach(({ step, over, x }, n) => {
        const [dot, nudge] = [dots[n]!, nudges[n]!];
        dot.hidden = x === null;
        if (x !== null) dot.style.left = `${50 + 46 * x}%`;
        dot.classList.toggle('is-close', step !== null);
        nudge.hidden = step === null;
        if (!step) return;
        const words = over ? OVER : WORDS[step];
        if (nudge.dataset.step === step && nudge.lastChild?.textContent === words) return;
        nudge.dataset.step = step;
        nudge.classList.toggle('is-over', over);
        nudge.replaceChildren(h('b', { ariaHidden: 'true' }, ARROWS[step]), words);
      });
      return now;
    },
  };
}
