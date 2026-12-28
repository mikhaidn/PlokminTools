/** Who is in front of the camera, for a page that isn't told how many people play. Pure. */
import { between, type Body, type Sight } from '../../src/camera/body.ts';
import { fitOf, outlines, rateOf, type Fit, type Needs } from '../../src/camera/check.ts';
import { Places } from '../../src/camera/places.ts';

export const MOST = 2;
/** Whoever only walks past doesn't become a player. */
const COMES_MS = 700;
/** Somebody who is lost for a few pictures is still there. */
const GOES_MS = 1200;
/** How many of the last pictures say how light it is and how many come a second. */
const OVER = 12;

export interface Person {
  /** Theirs for as long as they are here. */
  place: number;
  /** In the last picture. */
  body: Body | null;
}

export class Crowd {
  private places = new Places(MOST);
  private readonly since: (number | null)[] = Array.from({ length: MOST }, () => null);
  private readonly lastAt: number[] = Array.from({ length: MOST }, () => -Infinity);
  private readonly x: number[] = Array.from({ length: MOST }, () => 0);
  private bodies: (Body | null)[] = [];
  /** As they were last seen, because nobody walks off in the one picture that misses them. */
  private readonly known: (Body | null)[] = [];
  private seen: { at: number; light: number }[] = [];
  private width = 16 / 9;
  private at = -Infinity;

  see({ at, people, light }: Sight, width: number): void {
    this.at = at;
    this.width = width;
    this.bodies = this.places.sort(people, at, width);
    this.bodies.forEach((b, place) => {
      if (b) {
        this.since[place] ??= at;
        this.known[place] = b;
        this.lastAt[place] = at;
        this.x[place] = between(b.shoulders).x;
      } else if (at - this.lastAt[place]! > GOES_MS) this.since[place] = null;
    });
    this.seen = [...this.seen.slice(1 - OVER), { at, light }];
  }

  /** From left to right, without anybody who has only just come. */
  get here(): Person[] {
    return this.since.flatMap((since, place) => (since !== null && this.at - since >= COMES_MS ? [{ place, body: this.bodies[place] ?? null }] : [])).sort((a, b) => this.x[a.place]! - this.x[b.place]!);
  }

  /** Since when nobody has been here, or null while somebody is. */
  get emptySince(): number | null {
    return this.since.some((s) => s !== null) ? null : Math.max(...this.lastAt);
  }

  /** Pictures a second. */
  get rate(): number {
    return rateOf(this.seen.map((s) => s.at));
  }
  get light(): number {
    return this.seen.reduce((sum, s) => sum + s.light, 0) / (this.seen.length || 1);
  }

  /** Whether somebody stands well enough for a game. Where exactly makes no difference: games follow them around. */
  fit(person: Person | undefined, needs: Needs = 'arms'): Fit {
    const body = person && this.known[person.place];
    if (!body) return 'missing';
    return fitOf(body, outlines(Math.max(1, this.here.length), this.width, needs)[0]!, needs, true);
  }
}
