/** One session: six jobs, six eggs, and everybody together. Who is there, what they drew, what came of it, and the clock. Knows nothing about screens or phones. Pure. */
import type { Feel } from './feel.ts';
import { dice, setUp, type JobId, type Setup } from './jobs.ts';
import { inkFor, lengthOf, SHORTEST, type Line } from './line.ts';
import { playOut, type Happening, type Take } from './trial.ts';

/** look: there is the job. draw: everybody at once. set: the glue dries. roll: it happens. tally: what it cost. */
export type Phase = 'look' | 'draw' | 'set' | 'roll' | 'tally' | 'over';

/** As many jobs as there are, and as many eggs to lose over them: about five minutes. */
export const JOBS_A_DAY = 6;
export const CARTON = 6;
/** After this many eggs on the same job, everybody has seen enough of it. */
export const TRIES = 3;

/** In ms. */
export const LOOK = { first: 4200, again: 1900 };
/** At least, for the glue. */
export const SET = 750;
/** For each number of the countdown. */
export const COUNT = 700;
export const TALLY = { ok: 2600, lost: 2300 };
/** Everybody has lifted their finger for this long, so they mean it. */
export const SURE = 1100;
/** How long a phone may take to say what it has when time is up. */
export const GRACE = 350;
/** Before the decisive moment it gets slow, and after it everything stands still for a blink. In frames, and in ms. */
const BEFORE = 16;
const HOLD = 170;

const EASY: readonly JobId[] = ['bridge', 'roof', 'table', 'catch', 'half', 'belt'];
const HARDER: readonly JobId[] = ['hill', 'stand', 'twins', 'melon'];
const LAST: readonly JobId[] = ['hook', 'fall', 'draught', 'boat'];
function shuffled<T>(from: readonly T[], roll: () => number): T[] {
  const list = [...from];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}
/** Three that explain themselves, two that don't, and one to finish on. */
export function agenda(roll: () => number, seen: readonly JobId[] = []): JobId[] {
  // Whatever they haven't had, or else had longest ago.
  const some = (from: readonly JobId[], many: number) => shuffled(from, roll).sort((a, b) => seen.lastIndexOf(a) - seen.lastIndexOf(b)).slice(0, many);
  return [...shuffled(some(EASY, 3), roll), ...shuffled(some(HARDER, 2), roll), ...some(LAST, 1)];
}

/** Which number it is, `at` ms after everybody has let go. 0 when there is none. */
export const countAt = (at: number, from: number): number => Math.max(0, from - Math.floor(at / COUNT));

export interface Drawn {
  line: Line;
  /** The finger is off it. */
  up: boolean;
}
/** What somebody did all evening. */
export interface Record {
  /** How often they drew something. */
  drew: number;
  /** Their part of what was carried, added up: 1 each time would be all of it. */
  carried: number;
  /** The same, if everybody carried as much as everybody else. */
  fair: number;
  ink: number;
  stuck: number;
  /** How often they were under it when it went well. */
  saved: number;
}
/** How a job went in the end. */
export interface Done {
  take: Take;
  tries: number;
  /** Who drew which of its lines. */
  seats: number[];
}

export interface ShiftSettings {
  feel: Feel;
  /** Only this job, over and over, and no end to the eggs. */
  practice?: JobId;
  /** How rough it is then, from 1 to 6. */
  level?: number;
  /** What these people have had lately, the last one last. */
  seen?: readonly JobId[];
}
export interface Watcher {
  began?(phase: Phase): void;
  /** Something happens on the screen, now. */
  cue?(what: Happening): void;
  /** 3, 2, 1. */
  counted?(n: number): void;
}

export class Shift {
  phase: Phase = 'look';
  /** How long this phase has been going on, in ms. */
  at = 0;
  readonly jobs: JobId[];
  /** Which job it is, from 0. */
  no = 0;
  /** Which egg of this job, from 1. */
  go = 1;
  eggs = CARTON;
  setup: Setup;
  /** Everybody who is here. */
  readonly here = new Set<number>();
  /** Whoever draws this time, in the order of their lines. */
  seats: number[] = [];
  readonly drawn = new Map<number, Drawn>();
  /** What was there last time, for doing it better. */
  ghosts: readonly Line[] = [];
  take: Take | null = null;
  readonly done: Done[] = [];
  readonly records = new Map<number, Record>();
  /** Where the playback is, in frames. */
  frame = 0;
  /** Goes up with every drawing, so that what belongs to an old one can be told apart. */
  turn = 0;
  /** The clock waits for the first line while this says so. */
  waits: () => boolean = () => false;

  private making: Generator<void, Take> | null = null;
  private quiet = 0;
  private told = 0;
  private held = 0;
  private seed: number;

  constructor(readonly settings: ShiftSettings, private readonly on: Watcher = {}, private readonly roll: () => number = Math.random) {
    this.jobs = settings.practice ? [settings.practice] : agenda(roll, settings.seen);
    this.seed = Math.floor(roll() * 1e9);
    this.setup = this.make();
  }
  private make(): Setup {
    return setUp(this.jobs[this.no]!, this.level, this.seed, this.settings.feel.trouble);
  }
  get level(): number {
    return this.settings.practice ? (this.settings.level ?? 2) : this.no + 1;
  }
  get practice(): boolean {
    return this.settings.practice !== undefined;
  }
  /** How many jobs went well. */
  get saved(): number {
    return this.done.filter((d) => d.take.ok).length;
  }

  enter(seat: number): void {
    this.here.add(seat);
    if (!this.records.has(seat)) this.records.set(seat, { drew: 0, carried: 0, fair: 0, ink: 0, stuck: 0, saved: 0 });
  }
  /** What they have drawn stays. */
  leave(seat: number): void {
    this.here.delete(seat);
    const d = this.drawn.get(seat);
    if (d) d.up = true;
    else this.seats = this.seats.filter((s) => s !== seat);
  }

  begin(): void {
    this.enterPhase('look');
  }
  private enterPhase(to: Phase): void {
    this.phase = to;
    this.at = 0;
    if (to === 'draw') {
      this.turn++;
      this.drawn.clear();
      this.seats = [...this.here].sort((a, b) => a - b);
      this.quiet = 0;
    }
    this.on.began?.(to);
  }

  /** How long a line can be, for each of them. */
  get ink(): number {
    const many = this.phase === 'look' ? this.here.size : this.seats.length;
    return inkFor(this.setup, Math.max(1, many), this.settings.feel);
  }
  /** How much time is left to draw, from 1 to 0. */
  get left(): number {
    return this.phase === 'draw' ? Math.max(0, 1 - this.at / (this.settings.feel.seconds * 1000)) : 1;
  }
  /** What the countdown is at, or 0. */
  get count(): number {
    return this.phase === 'set' ? countAt(this.at, this.settings.feel.count) : 0;
  }
  get holding(): boolean {
    return this.phase === 'draw' && !this.drawn.size && this.waits();
  }

  /** Somebody's line, as far as it is. False when it doesn't count. */
  put(seat: number, line: Line, up: boolean): boolean {
    if (this.phase !== 'draw' || !this.seats.includes(seat)) return false;
    // A bit more is a rounding error.
    if (lengthOf(line) > this.ink * 1.06 + 0.2) return false;
    this.drawn.set(seat, { line, up });
    this.quiet = 0;
    return true;
  }
  /** Everybody has drawn something, and nobody is drawing. */
  get ready(): boolean {
    return this.seats.length > 0 && this.seats.every((s) => {
      const d = this.drawn.get(s);
      return d?.up && lengthOf(d.line) >= SHORTEST;
    });
  }

  /** On with it, whatever it is. While people draw, only for the one at the big screen. */
  hurry(): void {
    if (this.phase === 'roll') this.frame = Math.max(this.frame, this.take!.decided - 1);
    else this.at = Infinity;
  }

  step(ms: number): void {
    const { feel } = this.settings;
    if (this.phase === 'over' || this.holding) return;
    const before = this.at ? this.count : 0;
    this.at += ms;
    if (this.count && this.count !== before) this.on.counted?.(this.count);
    switch (this.phase) {
      case 'look':
        if (this.at >= (this.go > 1 || this.turn > 1 && this.practice ? LOOK.again : LOOK.first) && this.here.size) this.enterPhase('draw');
        break;
      case 'draw': {
        this.quiet = this.ready ? this.quiet + ms : 0;
        const late = [...this.drawn.values()].some((d) => !d.up);
        if (this.quiet < SURE && this.at < feel.seconds * 1000 + (late ? GRACE : 0)) break;
        // Whoever drew nothing has no line, but is still to blame.
        this.seats = this.seats.filter((s) => this.drawn.has(s));
        this.take = null;
        this.making = playOut(this.setup, this.seats.map((s) => this.drawn.get(s)!.line), feel);
        this.enterPhase('set');
        break;
      }
      case 'set': {
        // A few frames' worth each time, so that the screen doesn't stand still.
        for (let i = 0; i < 9 && this.making; i++) {
          const next = this.making.next();
          if (next.done) [this.take, this.making] = [next.value, null];
        }
        if (this.at < Math.max(SET, feel.count * COUNT) || !this.take) break;
        this.frame = this.told = this.held = 0;
        this.enterPhase('roll');
        break;
      }
      case 'roll':
        this.watch(ms);
        break;
      case 'tally':
        if (this.at >= (this.take!.ok ? TALLY.ok : TALLY.lost)) this.next();
    }
  }

  /** How fast it goes at this moment. */
  get pace(): number {
    const { ok, decided } = this.take!;
    return !ok && this.frame > decided - BEFORE && this.frame < decided ? this.settings.feel.slow : 1;
  }
  private watch(ms: number): void {
    const take = this.take!;
    if (this.held > 0) {
      this.held -= ms;
      return;
    }
    const before = this.frame;
    this.frame = Math.min(take.frames - 1, this.frame + ((ms * 60) / 1000) * this.pace);
    // It must not jump over the slow part either.
    if (before < take.decided && this.frame >= take.decided) {
      this.frame = take.decided;
      if (!take.ok) this.held = HOLD;
    }
    for (; this.told < take.happened.length && take.happened[this.told]!.at <= this.frame; this.told++) this.on.cue?.(take.happened[this.told]!);
    if (this.frame < take.frames - 1) return;
    this.settle(take);
    this.enterPhase('tally');
  }

  private settle(take: Take): void {
    if (!take.ok && !this.practice) this.eggs--;
    this.seats.forEach((seat, i) => {
      const r = this.records.get(seat);
      if (!r) return;
      r.drew++;
      r.carried += take.carried[i]!;
      r.fair += 1 / this.seats.length;
      r.ink += lengthOf(take.lines[i]!) / this.ink;
      if (take.stuck[i]) r.stuck++;
      if (take.ok) r.saved++;
    });
  }
  /** Whether this was the last anybody sees of this job. */
  get through(): boolean {
    return !this.practice && (this.take!.ok || this.go >= TRIES || this.eggs <= 0);
  }
  private next(): void {
    const take = this.take!;
    if (this.through) {
      this.done.push({ take, tries: this.go, seats: this.seats });
      if (this.no + 1 >= this.jobs.length || this.eggs <= 0) return this.enterPhase('over');
      this.no++;
      this.go = 1;
      this.ghosts = [];
      this.seed = Math.floor(this.roll() * 1e9);
    } else {
      this.go++;
      this.ghosts = take.lines;
      // Practising, it is another one as soon as this one works.
      if (this.practice && take.ok) {
        this.ghosts = [];
        this.go = 1;
        this.seed = Math.floor(this.roll() * 1e9);
      }
    }
    this.take = null;
    this.setup = this.make();
    this.enterPhase('look');
  }
}
export { dice };
