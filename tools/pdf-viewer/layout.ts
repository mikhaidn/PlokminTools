/** Pane-grid and page-grid math. Pure so it can be unit-tested. */

/** 0 = auto: every pane in one row ("side by side"). */
export type GridSetting = number;
/** Upper limit for both pane columns and pages per row. */
export const MAX_COLS = 15;

/** How many grid columns to actually use for `paneCount` panes. */
export function gridColumns(setting: GridSetting, paneCount: number): number {
  const n = Math.max(1, paneCount);
  return setting <= 0 ? n : Math.min(setting, n);
}

/** Parses user input like "3", "auto", "stacked". Returns null if invalid. */
export function parseGridSetting(input: string): GridSetting | null {
  const s = input.trim().toLowerCase();
  if (s === 'auto' || s === 'side' || s === '0') return 0;
  if (s === 'stack' || s === 'stacked' || s === 'rows') return 1;
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= MAX_COLS ? n : null;
}

export function describeGrid(setting: GridSetting): string {
  if (setting <= 0) return 'Auto';
  return setting === 1 ? '1 · stacked' : `${setting} columns`;
}

/**
 * CSS width of one page when `cols` pages share a row inside `innerWidth`,
 * separated by `gap`, then scaled by `zoom`.
 */
export function pageWidth(innerWidth: number, cols: number, gap: number, zoom: number): number {
  const c = Math.max(1, cols);
  const fit = (innerWidth - gap * (c - 1)) / c;
  return Math.max(20, Math.floor(fit * zoom));
}

/** Gap between pages: roomy for a few per row, tight for contact-sheet layouts. */
export function pageGap(cols: number): number {
  return cols > 4 ? 6 : 16;
}

export type ZoomArg = { kind: 'step'; dir: 1 | -1 } | { kind: 'set'; value: number };

/** "in" | "out" | "fit" | "150%" | "1.5" → a zoom action. Throws on anything else. */
export function parseZoom(input: string): ZoomArg {
  const s = input.trim().toLowerCase();
  if (s === 'in' || s === '+') return { kind: 'step', dir: 1 };
  if (s === 'out' || s === '-') return { kind: 'step', dir: -1 };
  if (s === 'fit' || s === 'reset') return { kind: 'set', value: 1 };
  const m = /^(\d+(?:\.\d+)?)(%?)$/.exec(s);
  if (m) {
    const n = Number(m[1]);
    const value = m[2] || n > 8 ? n / 100 : n; // "150" means 150%, "1.5" means 1.5×
    if (value >= 0.25 && value <= 4) return { kind: 'set', value };
  }
  throw new Error('Zoom is in, out, fit, or 25%–400%');
}
