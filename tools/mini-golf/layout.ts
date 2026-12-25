/** How everybody's own view shares the screen when all play at once. Pure. */
export interface Grid {
  cols: number;
  rows: number;
}

/** The rows and columns whose views come closest to a comfortable shape, a little wider than tall, with few empty places. */
export function gridFor(views: number, w: number, h: number): Grid {
  const options = Array.from({ length: views }, (_, i) => ({ cols: i + 1, rows: Math.ceil(views / (i + 1)) }));
  const cost = ({ cols, rows }: Grid) => Math.abs(Math.log(w / cols / (h / rows) / 1.25)) + (cols * rows - views) * 0.25;
  return options.sort((a, b) => cost(a) - cost(b))[0]!;
}
