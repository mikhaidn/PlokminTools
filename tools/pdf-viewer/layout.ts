/** Pane-grid and page-grid math. Pure so it can be unit-tested. */

/** 0 = auto: every pane in one row ("side by side"). */
export type GridSetting = number;
export const MAX_COLS = 8;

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
  return Math.max(60, Math.floor(fit * zoom));
}
