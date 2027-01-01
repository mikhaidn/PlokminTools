/** The page that everybody stands on: comic panels with gutters between them. Whoever ends up in a gutter or off the page is out. Pure. */
export interface Spot {
  x: number;
  y: number;
}
/** Corners in order, and always convex. */
export type Panel = readonly Spot[];
export type Paper = readonly Panel[];

/** The page goes from -HALF to HALF, both ways. */
export const HALF = 10;
/** How much of every edge is gone after so many beats. The first ones are for getting to know each other. */
const TORN = [0, 0.3, 0.9, 1.7, 2.7, 3.9, 5.1, 6.3, 7.3, 8.2, 9];
/** Somebody is off once the middle of them is this far over the edge. */
export const OVER = 0.45;

const box = (x0: number, y0: number, x1: number, y1: number): Panel => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const shape = (...at: number[]): Panel => Array.from({ length: at.length / 2 }, (_, i) => ({ x: at[i * 2]!, y: at[i * 2 + 1]! }));

export interface Layout {
  id: string;
  name: string;
  panels: Paper;
  /** With fewer people than this they would hide from each other on panels of their own. */
  fewest: number;
}

/** What a comic page can look like. The first is the one that people learn on. */
export const LAYOUTS: readonly Layout[] = [
  { id: 'splash', name: 'Splash page', fewest: 1, panels: [box(-10, -10, 10, 10)] },
  { id: 'slash', name: 'The slash', fewest: 3, panels: [shape(-10, -10, 10, -10, 10, -3.4, -10, 2.4), shape(-10, 4, 10, -1.8, 10, 10, -10, 10)] },
  { id: 'strip', name: 'The strip', fewest: 3, panels: [shape(-10, -10, -3.2, -10, -4.6, 10, -10, 10), shape(-1.8, -10, 4.6, -10, 3.2, 10, -3.2, 10), shape(6, -10, 10, -10, 10, 10, 4.6, 10)] },
  { id: 'cliffhanger', name: 'Cliffhanger', fewest: 3, panels: [shape(-10, -10, 10, -10, 10, 1.2, -10, -1.4), shape(-10, 0.2, -0.6, 1.4, -1.6, 10, -10, 10), shape(1, 1.6, 10, 2.8, 10, 10, 0, 10)] },
  { id: 'burst', name: 'The burst', fewest: 1, panels: [shape(-4.2, -10, 4.2, -10, 10, -4.2, 10, 4.2, 4.2, 10, -4.2, 10, -10, 4.2, -10, -4.2)] },
  { id: 'four', name: 'Four panels', fewest: 3, panels: [box(-10, -10, -0.8, -0.8), box(0.8, -10, 10, -0.8), box(-10, 0.8, -0.8, 10), box(0.8, 0.8, 10, 10)] },
];
export const layoutBy = (id: string): Layout => LAYOUTS.find((l) => l.id === id) ?? LAYOUTS[0]!;

/** How far a place is inside an edge: negative is outside. */
function inside(panel: Panel, x: number, y: number): number {
  let least = Infinity;
  for (let i = 0; i < panel.length; i++) {
    const [a, b] = [panel[i]!, panel[(i + 1) % panel.length]!];
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    least = Math.min(least, ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / long);
  }
  return least;
}
/** How far somebody is from the nearest edge, on whichever panel they are. Negative is off. */
export function room(paper: Paper, x: number, y: number): number {
  let most = -Infinity;
  for (const panel of paper) most = Math.max(most, inside(panel, x, y));
  return most;
}

/** Which panel a place is on, or the closest one. */
export function panelAt(paper: Paper, x: number, y: number): number {
  let best = 0;
  for (let i = 1; i < paper.length; i++) if (inside(paper[i]!, x, y) > inside(paper[best]!, x, y)) best = i;
  return best;
}

/** The closest place on a panel, at least `margin` from its edges. */
export function keepOn(panel: Panel, x: number, y: number, margin: number): Spot {
  if (inside(panel, x, y) >= margin) return { x, y };
  const small = tear([panel], margin)[0];
  if (!small) return middle(panel);
  if (inside(small, x, y) >= 0) return { x, y };
  let best: Spot = small[0]!;
  let least = Infinity;
  for (let i = 0; i < small.length; i++) {
    const [a, b] = [small[i]!, small[(i + 1) % small.length]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const part = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const at = { x: a.x + dx * part, y: a.y + dy * part };
    const far = Math.hypot(x - at.x, y - at.y);
    if (far < least) [best, least] = [at, far];
  }
  return best;
}
/** The closest place on any of them. */
export function keepAnywhere(paper: Paper, x: number, y: number, margin: number): Spot {
  return keepOn(paper[panelAt(paper, x, y)]!, x, y, margin);
}

export function middle(panel: Panel): Spot {
  return { x: panel.reduce((sum, p) => sum + p.x, 0) / panel.length, y: panel.reduce((sum, p) => sum + p.y, 0) / panel.length };
}

/** Takes this much off every edge. Panels with nothing left are gone. */
export function tear(paper: Paper, by: number): Paper {
  if (!by) return paper;
  return paper.flatMap((panel) => {
    let left: Spot[] = [...panel];
    for (let i = 0; i < panel.length && left.length; i++) {
      const [a, b] = [panel[i]!, panel[(i + 1) % panel.length]!];
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      const over = (p: Spot) => ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / long - by;
      const cut: Spot[] = [];
      for (let j = 0; j < left.length; j++) {
        const [p, q] = [left[j]!, left[(j + 1) % left.length]!];
        const [u, v] = [over(p), over(q)];
        if (u >= 0) cut.push(p);
        if (u * v < 0) cut.push({ x: p.x + ((q.x - p.x) * u) / (u - v), y: p.y + ((q.y - p.y) * u) / (u - v) });
      }
      left = cut;
    }
    return left.length > 2 ? [left] : [];
  });
}

/** What is left of a page in its nth beat, counting from 0. Something always is. */
export function paperIn(layout: Layout, beat: number, players: number): Paper {
  // Two would never find each other on a whole page.
  const ahead = players <= 2 ? 3 : players <= 4 ? 1 : 0;
  for (let n = Math.min(beat + ahead, TORN.length - 1); n > 0; n--) {
    const left = tear(layout.panels, TORN[n]! * (layout.panels.length > 1 ? 0.55 : 1)).filter((p) => inside(p, middle(p).x, middle(p).y) > 0.7);
    if (left.length) return left;
  }
  return layout.panels;
}

/** Where everybody starts: in a ring, the same distance apart, and on the page. */
export function starts(layout: Layout, players: number, turn = 0): Spot[] {
  const r = players <= 2 ? 5.6 : players <= 4 ? 6.6 : 7.4;
  return Array.from({ length: players }, (_, i) => {
    const a = ((i + turn) / players) * Math.PI * 2 - Math.PI * (players === 2 ? 1 : 0.75);
    return keepAnywhere(layout.panels, r * Math.cos(a), r * Math.sin(a), 1.4);
  });
}

/** How far it goes from the middle of the page. */
export const reachOf = (paper: Paper): number => Math.max(...paper.flatMap((panel) => panel.flatMap((p) => [Math.abs(p.x), Math.abs(p.y)])));
