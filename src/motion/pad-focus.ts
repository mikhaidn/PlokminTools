/** Getting around a page with a gamepad: the cross goes from button to button, and A presses. */
import { Steps, type PadMoment, type Way } from './gamepad.ts';

interface Spot {
  x: number;
  y: number;
}
const CONTROLS = 'button, a[href], input, select';
/** Where to begin, best first. */
const FIRST = ['.is-main, .btn-primary, .big-button', CONTROLS];

const middle = (el: Element): Spot => {
  const { left, top, width, height } = el.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
};

/** The place nearest to `from` in a direction. What lies aside counts double, and what lies mostly aside isn't that way. Pure. */
export function nearest(from: Spot, spots: readonly Spot[], way: Way): number | null {
  let best: number | null = null;
  let least = Infinity;
  spots.forEach(({ x, y }, i) => {
    const [dx, dy] = [x - from.x, y - from.y];
    const [ahead, aside] = way === 'left' ? [-dx, dy] : way === 'right' ? [dx, dy] : way === 'up' ? [-dy, dx] : [dy, dx];
    const cost = ahead + 2 * Math.abs(aside);
    if (ahead < 4 || Math.abs(aside) > 2 * ahead || cost >= least) return;
    [best, least] = [i, cost];
  });
  return best;
}

/** `root` is the part of the page to stay in. */
export class PadFocus {
  private readonly steps = new Steps();
  private at: HTMLElement | null = null;
  /** Lists are drawn again while somebody is in them, so the place is remembered as well. */
  private spot: Spot | null = null;

  constructor(private readonly root: () => Element | null) {}

  moment(m: PadMoment): void {
    if (this.at && !this.at.isConnected) this.findAgain(this.at);
    const way = this.steps.feed(m);
    if (way) this.go(way);
    // Browsers only tell of a gamepad once a button is pressed, so that one says "here I am".
    if (m.pressed('a') || (m.fresh && m.down.size && !this.at)) this.press();
  }

  /** Nothing is marked any more. */
  leave(): void {
    this.at?.classList.remove('pad-focus');
    this.at = this.spot = null;
  }

  /** The page has drawn its buttons again. Only the very same one is marked: "Call" where "Check" was is another matter. */
  private findAgain(old: HTMLElement): void {
    const spot = this.spot;
    const same = this.all().find((el) => el.tagName === old.tagName && el.dataset.cmd === old.dataset.cmd && el.textContent === old.textContent);
    this.leave();
    if (same) this.mark(same);
    else this.spot = spot;
  }

  private all(): HTMLElement[] {
    const found = this.root()?.querySelectorAll<HTMLElement>(CONTROLS) ?? [];
    return [...found].filter((el) => el.checkVisibility({ visibilityProperty: true }) && !(el as HTMLButtonElement).disabled && !el.closest('[inert]'));
  }

  private mark(el: HTMLElement): void {
    this.leave();
    this.at = el;
    el.classList.add('pad-focus');
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.spot = middle(el);
  }

  /** The one that is marked, if it is still there. */
  private current(all: readonly HTMLElement[]): HTMLElement | null {
    return this.at && all.includes(this.at) ? this.at : null;
  }

  private first(all: readonly HTMLElement[]): HTMLElement | undefined {
    return FIRST.flatMap((s) => all.filter((el) => el.matches(s)))[0];
  }

  private go(way: Way): void {
    const all = this.all();
    const now = this.current(all);
    if (now && (way === 'left' || way === 'right') && nudge(now, way === 'left' ? -1 : 1)) return;
    const from = now ? middle(now) : this.spot;
    const others = all.filter((el) => el !== now);
    const i = from && nearest(from, others.map(middle), way);
    const to = i === null ? (now ? undefined : this.first(all)) : others[i];
    if (to) this.mark(to);
  }

  private press(): void {
    const all = this.all();
    const now = this.current(all);
    // The first press only shows where it is, so nobody folds a hand by accident.
    if (now) now.click();
    else {
      const first = this.first(all);
      if (first) this.mark(first);
    }
  }
}

/** Sliders and lists change by going left and right. */
function nudge(el: HTMLElement, by: number): boolean {
  if (el instanceof HTMLSelectElement) {
    const to = el.selectedIndex + by;
    if (to < 0 || to >= el.options.length) return true;
    el.selectedIndex = to;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  if (!(el instanceof HTMLInputElement) || el.type !== 'range') return false;
  const [min, max] = [Number(el.min), Number(el.max)];
  el.value = String(Number(el.value) + by * Math.max(Number(el.step) || 1, (max - min) / 20));
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
