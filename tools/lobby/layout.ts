/** Where everything is on the big screen, in units of a 1600 × 900 picture. Pure. */
import type { Way } from '../../src/motion/gamepad.ts';
import { posterSlug, type Poster } from './games.ts';
import { ahead, person, type Room } from './room.ts';

/** The posters hang right of the way in, above the people. */
const WALL = { x: 428, y: 36, width: 1116, height: 536 };
const GAP = 14;
/** Four in a row, until that would take more rows than this. */
const COLUMNS = 4;
const ROWS = 3;
/** How much wider and taller the poster in front is than the others. */
const AHEAD = 1.35;
/** People stand this far apart, so eight fit side by side. */
const ELBOW = 170;
/** The middle of the floor, and what is left of it beside the menu of a host with a gamepad, or the buttons for the mouse. */
const FLOOR = { middle: 800, width: 8 * ELBOW };
const BESIDE = { middle: 1000, width: 1120 };

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Places {
  ahead: string | null;
  worlds: Map<string, Box>;
  /** Where each person stands, and which poster they are for. */
  folk: Map<number, { x: number; at: string | null }>;
}

/** Shares `length` out in proportion, with gaps in between. */
function shareOut(shares: readonly number[], start: number, length: number): { at: number; size: number }[] {
  const unit = (length - GAP * (shares.length - 1)) / shares.reduce((sum, s) => sum + s, 0);
  let at = start;
  return shares.map((s) => {
    const place = { at, size: s * unit };
    at += place.size + GAP;
    return place;
  });
}

/** As few rows as possible, all of them full. The lower ones take what doesn't divide. */
function rowsOf<T>(list: readonly T[]): T[][] {
  const count = Math.min(ROWS, Math.ceil(list.length / COLUMNS));
  const start = (row: number) => Math.floor((row * list.length) / count);
  return Array.from({ length: count }, (_, row) => list.slice(start(row), start(row + 1)));
}

/** The poster on that side of this one. Left and right go on in the next row; up and down stop at the edge. */
export function beside(posters: readonly string[], slug: string, way: Way): string {
  const at = posters.indexOf(slug);
  if (way === 'left' || way === 'right') return posters[(at + (way === 'left' ? -1 : 1) + posters.length) % posters.length]!;
  const rows = rowsOf(posters);
  const row = rows.findIndex((r) => r.includes(slug));
  const to = rows[row + (way === 'up' ? -1 : 1)];
  if (!to) return slug;
  // How far along its row a poster hangs. Rows can differ in length.
  const along = (r: readonly string[], x: string) => (r.indexOf(x) + 0.5) / r.length;
  const from = along(rows[row]!, slug);
  return to.reduce((a, b) => (Math.abs(along(to, b) - from) < Math.abs(along(to, a) - from) ? b : a));
}

/** `mouse` is whether somebody uses one at the big screen. They can pick a game before anybody is in. */
export function arrange(r: Room, posters: readonly Pick<Poster, 'slug'>[], mouse = false): Places {
  const next = r.people.length || mouse ? ahead(r) : null;
  const front = next && posterSlug(next);
  const share = (slug: string) => (slug === front ? AHEAD : 1);
  const rows = rowsOf(posters.map((p) => p.slug));
  const heights = shareOut(rows.map((row) => Math.max(...row.map(share))), WALL.y, WALL.height);
  const worlds = new Map<string, Box>();
  rows.forEach((row, i) => {
    const { at: y, size: height } = heights[i]!;
    shareOut(row.map(share), WALL.x, WALL.width).forEach(({ at: x, size: width }, j) => worlds.set(row[j]!, { x, y, width, height }));
  });

  const floor = mouse || person(r, r.host)?.pad ? BESIDE : FLOOR;
  const elbow = Math.min(ELBOW, floor.width / r.people.length);
  const first = floor.middle - ((r.people.length - 1) * elbow) / 2;
  const folk = new Map(r.people.map((p, i) => [p.n, { x: first + i * elbow, at: r.voting ? (person(r, p.n)?.vote ?? null) : posterSlug(r.pick) }]));
  return { ahead: front, worlds, folk };
}
