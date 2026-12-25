/** Where everything stands on the big screen, in units of a 1600 × 900 picture. Pure. */
import { posterSlug, type Poster } from './games.ts';
import { ahead, present, type Room } from './room.ts';

const LEFT = 56;
const GAP = 14;
export const DOOR = { x: 1440, width: 104, middle: 1492 };
/** How much wider the poster in front is. */
const AHEAD = 1.5;
/** A name fits in this much room. */
const ELBOW = 170;

export interface Spot {
  x: number;
  /** How wide their name may be. */
  room: number;
  /** One row down, to fit between two others. */
  low: boolean;
  crowded: boolean;
  /** Which poster they are standing at. */
  at: string | null;
}

export interface Places {
  ahead: string | null;
  worlds: Map<string, { x: number; width: number }>;
  folk: Map<number, Spot>;
}

export function arrange(r: Room, posters: readonly Pick<Poster, 'slug'>[]): Places {
  const next = ahead(r);
  const front = next && posterSlug(next);
  const share = (g: Pick<Poster, 'slug'>) => (g.slug === front ? AHEAD : 1);
  const unit = (DOOR.x - LEFT - posters.length * GAP) / posters.reduce((sum, g) => sum + share(g), 0);
  const worlds = new Map<string, { x: number; width: number }>();
  let x = LEFT;
  for (const g of posters) {
    const width = share(g) * unit;
    worlds.set(g.slug, { x, width });
    x += width + GAP;
  }

  const folk = new Map<number, Spot>();
  const place = (list: readonly number[], at: string | null, middle: number, width: number) => {
    const step = Math.min(ELBOW, width / list.length);
    const half = ((list.length - 1) * step) / 2;
    // Nobody's name runs off the screen.
    const centre = Math.min(1600 - ELBOW / 2 - 8 - half, Math.max(ELBOW / 2 + 8 + half, middle));
    const crowded = step < ELBOW * 0.75;
    list.forEach((n, i) => folk.set(n, { x: centre - half + i * step, room: crowded ? step * 2 - 6 : step - 6, low: crowded && i % 2 === 1, crowded, at }));
  };

  if (!r.voting) {
    // Everybody goes where the host goes, as wide as they like.
    const box = worlds.get(posterSlug(r.pick)) ?? [...worlds.values()][0]!;
    place(r.people.map((p) => p.n), posterSlug(r.pick), box.x + box.width / 2, 1500);
    return { ahead: front, worlds, folk };
  }
  const votes = new Map(present(r).map((p) => [p.n, p.vote]));
  const at = (slug: string | null) => r.people.filter((p) => (worlds.has(votes.get(p.n) ?? '') ? votes.get(p.n) : null) === slug).map((p) => p.n);
  // The queue at the door may reach into the last game, whose voters make room for it.
  const last = posters.at(-1)!.slug;
  const queue = at(null);
  const end = DOOR.x + DOOR.width;
  const both = end - worlds.get(last)!.x;
  const reach = Math.max(DOOR.width, Math.min(queue.length * ELBOW, (both * queue.length) / (queue.length + at(last).length || 1)));
  for (const [slug, box] of worlds) {
    const width = slug === last ? Math.min(box.width, both - reach) : box.width;
    place(at(slug), slug, box.x + width / 2, width);
  }
  place(queue, null, end - reach / 2, reach);
  return { ahead: front, worlds, folk };
}
