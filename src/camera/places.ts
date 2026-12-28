/** Who is who in front of the camera: the first player on the left, the second on the right, also after they have changed sides, and nobody who only walks past. Pure. */
import { apart, between, sizeOf, type Body } from './body.ts';

/** Somebody this much smaller than the largest is in the background. */
const BACKGROUND = 0.5;
/** Nobody gets further than this between two pictures, in their own size. */
const STRIDE = 1.5;
/** After this long out of sight, a place is anybody's again. */
const GONE_MS = 1500;

interface Held {
  x: number;
  y: number;
  size: number;
  at: number;
}

export class Places {
  private held: (Held | null)[];

  constructor(count: number) {
    this.held = Array.from({ length: count }, () => null);
  }

  /** Each player's body in this picture, or null for one that isn't in it. `width` is the picture's, in its own heights. */
  sort(people: readonly Body[], at: number, width: number): (Body | null)[] {
    this.held = this.held.map((h) => (h && at - h.at < GONE_MS ? h : null));
    const found: (Body | null)[] = this.held.map(() => null);
    const largest = Math.max(0, ...people.map(sizeOf));
    let free = people.filter((b) => sizeOf(b) >= BACKGROUND * largest);

    // Whoever was somewhere a moment ago is still about there.
    const near = this.held.flatMap((h, place) => (h ? free.map((body) => ({ place, body, far: apart(between(body.shoulders), h) / h.size })) : []));
    for (const { place, body, far } of near.sort((a, b) => a.far - b.far)) {
      if (far > STRIDE || found[place] || !free.includes(body)) continue;
      found[place] = body;
      free = free.filter((b) => b !== body);
    }

    // The largest newcomers take the empty places, from left to right.
    const open = this.held.flatMap((h, place) => (h ? [] : [place]));
    const x = (b: Body) => between(b.shoulders).x;
    const fresh = [...free].sort((a, b) => sizeOf(b) - sizeOf(a)).slice(0, open.length).sort((a, b) => x(a) - x(b));
    if (fresh.length === open.length) fresh.forEach((body, i) => (found[open[i]!] = body));
    // The first of two gets the side they stand on.
    else if (fresh[0]) found[x(fresh[0]) < width / 2 ? open[0]! : open.at(-1)!] = fresh[0];

    // Each has a side, so whoever ends up on the left is the first.
    if (found.every((b) => b !== null)) found.sort((a, b) => x(a!) - x(b!));

    found.forEach((body, place) => {
      if (body) this.held[place] = { ...between(body.shoulders), size: sizeOf(body), at };
    });
    return found;
  }
}
