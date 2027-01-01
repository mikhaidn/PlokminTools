/** A match: some rounds, each a page that gets smaller until one fighter is left on it. Pure, apart from the chance it is given. */
import { USUAL, ticksOf, type Feel } from './feel.ts';
import { fight, type Fighter, type Happening, type Take, type Thump } from './fight.ts';
import { HALF, keepAnywhere, LAYOUTS, paperIn, reachOf, starts, type Layout, type Paper } from './paper.ts';
import { trace, type Stroke, type Track } from './pen.ts';
import { plan, thump, type Roll, type Skill } from './rival.ts';

/**
 * `look` at where everybody is, `draw`, and the `roll` of what came of it, until one is left. Then the `tally`, and the next
 * round. After the last one it is `over`.
 */
export type Phase = 'off' | 'look' | 'draw' | 'roll' | 'tally' | 'over';

/** What somebody hands in: a stroke, or where they thump the page when they are out. */
export type Drawn = { stroke: Stroke } | { thump: Thump };

export interface Player {
  points: number;
  kos: number;
  /** Knocked somebody off while out themselves. */
  haunts: number;
  blocks: number;
  hits: number;
  clashes: number;
  /** Times somebody just missed them. */
  close: number;
  taken: number;
  /** Walked off without anybody's help, or on with a plan that no longer fitted. */
  walks: number;
  rounds: number;
}
const nobody = (): Player => ({ points: 0, kos: 0, haunts: 0, blocks: 0, hits: 0, clashes: 0, close: 0, taken: 0, walks: 0, rounds: 0 });

/** Something worth a panel on the last page. */
export interface Moment {
  round: number;
  what: Happening;
  take: Take;
  paper: Paper;
  weight: number;
}

export interface Settings {
  rounds: number;
  feel: Feel;
}
/** For the last one standing. Everybody they sent off counts one more. */
const LAST = 2;
/** When it is level after the last page, they play on, but not for ever. */
const MOST_EXTRA = 2;
const MOST_MOMENTS = 5;

export class Match {
  phase: Phase = 'off';
  /** Counting from 1. */
  round = 0;
  /** Counting from 0. */
  beat = 0;
  layout: Layout = LAYOUTS[0]!;
  paper: Paper = LAYOUTS[0]!.panels;
  fighters: Fighter[] = [];
  players: (Player | null)[] = [];
  /** What everybody means to do, and what comes of it. */
  tracks: (Track | null)[] = [];
  take: Take | null = null;
  /** Who was the last one left in the round that just ended. */
  last: number | null = null;
  /** What everybody got for it. */
  gained: number[] = [];
  winners: number[] = [];
  moments: Moment[] = [];
  readonly settings: Settings;
  private readonly roll: Roll;
  private readonly coms = new Map<number, Skill>();
  private readonly drawn = new Map<number, Drawn>();
  private readonly seen: string[] = [];

  constructor(settings: Partial<Settings>, roll: Roll = Math.random) {
    this.settings = { rounds: 5, feel: USUAL, ...settings };
    this.roll = roll;
  }

  /** Takes part from the next round on. */
  enter(seat: number, com?: Skill): void {
    while (this.players.length <= seat) this.players.push(null);
    this.players[seat] ??= nobody();
    if (com) this.coms.set(seat, com);
    else this.coms.delete(seat);
    while (this.fighters.length < this.players.length) this.fighters.push({ x: 0, y: 0, hurt: 0, on: false });
  }
  /** Nobody draws for them any more. Their points stay, in case they come back. */
  leave(seat: number): void {
    this.coms.delete(seat);
    this.gone.add(seat);
  }
  back(seat: number): void {
    this.gone.delete(seat);
  }
  private readonly gone = new Set<number>();
  /** How many started this round. The page is for that many, whoever comes or goes meanwhile. */
  private many = 0;

  get seats(): number[] {
    return this.players.flatMap((p, seat) => (p && !this.gone.has(seat) ? [seat] : []));
  }
  isCom(seat: number): boolean {
    return this.coms.has(seat);
  }
  /** Everything counts twice on the last page. */
  get double(): boolean {
    return this.round >= this.settings.rounds && this.settings.rounds > 1;
  }
  get left(): number[] {
    return this.fighters.flatMap((f, i) => (f.on ? [i] : []));
  }

  // ---------- One round ----------

  newRound(): void {
    const here = this.seats;
    this.many = here.length;
    this.round++;
    this.beat = 0;
    this.last = null;
    this.take = null;
    // The first page is the one that everybody can read, and after that they come in any order, each once before any comes again.
    const fit = LAYOUTS.filter((l) => l.fewest <= here.length);
    if (fit.every((l) => this.seen.includes(l.id))) this.seen.length = 0;
    const fresh = fit.filter((l) => !this.seen.includes(l.id));
    this.layout = this.round === 1 ? LAYOUTS[0]! : fresh[Math.floor(this.roll() * fresh.length)]!;
    this.seen.push(this.layout.id);
    // Who starts where changes every time.
    const spots = starts(this.layout, here.length, this.roll() * here.length);
    this.fighters = this.players.map(() => ({ x: 0, y: 0, hurt: 0, on: false }));
    here.forEach((seat, i) => {
      this.fighters[seat] = { ...spots[i]!, hurt: 0, on: true };
      this.players[seat]!.rounds++;
    });
    this.look();
  }
  private look(): void {
    this.phase = 'look';
    this.paper = paperIn(this.layout, this.beat, this.many);
    this.drawn.clear();
    // The page has shrunk, and everybody shuffles up.
    this.fighters = this.fighters.map((f) => (f.on ? { ...f, ...keepAnywhere(this.paper, f.x, f.y, 1) } : f));
  }
  /** The page as it will be after this. */
  get next(): Paper {
    return paperIn(this.layout, this.beat + 1, this.many);
  }

  /** How far the page went when this round began. */
  get reach(): number {
    return reachOf(paperIn(this.layout, 0, this.many));
  }

  draw(): void {
    this.phase = 'draw';
  }
  /** False when it isn't wanted: too late, twice, or from somebody who can't. */
  put(seat: number, drawn: Drawn): boolean {
    if ((this.phase !== 'draw' && !(this.phase === 'look' && this.coms.has(seat))) || this.drawn.has(seat) || !this.players[seat]) return false;
    if ('stroke' in drawn !== (this.fighters[seat]?.on ?? false)) return false;
    this.drawn.set(seat, drawn);
    return true;
  }
  /** Who hasn't handed in anything yet. */
  get missing(): number[] {
    return this.seats.filter((seat) => !this.drawn.has(seat));
  }
  /** Has one computer player make up its mind. They take a while over it, so do one at a time. */
  think(): boolean {
    const seat = this.missing.find((s) => this.coms.has(s));
    if (seat === undefined) return false;
    const { feel } = this.settings;
    if (this.fighters[seat]!.on) this.drawn.set(seat, { stroke: plan(seat, this.fighters, this.paper, feel, this.coms.get(seat)!, this.roll).stroke });
    else {
      const at = thump(this.fighters, this.paper, feel, this.roll);
      this.drawn.set(seat, { thump: at ?? { x: 0, y: 0, tick: 0 } });
    }
    return true;
  }

  /** Everybody does what they drew. */
  act(): Take {
    while (this.think());
    const { feel } = this.settings;
    const given = this.fighters.map((_, seat) => this.drawn.get(seat));
    this.tracks = this.fighters.map((f, seat) => {
      const d = given[seat];
      return f.on && d && 'stroke' in d ? trace(f, d.stroke, this.paper, feel) : null;
    });
    this.take = fight(this.fighters, this.tracks, given.map((d) => (d && 'thump' in d ? d.thump : null)), this.paper, feel);
    this.phase = 'roll';
    return this.take;
  }

  /** Call it once everybody has seen what happened. */
  settle(): void {
    const take = this.take!;
    this.count(take);
    const before = this.fighters;
    this.fighters = take.after.map((f) => ({ ...f }));
    const left = this.left.filter((seat) => !this.gone.has(seat));
    if (left.length > 1 || (left.length === 1 && before.filter((f) => f.on).length === 1 && this.seats.length === 1)) {
      this.beat++;
      this.look();
      return;
    }
    // If everybody went off, whoever held on longest was the last.
    this.last = left[0] ?? take.out.at(-1) ?? null;
    if (this.last !== null) this.give(this.last, LAST);
    this.phase = 'tally';
  }

  private give(seat: number, points: number): void {
    const p = this.players[seat];
    if (!p) return;
    const worth = points * (this.double ? 2 : 1);
    p.points += worth;
    this.gained[seat] = (this.gained[seat] ?? 0) + worth;
  }
  private count(take: Take): void {
    if (this.beat === 0) this.gained = [];
    for (const what of take.happenings) {
      const by = what.by === null ? null : this.players[what.by];
      if (what.kind === 'hit' && by) {
        by.hits++;
        this.players[what.who]!.taken++;
      } else if (what.kind === 'block') this.players[what.who]!.blocks++;
      else if (what.kind === 'clash') for (const seat of [what.by, what.who]) this.players[seat]!.clashes++;
      else if (what.kind === 'slam') for (const seat of what.on) this.players[seat]!.taken++;
      else if (what.kind === 'close') this.players[what.who]!.close++;
      else if (what.kind === 'out') {
        if (what.walked) this.players[what.who]!.walks++;
        if (what.by !== null && by) {
          by.kos++;
          if (!this.fighters[what.by]!.on) by.haunts++;
          this.give(what.by, 1);
        }
      }
      this.remember(what, take);
    }
  }
  private remember(what: Happening, take: Take): void {
    const weight = what.kind === 'out' ? (what.walked ? 4.5 : 0) : what.kind === 'slam' ? what.on.length * 1.4 + (what.ghost ? 1 : 0) : what.kind === 'close' ? 0.6 : what.kind === 'block' ? 2.2 : what.kind === 'clash' ? 1.8 : 1.5;
    // Whatever sent somebody off is what to remember, not the falling.
    const sent = take.happenings.filter((h) => h.kind === 'out' && !h.walked && h.tick > what.tick && h.tick < what.tick + 50 && ((what.kind === 'hit' && h.who === what.who) || (what.kind === 'block' && h.who === what.by) || (what.kind === 'slam' && what.on.includes(h.who)))).length;
    const moment = { round: this.round, what, take, paper: this.paper, weight: weight + sent * 2.5 + this.roll() * 0.8 };
    if (moment.weight < 1) return;
    // One panel for each fight is enough.
    const same = this.moments.findIndex((m) => m.take === take);
    if (same >= 0) {
      if (this.moments[same]!.weight < moment.weight) this.moments[same] = moment;
    } else this.moments.push(moment);
    this.moments.sort((a, b) => b.weight - a.weight);
    this.moments.length = Math.min(MOST_MOMENTS, this.moments.length);
  }

  /** From the tally to the next round, or to the end. */
  turn(): void {
    const most = Math.max(...this.seats.map((s) => this.players[s]!.points));
    const ahead = this.seats.filter((s) => this.players[s]!.points === most);
    if (this.round < this.settings.rounds || (ahead.length > 1 && this.round < this.settings.rounds + MOST_EXTRA && this.settings.rounds > 1)) return this.newRound();
    this.winners = ahead;
    this.phase = 'over';
  }
}

/** Checks what another device says somebody drew. */
export function readDrawn(data: unknown, feel: Feel): Drawn | null {
  const d = data as { stroke?: unknown; thump?: unknown } | null;
  if (typeof d !== 'object' || d === null) return null;
  const near = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) <= HALF * 3;
  if (Array.isArray(d.stroke)) {
    // Two numbers for every tick, and null while the finger is up.
    const flat = d.stroke as unknown[];
    if (flat.length > ticksOf(feel) * 2 || flat.length % 2) return null;
    const stroke = [];
    for (let i = 0; i < flat.length; i += 2) {
      const [x, y] = [flat[i], flat[i + 1]];
      if (x === null && y === null) stroke.push(null);
      else if (near(x) && near(y)) stroke.push({ x, y });
      else return null;
    }
    return { stroke };
  }
  const t = d.thump as Partial<Thump> | undefined;
  return t && near(t.x) && near(t.y) && Number.isInteger(t.tick) && t.tick! >= 0 && t.tick! <= ticksOf(feel) ? { thump: { x: t.x, y: t.y, tick: t.tick! } } : null;
}
const short = (v: number): number => Math.round(v * 100) / 100;
export const packDrawn = (d: Drawn): unknown =>
  'thump' in d ? { thump: { x: short(d.thump.x), y: short(d.thump.y), tick: d.thump.tick } } : { stroke: d.stroke.flatMap((f) => (f ? [short(f.x), short(f.y)] : [null, null])) };
