/** How the lanes share the screen. Pure. */

/** Pixels per metre, one metre from the eye: what a view this size can show of a lane without cutting it off. */
export const zoomFor = (w: number, h: number) => Math.min(h * 2.05, w * 2.3);

export interface Grid {
  cols: number;
  rows: number;
}

/** The rows and columns that draw the lanes largest. When it makes no difference, the fewest empty places. */
export function gridFor(lanes: number, w: number, h: number): Grid {
  const options = Array.from({ length: lanes }, (_, i) => ({ cols: i + 1, rows: Math.ceil(lanes / (i + 1)) }));
  const zoom = ({ cols, rows }: Grid) => Math.round(zoomFor(w / cols, h / rows));
  return options.sort((a, b) => zoom(b) - zoom(a) || a.cols * a.rows - b.cols * b.rows || a.rows - b.rows)[0]!;
}

/** Which frames fit on a score sheet, keeping the one being bowled in sight. */
export function framesShown(frames: number, current: number, room: number): { from: number; to: number } {
  const count = Math.max(1, Math.min(frames, room));
  const from = Math.min(Math.max(0, current - count + 2), frames - count);
  return { from, to: from + count };
}
