/** Shapes that things can touch, and a quick way to ask which are close. */
export type Stuff = 'turf' | 'rock' | 'wood' | 'snow' | 'ice';
export type P = readonly [x: number, y: number];

/** Corners go around anticlockwise, so what is outside is to the right of every edge. */
export interface Shape {
  stuff: Stuff;
  points: readonly P[];
}

interface Edge {
  ax: number;
  ay: number;
  /** Along it, and its length. */
  dx: number;
  dy: number;
  long: number;
  stuff: Stuff;
}

export interface Ground {
  shapes: readonly Shape[];
  edges: readonly Edge[];
  cells: ReadonlyMap<number, readonly number[]>;
}

const CELL = 1.5;
/** Nothing asks further away than this. */
const FAR = 0.8;
const cellOf = (x: number, y: number) => Math.floor(x / CELL) * 4096 + Math.floor(y / CELL);

export function area(points: readonly P[]): number {
  return points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    return sum + (x * ny - nx * y) / 2;
  }, 0);
}

export function groundOf(shapes: readonly Shape[]): Ground {
  const edges: Edge[] = [];
  const cells = new Map<number, number[]>();
  const right = shapes.map((s) => (area(s.points) < 0 ? { ...s, points: [...s.points].reverse() } : s));
  for (const { stuff, points } of right) {
    points.forEach(([ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length]!;
      const long = Math.hypot(bx - ax, by - ay);
      if (!long) return;
      const id = edges.push({ ax, ay, dx: (bx - ax) / long, dy: (by - ay) / long, long, stuff }) - 1;
      const seen = new Set<number>();
      for (let along = 0; ; along = Math.min(long, along + CELL / 4)) {
        const [x, y] = [ax + ((bx - ax) * along) / long, ay + ((by - ay) * along) / long];
        for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) seen.add(cellOf(x + i * FAR, y + j * FAR));
        if (along >= long) break;
      }
      for (const cell of seen) cells.set(cell, [...(cells.get(cell) ?? []), id]);
    });
  }
  return { shapes: right, edges, cells };
}

/** Calls back for each edge closer than `look`: which, the way out from it, and how far off it is (less than 0 is inside). */
export function near(g: Ground, x: number, y: number, look: number, found: (id: number, nx: number, ny: number, away: number, stuff: Stuff) => void): void {
  for (const id of g.cells.get(cellOf(x, y)) ?? []) {
    const e = g.edges[id]!;
    const [rx, ry] = [x - e.ax, y - e.ay];
    const along = rx * e.dx + ry * e.dy;
    const out = rx * e.dy - ry * e.dx;
    if (along >= 0 && along <= e.long) {
      if (out < look && out > -0.3) found(id, e.dy, -e.dx, out, e.stuff);
      continue;
    }
    // Past an end of it. From behind, the next edge sees it better.
    if (out < 0) continue;
    const past = along < 0 ? along : along - e.long;
    const away = Math.hypot(past, out);
    if (away < look && away > 0) found(id, (past * e.dx + out * e.dy) / away, (past * e.dy - out * e.dx) / away, away, e.stuff);
  }
}
