/**
 * The game: everybody on one pier, fishing in one lake, until the time is up. Pure: `stepLake`
 * makes a new state and never changes the old one, so a cast that arrives late can be put where it
 * belongs. All chance comes from a seed given at the start.
 *
 * Metres: x to the right along the pier, z out over the lake.
 */
import { random } from '../../src/motion/random.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { kindFor, SPECIES, weightFor, type Kind } from './fish.ts';
import type { Lean } from './rod.ts';

export const TICKS_PER_SECOND = 60;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
const secs = (n: number) => Math.round(n * TICKS_PER_SECOND);
const DT = 1 / TICKS_PER_SECOND;

export const LENGTHS = [1, 2, 3] as const;
export interface Config {
  minutes: (typeof LENGTHS)[number];
}

export type Input =
  | { k: 'config'; config: Config }
  /** How many are fishing, and where the lake's luck starts. */
  | { k: 'start'; players: number; seed: number }
  | { k: 'stop' }
  /** Somebody comes along while the others are fishing. */
  | { k: 'join'; seat: Seat }
  | { k: 'cast'; seat: Seat; power: number; aim: number }
  /** The reel went round this many times. */
  | { k: 'reel'; seat: Seat; turns: number }
  /** The rod was pulled up. */
  | { k: 'pull'; seat: Seat }
  | { k: 'lean'; seat: Seat; way: Lean };

export interface GameEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  kind: 'cast' | 'splash' | 'nibble' | 'bite' | 'hook' | 'missed' | 'run' | 'snap' | 'loose' | 'land' | 'in' | 'legend' | 'begin' | 'end';
  /** Who it happened to, or null for everybody. */
  seat: Seat | null;
}

export interface Fish {
  id: number;
  kind: Kind;
  weight: number;
  x: number;
  z: number;
  /** Which way it swims, in radians from "to the right", towards the far shore. */
  heading: number;
  goal: readonly [x: number, z: number];
  /** Whose line it is after, or on. */
  after: Seat | null;
  /** Wary of lines until this tick. */
  wary: number;
}

/** `in`: in the hand. `air`: flying. `out`: in the water. `bite`: pull now! `fight`: hooked. */
export type LinePhase = 'in' | 'air' | 'out' | 'bite' | 'fight';

export interface Catch {
  kind: Kind;
  weight: number;
  at: number;
}

export interface Line {
  phase: LinePhase;
  since: number;
  /** Where it is, or where it will come down. */
  x: number;
  z: number;
  /** Which fish is on it, or looking at it. */
  fish: number | null;
  /** While a fish looks at it: when that fish bites. */
  bitesAt: number | null;
  /** How tight it is. At 1 it snaps. */
  tension: number;
  /** Which way the fish is pulling, or null while it rests, and until when. */
  run: -1 | 1 | null;
  until: number;
  lean: Lean;
  /** Turns of the reel that haven't been wound in yet. */
  owed: number;
  /** When it was last wound. */
  woundAt: number;
  catches: readonly Catch[];
  /** How the last one got away, until the next cast. */
  lost: 'snap' | 'loose' | 'missed' | null;
}

export interface LakeState {
  tick: number;
  config: Config;
  phase: 'idle' | 'ready' | 'fishing' | 'over';
  since: number;
  /** Games started, to tell events of one from the next. */
  game: number;
  /** Where all chance comes from. */
  luck: number;
  lines: readonly Line[];
  fish: readonly Fish[];
  nextFish: number;
  legendAt: number | null;
  events: readonly GameEvent[];
}

export const READY = secs(3);
/** With a fish on the line when the time is up, you may still land it, for this long. */
export const EXTRA = secs(10);
/** Seeing the last catch before the results. */
const ENDING = secs(2.5);
/** The nearest and the furthest a cast lands. */
export const NEAREST = 5;
export const FURTHEST = 26;
/** Radians to the side of a cast aimed all the way there. */
const AIM_REACH = 0.56;
/** Where the line is lifted out, or the fish into the hand. */
const LANDED = 1.7;
/** Metres a turn of the reel brings in, without and with a fish. */
const BARE = 2.6;
const LADEN = 2.1;
/** Nobody winds faster than this, in turns a second, and only so much is remembered. */
const FASTEST = 4;
const MOST_OWED = 0.5;
/** Fish notice a line from this far off. */
const NOTICE = 4.2;
export const BITE = secs(1.6);
/** Not wound for this long, a resting fish shakes itself loose. */
const SLACK = secs(7);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function initialLake(config: Config): LakeState {
  return { tick: 0, config, phase: 'idle', since: 0, game: 0, luck: 0, lines: [], fish: [], nextFish: 0, legendAt: null, events: [] };
}

const newLine = (): Line => ({ phase: 'in', since: 0, x: 0, z: 0, fish: null, bitesAt: null, tension: 0, run: null, until: 0, lean: 0, owed: 0, woundAt: 0, catches: [], lost: null });

/** Where along the pier somebody stands. */
export const placeOf = (seat: Seat, people: number): number => (seat - (people - 1) / 2) * Math.min(3, 15.4 / Math.max(1, people - 1));
/** Half the width of the water that fish use, which is what everybody can see. */
export const shore = (z: number): number => 5 + 0.42 * z;
export const airTime = (line: Pick<Line, 'x' | 'z'>): number => secs(0.45 + line.z * 0.022);
export const totalOf = (line: Line): number => line.catches.reduce((sum, c) => sum + c.weight, 0);
export const ticksLeft = (s: LakeState): number => (s.phase === 'fishing' ? Math.max(0, s.since + secs(60 * s.config.minutes) - s.tick) : 0);
/** The time is up, but somebody still has a fish on. */
export const extraTime = (s: LakeState): boolean => s.phase === 'fishing' && ticksLeft(s) === 0;

/** Where a cast from here comes down. */
export function landing(from: number, { power, aim }: { power: number; aim: number }): { x: number; z: number } {
  const d = NEAREST + (FURTHEST - NEAREST) * clamp(power, 0, 1);
  const angle = clamp(aim, -1, 1) * AIM_REACH;
  const z = d * Math.cos(angle);
  return { x: clamp(from + d * Math.sin(angle), -shore(z), shore(z)), z };
}

/** How to cast to come down there. */
export function castTo(from: number, to: { x: number; z: number }): { power: number; aim: number } {
  const dx = to.x - from;
  return { power: clamp((Math.hypot(dx, to.z) - NEAREST) / (FURTHEST - NEAREST), 0, 1), aim: clamp(Math.atan2(dx, to.z) / AIM_REACH, -1, 1) };
}

export function stepLake(prev: LakeState, inputs: readonly Input[]): LakeState {
  const s = new Step(prev);
  for (const i of inputs) s.apply(i);
  s.advance();
  return s.state;
}

/** Whose luck it is: a seat's own number, or a fish's. */
const ofFish = (id: number) => MOST_SEATS + id;

/** One tick, working on copies of whatever it changes. */
class Step {
  state: LakeState;

  constructor(prev: LakeState) {
    this.state = prev;
  }

  // ---------- Small changes ----------

  private set(change: Partial<LakeState>): void {
    this.state = { ...this.state, ...change };
  }
  private setLine(seat: Seat, change: Partial<Line>): void {
    this.set({ lines: this.state.lines.map((l, i) => (i === seat ? { ...l, ...change } : l)) });
  }
  private setFish(id: number, change: Partial<Fish>): void {
    this.set({ fish: this.state.fish.map((f) => (f.id === id ? { ...f, ...change } : f)) });
  }
  private emit(kind: GameEvent['kind'], seat: Seat | null): void {
    const { game, tick, events } = this.state;
    this.set({ events: [...events.slice(-79), { id: `${game}:${seat ?? 'all'}:${kind}:${tick}`, kind, seat }] });
  }
  /**
   * 0 to 1. Everybody, and every fish, has luck of their own for each tick, so somebody's late cast
   * doesn't change what already happened to the others.
   */
  private roll(whose: number): number {
    const n = this.rolls.get(whose) ?? 0;
    this.rolls.set(whose, n + 1);
    const { luck, tick } = this.state;
    return random((luck + Math.imul(tick + 1, 0x9e3779b1)) ^ Math.imul(whose * 16 + n + 1, 0x85ebca6b)).value;
  }
  private readonly rolls = new Map<number, number>();
  private between = (whose: number, lo: number, hi: number) => lo + (hi - lo) * this.roll(whose);
  private hooked(line: Line): Fish | undefined {
    return this.state.fish.find((f) => f.id === line.fish);
  }

  // ---------- What people do ----------

  apply(i: Input): void {
    const { state: s } = this;
    switch (i.k) {
      case 'config':
      case 'stop':
        return void (this.state = { ...initialLake(i.k === 'config' ? i.config : s.config), tick: s.tick, game: s.game });
      case 'start':
        this.state = { ...initialLake(s.config), tick: s.tick, since: s.tick, game: s.game + 1, phase: 'ready', luck: i.seed | 0, lines: Array.from({ length: i.players }, newLine) };
        for (let n = 0; n < 8 + 2 * i.players; n++) this.addFish(false);
        return;
    }
    if (i.k === 'join') {
      if (s.phase === 'ready' || s.phase === 'fishing') while (this.state.lines.length <= i.seat) this.set({ lines: [...this.state.lines, newLine()] });
      return;
    }
    const line = s.lines[i.seat];
    if (!line || s.phase !== 'fishing') return;
    switch (i.k) {
      case 'cast': {
        if (line.phase !== 'in' || extraTime(s)) return;
        this.setLine(i.seat, { phase: 'air', since: s.tick, ...landing(placeOf(i.seat, s.lines.length), i), lost: null, owed: 0 });
        return this.emit('cast', i.seat);
      }
      case 'reel':
        if (line.phase === 'in' || line.phase === 'air') return;
        this.setLine(i.seat, { owed: Math.min(MOST_OWED, line.owed + clamp(i.turns, 0, 1)) });
        if (line.phase === 'bite') this.hook(i.seat);
        return;
      case 'pull':
        return line.phase === 'bite' ? this.hook(i.seat) : undefined;
      case 'lean':
        return this.setLine(i.seat, { lean: i.way });
    }
  }

  private hook(seat: Seat): void {
    const { tick } = this.state;
    this.setLine(seat, { phase: 'fight', since: tick, tension: 0.25, run: null, until: tick + secs(this.between(seat, 0.7, 1.4)), woundAt: tick });
    this.emit('hook', seat);
  }

  // ---------- What happens by itself ----------

  advance(): void {
    const { state: s } = this;
    this.set({ tick: s.tick + 1 });
    if (s.phase === 'idle') return;
    if (s.phase === 'ready' && s.tick - s.since >= READY) {
      this.set({ phase: 'fishing', since: s.tick, legendAt: s.tick + Math.round(secs(60 * s.config.minutes) * 0.55) });
      this.emit('begin', null);
    }
    if (s.phase === 'over') {
      if (s.tick - s.since > ENDING) this.set({ phase: 'idle' });
      return;
    }
    if (s.legendAt !== null && s.tick >= s.legendAt) {
      this.set({ legendAt: null });
      this.addFish(true, true);
      this.emit('legend', null);
    }
    s.lines.forEach((_, seat) => this.moveLine(seat));
    for (const { id } of this.state.fish) this.moveFish(id);
    if (extraTime(this.state)) this.finish();
  }

  /** Only fish that are already hooked still count. */
  private finish(): void {
    const { state: s } = this;
    const late = s.tick - s.since - secs(60 * s.config.minutes);
    if (late < EXTRA && s.lines.some((l) => l.phase === 'fight' || l.phase === 'bite')) return;
    this.set({ phase: 'over', since: s.tick });
    this.emit('end', null);
  }

  private moveLine(seat: Seat): void {
    const { state: s } = this;
    const line = s.lines[seat]!;
    const age = s.tick - line.since;
    if (line.phase === 'in') return;
    if (line.phase === 'air') {
      if (age < airTime(line)) return;
      this.setLine(seat, { phase: 'out', since: s.tick, fish: null, bitesAt: null, woundAt: -Infinity });
      return this.emit('splash', seat);
    }
    if (line.phase === 'bite') {
      if (age < BITE) return;
      this.release(line);
      this.setLine(seat, { phase: 'out', since: s.tick, fish: null, bitesAt: null, lost: 'missed' });
      return this.emit('missed', seat);
    }

    const turns = Math.min(line.owed, FASTEST * DT);
    if (turns > 0) this.setLine(seat, { owed: line.owed - turns, woundAt: s.tick });
    if (line.phase === 'fight') return this.fight(seat, turns);
    this.draw(seat, turns * BARE);
    if (this.near(seat)) {
      this.release(line);
      this.bringIn(seat, line.lost);
      return this.emit('in', seat);
    }
    const fish = this.hooked(line);
    if (fish && line.bitesAt !== null && s.tick >= line.bitesAt && Math.hypot(fish.x - line.x, fish.z - line.z) < 1) {
      this.setLine(seat, { phase: 'bite', since: s.tick, owed: 0, lost: null });
      this.emit('bite', seat);
    }
  }

  /** Brings the line this many metres closer, towards wherever the rod leans. */
  private draw(seat: Seat, metres: number): void {
    if (metres <= 0) return;
    const { x, z, lean } = this.state.lines[seat]!;
    const [dx, dz] = [this.tipOf(seat) + lean * 2.5 * Math.min(1, z / 8) - x, 0.5 - z];
    const d = Math.hypot(dx, dz) || 1;
    this.setLine(seat, { x: x + (dx / d) * metres, z: z + (dz / d) * metres });
  }
  private tipOf = (seat: Seat) => placeOf(seat, this.state.lines.length);
  private near = (seat: Seat) => this.state.lines[seat]!.z <= LANDED;

  /** The line is back in the hand, and the next cast can go. */
  private bringIn(seat: Seat, lost: Line['lost']): void {
    this.setLine(seat, { phase: 'in', since: this.state.tick, fish: null, bitesAt: null, tension: 0, run: null, owed: 0, lost });
  }

  /** The fish swims off, and wants nothing to do with lines for a while. */
  private release(line: Line): void {
    if (line.fish === null) return;
    this.setFish(line.fish, { after: null, wary: this.state.tick + secs(line.phase === 'out' ? 1 : 4), goal: this.somewhere(line.fish, this.hooked(line)!.kind) });
  }

  private fight(seat: Seat, turns: number): void {
    const { state: s } = this;
    const before = s.lines[seat]!;
    const fish = this.hooked(before)!;
    const { fight } = SPECIES[fish.kind];
    let { tension, run, until } = before;

    if (run !== null) {
      // Leaning the other way turns its head: it tires sooner, and the line takes less.
      const turned = before.lean === -run;
      if (turned) until -= 1.5;
      tension += turns * (turned ? 0.1 : 0.3) + DT * (turned ? -0.15 : 0.02 + 0.07 * fight);
      const speed = (0.8 + 1.2 * fight) * (turned ? 0.3 : 1) * DT;
      const z = Math.min(FURTHEST + 1, before.z + speed * 0.75);
      this.setLine(seat, { x: clamp(before.x + run * speed, -shore(z), shore(z)), z });
      this.draw(seat, turns * LADEN * 0.3);
    } else {
      tension += turns * (0.05 + 0.06 * fight) - DT * 0.45;
      this.draw(seat, turns * LADEN * (1 - 0.35 * fight));
    }
    tension = clamp(tension, 0.08, 1);

    if (s.tick >= until) {
      const rests = run !== null;
      run = rests ? null : this.roll(seat) < 0.5 ? -1 : 1;
      until = s.tick + secs(rests ? this.between(seat, 2.6, 4) - 1.5 * fight : this.between(seat, 0.7, 1.1) + 0.9 * fight);
      if (!rests) this.emit('run', seat);
    }
    this.setLine(seat, { tension, run, until });
    const line = this.state.lines[seat]!;

    if (tension >= 1 || (run === null && s.tick - line.woundAt > SLACK)) {
      const lost = tension >= 1 ? 'snap' : 'loose';
      this.release(line);
      this.bringIn(seat, lost);
      return this.emit(lost, seat);
    }
    if (!this.near(seat)) return;
    this.set({ fish: this.state.fish.filter((f) => f.id !== fish.id) });
    this.setLine(seat, { catches: [...line.catches, { kind: fish.kind, weight: fish.weight, at: s.tick }] });
    this.bringIn(seat, null);
    this.emit('land', seat);
    if (fish.kind !== 'sturgeon') this.addFish(true);
  }

  // ---------- Fish ----------

  private somewhere(id: number, kind: Kind): readonly [number, number] {
    const z = this.between(ofFish(id), ...SPECIES[kind].far);
    return [this.between(ofFish(id), -0.92, 0.92) * shore(z), z];
  }

  /** From the side of the lake once a game is going, anywhere before that. */
  private addFish(arriving: boolean, legend = false): void {
    const id = this.state.nextFish;
    const kind = legend ? 'sturgeon' : kindFor(this.roll(ofFish(id)));
    const goal = this.somewhere(id, kind);
    const [x, z] = arriving ? [(goal[0] < 0 ? -1 : 1) * (shore(goal[1]) + 4), goal[1]] : this.somewhere(id, kind);
    const fish: Fish = { id, kind, weight: weightFor(kind, this.roll(ofFish(id))), x, z, heading: Math.atan2(goal[1] - z, goal[0] - x), goal, after: null, wary: 0 };
    this.set({ nextFish: id + 1, fish: [...this.state.fish, fish] });
  }

  private moveFish(id: number): void {
    const { state: s } = this;
    const fish = s.fish.find((f) => f.id === id)!;
    const line = fish.after === null ? null : s.lines[fish.after]!;
    if (line && (line.phase === 'fight' || line.phase === 'bite')) {
      // On the hook it goes where the line goes, looking away from it when it runs.
      const heading = line.run === null ? Math.atan2(-line.z, this.tipOf(fish.after!) - line.x) : Math.atan2(0.75, line.run);
      return this.setFish(id, { x: line.x, z: line.z, heading: turn(fish.heading, heading, 5 * DT) });
    }
    if (!line) this.notice(fish);

    const [gx, gz] = line ? [line.x, line.z] : fish.goal;
    const [dx, dz] = [gx - fish.x, gz - fish.z];
    const d = Math.hypot(dx, dz);
    if (line && line.bitesAt === null && d < 0.9) {
      this.setLine(fish.after!, { bitesAt: s.tick + secs(this.between(ofFish(id), 0.5, 1.9)) });
      this.emit('nibble', fish.after!);
    }
    // It keeps its nose at the hook, not its middle.
    if (line && d < 0.5) return;
    if (!line && d < 0.6) return this.setFish(id, { goal: this.somewhere(id, fish.kind) });
    const heading = turn(fish.heading, Math.atan2(dz, dx), (line ? 4 : 1.6) * DT);
    const speed = (line ? 2.3 : s.tick < fish.wary ? 2 : 0.75) * DT;
    this.setFish(id, { heading, x: fish.x + Math.cos(heading) * speed, z: fish.z + Math.sin(heading) * speed });
  }

  /** The nearest line in the water that no other fish is after may catch its eye, sooner if it moves. */
  private notice(fish: Fish): void {
    const { tick, lines } = this.state;
    if (tick < fish.wary || extraTime(this.state)) return;
    let best: { seat: Seat; d: number } | null = null;
    lines.forEach((l, seat) => {
      if (l.phase !== 'out' || l.fish !== null) return;
      const d = Math.hypot(l.x - fish.x, l.z - fish.z);
      if (d < NOTICE && d < (best?.d ?? Infinity)) best = { seat, d };
    });
    const seen = best as { seat: Seat; d: number } | null;
    if (!seen) return;
    const moving = tick - lines[seen.seat]!.woundAt < secs(0.6);
    if (this.roll(ofFish(fish.id)) > (moving ? 0.045 : 0.02)) return;
    this.setFish(fish.id, { after: seen.seat });
    this.setLine(seen.seat, { fish: fish.id, bitesAt: null });
  }
}

function turn(from: number, to: number, most: number): number {
  const by = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + clamp(by, -most, most);
}

/** Everybody by what they caught, the most first. */
export function ranking(s: LakeState): { seat: Seat; total: number; count: number }[] {
  return s.lines.map((l, seat) => ({ seat, total: totalOf(l), count: l.catches.length })).sort((a, b) => b.total - a.total || a.seat - b.seat);
}

export function biggest(s: LakeState): (Catch & { seat: Seat }) | null {
  const all = s.lines.flatMap((l, seat) => l.catches.map((c) => ({ ...c, seat })));
  return all.sort((a, b) => b.weight - a.weight || a.at - b.at)[0] ?? null;
}

/** Whether a game has run to its end, rather than been stopped or never begun. */
export const finished = (s: LakeState): boolean => s.phase === 'idle' && s.lines.length > 0;
