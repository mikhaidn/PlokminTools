/** Who is player 1 and who is player 2. A phone that drops out gets its own place back. */
export type Seat = 0 | 1;

export class Seats<T> {
  private places: ({ id: string; link: T | null } | null)[] = [null, null];

  /** Seats a phone, and returns the link it replaces, if any. With both places taken, the newcomer is player 2. */
  sit(id: string, link: T): { seat: Seat; replaced: T | null } {
    const own = this.places.findIndex((p) => p?.id === id);
    const free = this.places.findIndex((p) => !p?.link);
    const seat = (own >= 0 ? own : free >= 0 ? free : 1) as Seat;
    const replaced = this.places[seat]?.link ?? null;
    this.places[seat] = { id, link };
    return { seat, replaced: replaced === link ? null : replaced };
  }

  leave(link: T): Seat | null {
    const seat = this.seatOf(link);
    if (seat !== null) this.places[seat]!.link = null;
    return seat;
  }

  seatOf(link: T): Seat | null {
    const i = this.places.findIndex((p) => p?.link === link);
    return i < 0 ? null : (i as Seat);
  }

  at(seat: Seat): T | null {
    return this.places[seat]?.link ?? null;
  }

  get taken(): Seat[] {
    return ([0, 1] as const).filter((s) => this.at(s));
  }
}
