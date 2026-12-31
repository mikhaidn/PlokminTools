/** Where the buttons are on glass. Pure: numbers and names, so that they can be drawn small as well, to choose from. */
import type { Button } from './rules.ts';

export type LayoutId = 'arc' | 'rows' | 'shoulders' | 'classic';
export interface Key {
  button: Button;
  label: string;
  /** Its middle: how far in from the side it is on, and up from the bottom. Measured in `--u`, about a fingertip. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Which edge `x` counts from. The right one, unless it says so. */
  side?: 'left';
  round?: true;
}
export interface Layout {
  name: string;
  about: string;
  keys: readonly Key[];
  /** Whether a swipe up with the left thumb is a jump. With a button for it, up is only up. */
  leaps: boolean;
  /** Whether Hit, swiped, is a heavy hit. With a button for those, it is a lighter one. */
  heavySwipe: boolean;
}

const round = (button: Button, label: string, x: number, y: number, size: number): Key => ({ button, label, x, y, w: size, h: size, round: true });
const box = (button: Button, label: string, x: number, y: number, w: number, h: number): Key => ({ button, label, x, y, w, h });
const MODERN = { leaps: false, heavySwipe: true } as const;

/** No row is wider than half of a phone held upright: 4.3. */
export const LAYOUTS: Record<LayoutId, Layout> = {
  arc: {
    name: 'Arc', about: 'Hit under the thumb, and the rest around it. Special, Jump and Hit are one roll of the thumb.', ...MODERN,
    keys: [round('hit', 'Hit', 1.2, 1.2, 2.1), round('special', 'Special', 3.25, 0.98, 1.65), round('jump', 'Jump', 2.88, 2.68, 1.65), round('grab', 'Grab', 1.08, 3.08, 1.45), round('shield', 'Shield', 2.35, 4.2, 1.35)],
  },
  rows: {
    name: 'Rows', about: 'Large and without gaps, to find without looking. For when your eyes are on the TV.', ...MODERN,
    keys: [box('special', 'Special', 3.5, 1.3, 1.32, 2.4), box('jump', 'Jump', 2.12, 1.3, 1.32, 2.4), box('hit', 'Hit', 0.74, 1.3, 1.32, 2.4), box('shield', 'Shield', 3.15, 3.45, 2.02, 1.7), box('grab', 'Grab', 1.09, 3.45, 2.02, 1.7)],
  },
  shoulders: {
    name: 'Shoulders', about: 'Shield and Grab at the top on either side, as on a controller. Shield with one hand, jump with the other.', ...MODERN,
    keys: [{ ...box('shield', 'Shield', 1.25, 4.36, 2.3, 1.2), side: 'left' }, box('grab', 'Grab', 1.25, 4.36, 2.3, 1.2), round('hit', 'Hit', 1.2, 1.2, 2.1), round('special', 'Special', 3.25, 0.98, 1.65), round('jump', 'Jump', 2.88, 2.68, 1.65)],
  },
  classic: {
    name: 'Classic', about: 'The first one: four buttons with Heavy, and jumps on the left thumb.', leaps: true, heavySwipe: false,
    keys: [box('shield', 'Shield', 3.2, 3.42, 2, 2.1), box('heavy', 'Heavy', 1.08, 3.42, 2, 2.1), box('special', 'Special', 3.2, 1.2, 2, 2.1), box('hit', 'Hit', 1.08, 1.2, 2, 2.1)],
  },
};
export const LAYOUT_IDS = Object.keys(LAYOUTS) as LayoutId[];
export const isLayout = (v: unknown): v is LayoutId => LAYOUT_IDS.includes(v as LayoutId);
export const nextLayout = (id: LayoutId): LayoutId => LAYOUT_IDS[(LAYOUT_IDS.indexOf(id) + 1) % LAYOUT_IDS.length]!;
/** How high all of them reach, in the same measure. */
export const TALL = 5;

/** These can be swiped, and mean something else each way. */
export const SWIPED: ReadonlySet<Button> = new Set<Button>(['hit', 'special', 'heavy', 'shield']);
