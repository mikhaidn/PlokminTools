/**
 * Tells every phone enough to run the match itself: who did what and when, and about once a second
 * how things really were. The phone's half, and why, is mirror.ts. Every input goes through `add`.
 */
import type { FromCast, Sent } from './mirror.ts';
import type { AddResult, Rollback, TimedInput } from './rollback.ts';
import type { Seat } from './seats.ts';

const KEY_MS = 1000;
/** Keeps the clocks together, and says that the screen is still there. */
const BEAT_MS = 250;

interface Phone {
  /** The last thing it did that has been dealt with, by its own count, and what it knows about that. */
  seen: number;
  told: number;
  key: number;
  beat: number;
}
/** What is true of the screen's clock right now. */
export interface Time {
  now: number;
  /** When tick 0 was. */
  origin: number;
  /** The lobby is holding everything still. */
  held?: boolean;
}

export class Cast<S, I> {
  private readonly phones = new Map<Seat, Phone>();
  private fresh: Sent[] = [];
  private before: { origin: number; held: boolean } | null = null;

  constructor(
    private readonly sim: Rollback<S, I>,
    /** Makes a state small. What happened before it can be left out. */
    private readonly pack: (state: S) => unknown,
    private readonly tell: (seat: Seat, data: FromCast, delivery: 'fast' | 'sure') => void,
  ) {}

  add(input: TimedInput<I>): AddResult {
    const result = this.sim.add(input);
    if (result === 'ok') this.fresh.push(sent(input));
    return result;
  }

  /** What this phone did under that number has been dealt with, even if nothing came of it. */
  heard(seat: Seat, number: number): void {
    const phone = this.phones.get(seat);
    if (phone) phone.seen = Math.max(phone.seen, number);
  }

  /** A phone has connected, maybe again. It hears everything with the next frame. */
  greet(seat: Seat): void {
    this.phones.set(seat, { seen: -1, told: -1, key: -Infinity, beat: -Infinity });
  }

  /** With every frame, after the simulation has moved on. Also while it is held. */
  frame(seats: readonly Seat[], { now, origin, held = false }: Time): void {
    const { sim } = this;
    const changed = this.before?.origin !== origin || this.before.held !== held;
    this.before = { origin, held };
    const told = { at: now, origin, on: !held };
    for (const seat of seats) {
      const phone = this.phones.get(seat);
      if (!phone) continue;
      if (now - phone.key >= KEY_MS) {
        phone.key = phone.beat = now;
        phone.told = phone.seen;
        this.tell(seat, { k: 'key', ...told, tick: sim.oldest, state: this.pack(sim.at(sim.oldest)!), inputs: sim.inputs().map(sent), seen: phone.seen }, 'sure');
      } else if (this.fresh.length || phone.told !== phone.seen) {
        phone.beat = now;
        phone.told = phone.seen;
        this.tell(seat, { k: 'news', ...told, inputs: this.fresh, seen: phone.seen }, 'sure');
      } else if (changed || now - phone.beat >= BEAT_MS) {
        phone.beat = now;
        this.tell(seat, { k: 'beat', ...told }, changed ? 'sure' : 'fast');
      }
    }
    this.fresh = [];
  }
}

const sent = <I>({ tick, source, seq, data }: TimedInput<I>): Sent => [tick, source, seq, data];
