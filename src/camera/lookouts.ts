/**
 * Finds several people with one tracker for each. A tracker that looks for more than one takes two
 * people who stand closer than about two upper bodies for the same one, and drops either. One that
 * has found somebody stays with them, however close the next one is. So whoever is still looking
 * gets a picture in which those who have been found are painted over. Pure.
 */
import { SEEN } from './body.ts';
import type { Mark } from './tracker.ts';

/** What is painted over, across the whole height: 0 to 1 across the picture. */
export type Strip = readonly [from: number, to: number];

export interface Spot {
  /** Between the shoulders, and the length of the upper body, in heights of the picture. */
  x: number;
  y: number;
  size: number;
}

/** How far to either side of somebody is painted over for whoever is still looking, in their size: their shoulders, not their arms. */
const COVER = 0.5;
/** Less for whoever follows somebody already. It keeps them from taking the other one's hand for theirs, and any more would hide an arm. */
const COVER_CHEST = 0.35;
/** Closer than this, painting over one of two would hide the other. */
const BESIDE = 0.9;
/** Two that are closer than this are the same person, found twice. */
const SAME = 0.4;
/** Somebody this much smaller than who is there already is more likely their arm, or a picture on the wall. */
const SMALLEST = 0.4;
/** A newcomer whose shoulders are this close to an arm or a leg of somebody else is that arm or leg, in the other one's size. */
const LIMB = 0.35;
/** So many whole pictures in a row show a newcomer before they count. What isn't really there slides back to whoever it belongs to. */
const SURE = 4;
/** While somebody has been found, whoever is still looking only does so in one of this many pictures, because looking takes longest. */
const REST = 3;

const LEFT = [11, 23] as const;
const RIGHT = [12, 24] as const;

export function spotOf(marks: readonly Mark[], width: number): Spot {
  const middle = (n: 0 | 1) => ({ x: ((marks[LEFT[n]]!.x + marks[RIGHT[n]]!.x) / 2) * width, y: (marks[LEFT[n]]!.y + marks[RIGHT[n]]!.y) / 2 });
  const [shoulders, hips] = [middle(0), middle(1)];
  const across = Math.hypot((marks[11]!.x - marks[12]!.x) * width, marks[11]!.y - marks[12]!.y);
  return { ...shoulders, size: Math.max(Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y), 1.3 * across, 0.02) };
}

const LIMBS = [[11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]] as const;

/** How far it is from there to the closest arm or leg that can be seen, in heights of the picture. */
function toLimb({ x, y }: Spot, marks: readonly Mark[], width: number): number {
  return Math.min(...LIMBS.map(([from, to]) => {
    const [a, b] = [marks[from]!, marks[to]!];
    if (a.visibility < SEEN || b.visibility < SEEN) return Infinity;
    const [dx, dy] = [(b.x - a.x) * width, b.y - a.y];
    const along = Math.min(1, Math.max(0, ((x - a.x * width) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a.x * width + along * dx - x, a.y + along * dy - y);
  }));
}

export interface Lookout {
  /** Looks at the picture, without what is in the strips. */
  look(hidden: readonly Strip[]): Mark[] | null;
  /** Lets go of whoever it is following. */
  forget(): void;
}

interface Post {
  lookout: Lookout;
  /** Whom it follows, as last seen. */
  spot: Spot | null;
  /** How many whole pictures still have to show somebody who was found next to somebody else. */
  doubt: number;
}

export class Lookouts {
  private posts: Post[] = [];
  private turn = 0;

  /** Whoever has been found already stays with their tracker. */
  use(lookouts: readonly Lookout[]): void {
    this.posts = lookouts.map((lookout) => this.posts.find((p) => p.lookout === lookout) ?? { lookout, spot: null, doubt: 0 });
  }

  /** Everybody in this picture, for up to so many. `width` is the picture's, in its own heights. */
  see(people: number, width: number): Mark[][] {
    const strip = ({ x, size }: Spot, cover: number): Strip => [(x - cover * size) / width, (x + cover * size) / width];
    // Whoever follows somebody goes first. With fewer to look for, the others rest.
    const posts = [...this.posts].sort((a, b) => Number(!a.spot) - Number(!b.spot));
    for (const post of posts.slice(people)) {
      if (post.spot) post.lookout.forget();
      this.drop(post);
    }
    const found: Mark[][] = [];
    const there: { spot: Spot; marks: Mark[] }[] = [];
    this.turn++;
    for (const post of posts.slice(0, people)) {
      const looking = !post.spot;
      if (looking && there.length && this.turn % REST) continue;
      const mine = post.spot;
      const hidden = !mine
        ? there.map(({ spot }) => strip(spot, COVER))
        : post.doubt
          ? [] // It has to be there in the whole picture.
          : posts.flatMap(({ spot, doubt }) => (spot && spot !== mine && !doubt && Math.abs(spot.x - mine.x) > BESIDE * Math.max(spot.size, mine.size) ? [strip(spot, COVER_CHEST)] : []));
      const marks = post.lookout.look(hidden);
      const spot = marks && marks[11]!.visibility >= SEEN && marks[12]!.visibility >= SEEN ? spotOf(marks, width) : null;
      if (looking && hidden.length) post.doubt = SURE;
      const wrong = (s: Spot) => there.some(({ spot: other, marks }) =>
        Math.hypot(s.x - other.x, s.y - other.y) < SAME * Math.max(s.size, other.size) || s.size < SMALLEST * other.size || (post.doubt > 0 && toLimb(s, marks, width) < LIMB * other.size));
      if (!spot || wrong(spot)) {
        // It may go on following somebody all the same.
        if (marks) post.lookout.forget();
        this.drop(post);
        continue;
      }
      post.spot = spot;
      there.push({ spot, marks: marks! });
      if (!looking && post.doubt) post.doubt--;
      if (!post.doubt) found.push(marks!);
    }
    return found;
  }

  private drop(post: Post): void {
    post.spot = null;
    post.doubt = 0;
  }
}
