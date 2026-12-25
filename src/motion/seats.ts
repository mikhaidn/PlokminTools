/** Which phone is which player, counting from 0. A phone that drops out gets its own place back. */
export type Seat = number;
/** As many phones as any game takes. */
export const MOST_SEATS = 8;

export class Seats<T> {
  private readonly places: ({ id: string; link: T | null } | null)[];

  /** With `keep`, a place belongs to its phone until it is released, so nobody else is dealt that phone's secrets. */
  constructor(
    size = 2,
    private readonly keep = false,
    /** Whose place each was before a reload. */
    ids: readonly (string | null)[] = [],
  ) {
    this.places = Array.from({ length: size }, (_, i) => (ids[i] ? { id: ids[i], link: null } : null));
  }

  /**
   * Seats a phone, and returns the link it replaces, if any. With every place taken, the newcomer
   * gets the last one, or no seat at all where places are kept. The lobby says which seat it is.
   */
  sit(id: string, link: T, given?: Seat): { seat: Seat | null; replaced: T | null } {
    const own = given ?? this.places.findIndex((p) => p?.id === id);
    const free = this.places.findIndex((p) => (this.keep ? !p : !p?.link));
    if (own < 0 && free < 0 && this.keep) return { seat: null, replaced: null };
    const seat = own >= 0 ? own : free >= 0 ? free : this.places.length - 1;
    const replaced = this.places[seat]?.link ?? null;
    this.places[seat] = { id, link };
    return { seat, replaced: replaced === link ? null : replaced };
  }

  leave(link: T): Seat | null {
    const seat = this.seatOf(link);
    if (seat !== null) this.places[seat]!.link = null;
    return seat;
  }

  /** Gives up a kept place, and returns the link that was in it. */
  release(seat: Seat): T | null {
    const link = this.at(seat);
    this.places[seat] = null;
    return link;
  }

  seatOf(link: T): Seat | null {
    const i = this.places.findIndex((p) => p?.link === link);
    return i < 0 ? null : i;
  }

  at(seat: Seat): T | null {
    return this.places[seat]?.link ?? null;
  }

  get ids(): (string | null)[] {
    return this.places.map((p) => p?.id ?? null);
  }

  get taken(): Seat[] {
    return this.places.flatMap((p, seat) => (p?.link ? [seat] : []));
  }
}
