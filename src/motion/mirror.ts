/**
 * The same match on every phone. The screen decides what happened, but a phone doesn't wait for it:
 * it runs the whole simulation itself, does what its own player does at once, and slots in what the
 * others did as soon as it hears of it. The screen's half of this is cast.ts.
 *
 * The two copies can come apart: a message is late, or two browsers round a sine differently. So
 * about once a second the screen says how things really were half a second ago, and the phone goes
 * on from there. Knows nothing about any game. `step` must be pure, as for rollback.ts.
 */

/** An input on its way to a phone: its tick, who sent it, their count, and what it was. */
export type Sent = readonly [tick: number, source: string, seq: number, data: unknown];

/** Every one says when it was sent, when tick 0 was, and whether time is passing, all on the screen's clock. */
interface Told {
  at: number;
  origin: number;
  on: boolean;
}
export type FromCast =
  /** Everything from `tick` on. `seen` is the last thing this phone did that is in it. */
  | (Told & { k: 'key'; tick: number; state: unknown; inputs: readonly Sent[]; seen: number })
  /** What has come in since the last one. */
  | (Told & { k: 'news'; inputs: readonly Sent[]; seen: number })
  | (Told & { k: 'beat' });

/** Without a word from the screen for this long, a phone stops guessing. */
export const LOST_MS = 1500;
/** Something done here that the screen never answered is forgotten after this many ticks. */
const FORGET = 180;
/** A copy that is this many ticks ahead of the screen's clock was not just a little fast. */
const JITTER = 3;
/** Further than this from the last key, something is wrong. */
const FAR = 600;

interface Timed<I> {
  tick: number;
  source: string;
  seq: number;
  data: I;
}
/** What the messages of one game hold. They come from another device, so both check what they read. */
export interface Reading<S, I> {
  state(data: unknown): S | null;
  input(data: unknown): I | null;
}

const num = (v: unknown, lo = 0): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo;
const whole = (v: unknown, lo = 0): v is number => num(v, lo) && Number.isInteger(v);

export class Mirror<S, I> {
  private base = 0;
  /** states[i] is the state at the start of tick `base + i`. Empty before the first key. */
  private states: S[] = [];
  private present = 0;
  private said = new Map<number, Timed<I>[]>();
  /** Done here, and not in anything the screen has said yet. `seq` is this phone's own count. */
  private mine: Timed<I>[] = [];
  private origin = 0;
  private on = false;
  private toldAt = -Infinity;
  private heardAt = -Infinity;
  /** What was last shown, once it has turned out differently. */
  private wrong: S | null = null;

  constructor(
    private readonly step: (state: S, inputs: readonly I[]) => S,
    private readonly read: Reading<S, I>,
    private readonly msPerTick: number,
    /** The present has changed, because of something that happened before it. */
    private readonly corrected: (was: S, now: S) => void = () => undefined,
  ) {}

  /** Before anything of a new connection. */
  forget(): void {
    this.states = [];
    this.said.clear();
    this.mine = [];
    this.wrong = null;
    this.toldAt = this.heardAt = -Infinity;
  }

  /** False if this wasn't for the mirror, or made no sense. `now` is this phone's own clock. */
  hear(data: unknown, now: number): boolean {
    const m = data as Record<string, unknown> | null;
    if (typeof m !== 'object' || m === null || !num(m.at) || !num(m.origin, -Infinity) || typeof m.on !== 'boolean') return false;
    if (m.k === 'key' || m.k === 'news') {
      const inputs = this.readInputs(m.inputs);
      if (!inputs || !whole(m.seen, -1)) return false;
      if (m.k === 'key') {
        const state = whole(m.tick) ? this.read.state(m.state) : null;
        if (state === null) return false;
        this.wrong ??= this.states[this.present - this.base] ?? null;
        this.base = m.tick as number;
        this.present = Math.max(this.present, this.base);
        this.states = [state];
        this.said.clear();
      }
      for (const i of inputs) this.file(i);
      const seen = m.seen;
      for (const i of this.mine) if (i.seq <= seen) this.changedFrom(i.tick);
      this.mine = this.mine.filter((i) => i.seq > seen);
    } else if (m.k !== 'beat') return false;
    this.heardAt = now;
    // A beat can be overtaken.
    if (m.at < this.toldAt) return true;
    this.toldAt = m.at;
    this.origin = m.origin;
    this.on = m.on;
    return true;
  }

  private readInputs(list: unknown): Timed<I>[] | null {
    if (!Array.isArray(list)) return null;
    const out: Timed<I>[] = [];
    for (const item of list as unknown[]) {
      const [tick, source, seq, said] = Array.isArray(item) ? (item as unknown[]) : [];
      const data = this.read.input(said);
      if (!whole(tick) || typeof source !== 'string' || !whole(seq) || data === null) return null;
      out.push({ tick, source, seq, data });
    }
    return out;
  }

  private file(input: Timed<I>): void {
    const list = this.said.get(input.tick) ?? [];
    if (list.some((i) => i.source === input.source && i.seq === input.seq)) return;
    this.said.set(input.tick, [...list, input]);
    this.changedFrom(input.tick);
  }

  private changedFrom(tick: number): void {
    const keep = Math.max(1, tick - this.base + 1);
    if (keep >= this.states.length) return;
    this.wrong ??= this.states[this.present - this.base] ?? null;
    this.states.length = keep;
  }

  /** This phone's player did this at `time`, on the screen's clock. `number` counts up, and the screen gets the same one. */
  act(number: number, source: string, data: I, time: number): void {
    if (!this.states.length) return;
    // In order, even if the clock was put right in between. The screen does the same.
    const last = this.mine.findLast((i) => i.source === source)?.tick ?? 0;
    const tick = Math.max(this.base, last, Math.min(this.present, Math.floor((time - this.origin) / this.msPerTick)));
    this.mine.push({ tick, source, seq: number, data });
    this.changedFrom(tick);
  }

  /** Goes on to `time` on the screen's clock; `now` is this phone's own. False while there is nothing to show. */
  goTo(time: number, now: number): boolean {
    if (!this.states.length) return false;
    try {
      this.catchUp();
      if (this.wrong !== null) {
        const was = this.wrong;
        this.wrong = null;
        this.corrected(was, this.state);
      }
      if (this.isLost(now) || !this.on) return true;
      const at = (time - this.origin) / this.msPerTick;
      const tick = Math.floor(at) + 1;
      if (tick > this.base + FAR) return true;
      if (tick > this.present || tick < this.present - JITTER) this.present = Math.max(this.base, tick);
      this.part = tick === this.present ? at - Math.floor(at) : 1;
      this.mine = this.mine.filter((i) => i.tick > this.present - FORGET);
      this.catchUp();
      return true;
    } catch {
      // A state that made sense by itself and still can't go on. The next key starts afresh.
      this.forget();
      return false;
    }
  }
  /** How much of the last tick has passed, 0 to 1. */
  part = 1;

  private catchUp(): void {
    while (this.base + this.states.length - 1 < this.present) {
      const tick = this.base + this.states.length - 1;
      const inputs = [...(this.said.get(tick) ?? [])];
      // As the screen will count them: after everything it already has from this phone.
      for (const i of this.mine) if (Math.max(i.tick, this.base) === tick) inputs.push({ ...i, seq: Number.MAX_SAFE_INTEGER / 2 + i.seq });
      inputs.sort((a, b) => (a.source < b.source ? -1 : a.source > b.source ? 1 : a.seq - b.seq));
      this.states.push(this.step(this.states[this.states.length - 1]!, inputs.map((i) => i.data)));
    }
  }

  /** Whether time stands still because the screen has gone quiet. */
  isLost(now: number): boolean {
    return now - this.heardAt > LOST_MS;
  }
  get ready(): boolean {
    return this.states.length > 0;
  }
  get tick(): number {
    return this.present;
  }
  /** How it is now. Only once it is `ready`, and after `goTo`. */
  get state(): S {
    return this.states[this.present - this.base] ?? this.states[this.states.length - 1]!;
  }
  /** How it was a tick ago, to draw what is in between. */
  get before(): S {
    return this.states[this.present - this.base - 1] ?? this.state;
  }
}
