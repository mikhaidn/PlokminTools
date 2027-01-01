/** Decides how anime mode stages each moment, so that no two games look the same. Pure but for the chance it is given. */

/** The ways to stage each moment, and how often each comes up against the others. */
const STAGINGS = {
  /** The ball leaves: its glare, a face-off with a pin, or nothing but a whisper. */
  throw: { glare: 5, duel: 3, quiet: 2 },
  /** The pins see it coming: all of them panic, one pair of eyes, tea as if nothing was wrong, or no picture at all. */
  approach: { crowd: 4, eyes: 3, tea: 1.5, none: 3 },
  /** What flies off the hit. */
  hit: { ring: 4, petals: 2, shards: 3 },
  /** What the hit sounds like. */
  boom: { ドン: 4, バン: 2, ガン: 2, ズドン: 2 },
  /** Into the sky, walking away from the explosion, or a quiet moment among the blossoms. */
  strike: { blast: 4, cool: 3, bloom: 2 },
  /** Cut in two, or stamped and filed. */
  spare: { slash: 3, stamp: 2 },
  nice: { burst: 3, dreamy: 2 },
  /** The ball's soul leaves it, it weeps in a spotlight, or a crow has seen everything. */
  gutter: { ghost: 3, spotlight: 2, crow: 2 },
  /** The screen cracks, or the pins that are left make fun of you. */
  split: { cracks: 3, taunt: 3 },
  shrug: { awkward: 3, crow: 2 },
} as const;

export type Slot = keyof typeof STAGINGS;
export type Staging<S extends Slot = Slot> = S extends Slot ? keyof (typeof STAGINGS)[S] : never;
export const stagingsOf = <S extends Slot>(slot: S): Staging<S>[] => Object.keys(STAGINGS[slot]) as Staging<S>[];

/** The longer ago, the likelier, up to this many times as likely. */
const EAGER = 4;

export class Director {
  private readonly random: () => number;
  /** How many picks ago each was used. */
  private readonly ago = new Map<string, number>();

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  /** Never the same twice in a row. */
  pick<S extends Slot>(slot: S): Staging<S> {
    const options = Object.entries(STAGINGS[slot]).map(([name, weight]) => {
      const ago = this.ago.get(`${slot}:${name}`) ?? 2;
      return { name, weight: weight * Math.min(EAGER, ago) };
    });
    let at = this.random() * options.reduce((sum, o) => sum + o.weight, 0);
    const chosen = options.find((o) => o.weight > 0 && (at -= o.weight) < 0) ?? options.findLast((o) => o.weight > 0)!;
    for (const { name } of options) this.ago.set(`${slot}:${name}`, name === chosen.name ? 0 : (this.ago.get(`${slot}:${name}`) ?? 2) + 1);
    return chosen.name as Staging<S>;
  }

  /** True this share of the time. */
  maybe(share: number): boolean {
    return this.random() < share;
  }
}
