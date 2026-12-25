/** Which phone is which player, counting from 0. A phone that drops out gets its own place back. */
export type Seat = number;
/** As many phones as any game takes. */
export const MOST_SEATS = 8;

export class Seats<T> {
  private readonly places: ({ id: string; link: T | null } | null)[];

  constructor(size = 2) {
    this.places = Array.from({ length: size }, () => null);
  }

  /** Seats a phone, and returns the link it replaces, if any. With every place taken, the newcomer gets the last one. */
  sit(id: string, link: T): { seat: Seat; replaced: T | null } {
    const own = this.places.findIndex((p) => p?.id === id);
    const free = this.places.findIndex((p) => !p?.link);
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

  seatOf(link: T): Seat | null {
    const i = this.places.findIndex((p) => p?.link === link);
    return i < 0 ? null : i;
  }

  at(seat: Seat): T | null {
    return this.places[seat]?.link ?? null;
  }

  get taken(): Seat[] {
    return this.places.flatMap((p, seat) => (p?.link ? [seat] : []));
  }
}
