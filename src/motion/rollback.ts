/**
 * Rollback: run a deterministic simulation ahead of its inputs, and rewrite recent history
 * when an input turns up late.
 *
 * A phone's swing reaches the screen some tens of milliseconds after it happened. Instead of
 * delaying the game, the simulation keeps going, then rewinds to the tick the swing belongs to
 * and replays from there. The result is the same as if the input had never been late.
 *
 * Knows nothing about any game. `step` must be pure and must not mutate the state it is given,
 * so a snapshot is just a reference to an earlier state.
 */
export interface TimedInput<I> {
  tick: number;
  /** Who sent it ("phone", "keys"). With `seq` it identifies the input and fixes the order within a tick. */
  source: string;
  seq: number;
  data: I;
}

export type AddResult = 'ok' | 'duplicate' | 'too-late';

export class Rollback<S, I> {
  /** states[i] is the state at the start of tick `base + i`; the last one is the present. */
  private states: S[];
  private base = 0;
  private present = 0;
  private readonly given = new Map<number, TimedInput<I>[]>();
  private readonly step: (state: S, inputs: readonly I[]) => S;
  /** How many ticks back an input may land. */
  readonly window: number;
  /** Ticks replayed so far because of late inputs. */
  replayed = 0;

  constructor(initial: S, step: (state: S, inputs: readonly I[]) => S, window: number) {
    this.states = [initial];
    this.step = step;
    this.window = window;
  }

  get tick(): number {
    return this.present;
  }

  get oldest(): number {
    return this.base;
  }

  /** The current state, with every input received so far applied. */
  get state(): S {
    return this.at(this.present)!;
  }

  /** The state at a recent tick, or undefined outside the window. */
  at(tick: number): S | undefined {
    this.replay();
    return this.states[tick - this.base];
  }

  add(input: TimedInput<I>): AddResult {
    if (input.tick < this.base) return 'too-late';
    const list = this.given.get(input.tick) ?? [];
    if (list.some((i) => i.source === input.source && i.seq === input.seq)) return 'duplicate';
    list.push(input);
    // Arrival order must not matter, so order by identity instead.
    list.sort((a, b) => (a.source < b.source ? -1 : a.source > b.source ? 1 : a.seq - b.seq));
    this.given.set(input.tick, list);
    // Everything after this tick is now a wrong guess. Drop it; the next read replays.
    if (input.tick < this.present) this.states.length = Math.min(this.states.length, input.tick - this.base + 1);
    return 'ok';
  }

  /** Every input since the oldest state, in no order that means anything. */
  inputs(): TimedInput<I>[] {
    return [...this.given.values()].flat();
  }

  advance(ticks = 1): void {
    this.replay();
    for (let i = 0; i < ticks; i++) {
      this.present++;
      this.stepOnce();
    }
    const drop = this.present - this.window - this.base;
    if (drop > 0) {
      this.states.splice(0, drop);
      for (let t = this.base; t < this.base + drop; t++) this.given.delete(t);
      this.base += drop;
    }
  }

  private stepOnce(): void {
    const tick = this.base + this.states.length - 1;
    const inputs = this.given.get(tick)?.map((i) => i.data) ?? [];
    this.states.push(this.step(this.states[this.states.length - 1]!, inputs));
  }

  private replay(): void {
    while (this.base + this.states.length - 1 < this.present) {
      this.stepOnce();
      this.replayed++;
    }
  }
}
