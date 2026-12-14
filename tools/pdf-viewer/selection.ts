/**
 * Multi-select model matching desktop file managers:
 *   click            → select only that item
 *   ⌘/Ctrl + click   → toggle that item
 *   Shift + click    → select range from the anchor (replaces selection)
 *   ⌘/Ctrl + Shift   → add range from the anchor to the existing selection
 * Pure and immutable so it's trivial to test.
 */
export interface Selection {
  readonly selected: ReadonlySet<number>;
  /** Last item clicked without Shift; ranges extend from here. */
  readonly anchor: number | null;
}

export interface ClickModifiers {
  toggle?: boolean; // metaKey || ctrlKey
  range?: boolean; // shiftKey
}

export const emptySelection: Selection = { selected: new Set(), anchor: null };

function span(a: number, b: number): number[] {
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

export function click(sel: Selection, item: number, mods: ClickModifiers = {}): Selection {
  if (mods.range && sel.anchor !== null) {
    const range = span(sel.anchor, item);
    const selected = mods.toggle ? new Set([...sel.selected, ...range]) : new Set(range);
    return { selected, anchor: sel.anchor };
  }
  if (mods.toggle) {
    const selected = new Set(sel.selected);
    if (selected.has(item)) selected.delete(item);
    else selected.add(item);
    return { selected, anchor: item };
  }
  return { selected: new Set([item]), anchor: item };
}

export function selectAll(items: Iterable<number>): Selection {
  const selected = new Set(items);
  return { selected, anchor: selected.size ? Math.min(...selected) : null };
}

export function sortedSelection(sel: Selection): number[] {
  return [...sel.selected].sort((a, b) => a - b);
}
