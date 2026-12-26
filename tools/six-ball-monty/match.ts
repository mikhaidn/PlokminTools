/** Everybody's tables at once: who sends eight-balls to whom, how fast it goes, and who is still in. Pure. */
import { act, freshTable, stepTable, TICKS, type Act, type Happening, type Table } from './table.ts';

export const MOST = 8;
export type Player = number;
/** Monty is the computer. */
export type Kind = 'person' | 'monty';
export const PACES = ['easy', 'normal', 'quick'] as const;
export type Pace = (typeof PACES)[number];

/** Rows a second: at the start, and how many more after every minute. */
const SPEED: Readonly<Record<Pace, readonly [number, number]>> = { easy: [0.8, 0.5], normal: [1.4, 0.9], quick: [2.6, 1.8] };
/** Nobody can follow anything faster. */
const FASTEST = 16;
/** After this long the house wants its tables back: everybody gets eight-balls, and more of them as time goes on. */
export const HOUSE_AFTER = 150 * TICKS;
const HOUSE_EVERY = 9 * TICKS;
const HOUSE_BALLS = 3;

export const READY = 2 * TICKS;
export const OVER = 5 * TICKS;
/** How long balls fly from one table to another. */
export const FLIGHT = 50;
/** How long what has happened stays in the state. A late press can bring it back or take it away for half as long. */
const REMEMBER = 60;

export type Input =
  | { k: 'start'; kinds: readonly Kind[]; pace: Pace; seed: number }
  | { k: 'stop' }
  | { k: 'act'; player: Player; act: Act };

export type MatchEvent = { id: string; tick: number; player: Player } & (
  | Exclude<Happening, { kind: 'attack' }>
  /** `to` is null with nobody there to get them. */
  | (Extract<Happening, { kind: 'attack' }> & { to: Player | null })
  | { kind: 'drop' }
  | { kind: 'turn' }
  | { kind: 'go' }
  | { kind: 'house' }
  | { kind: 'over' }
);

export interface Side {
  readonly kind: Kind;
  readonly table: Table;
  /** Whose turn it is to get something from this player: around the room, so nobody is picked on. */
  readonly next: Player;
  /** 1 is the winner. Null while still in. */
  readonly place: number | null;
}

export interface Match {
  readonly tick: number;
  readonly phase: 'idle' | 'ready' | 'play' | 'over';
  /** Ticks in this phase. */
  readonly clock: number;
  readonly pace: Pace;
  readonly seed: number;
  /** Still there after a match, until the next. */
  readonly sides: readonly Side[];
  readonly events: readonly MatchEvent[];
}

export const initialMatch = (): Match => ({ tick: 0, phase: 'idle', clock: 0, pace: 'normal', seed: 1, sides: [], events: [] });

/** Rows a tick, this long after the start. */
export function speedAt(pace: Pace, clock: number): number {
  const [first, more] = SPEED[pace];
  return Math.min(FASTEST, first + (more * clock) / (60 * TICKS)) / TICKS;
}

export const standing = (m: Pick<Match, 'sides'>): Player[] => m.sides.flatMap((s, p) => (s.place === null ? [p] : []));
/** Whoever came first. Alone, nobody beat anybody. */
export const winnersOf = (m: Pick<Match, 'phase' | 'sides'>): Player[] => (m.sides.length > 1 && m.phase !== 'play' && m.phase !== 'ready' ? m.sides.flatMap((s, p) => (s.place === 1 ? [p] : [])) : []);
/** Whoever gets the next thing this player sends. */
export function targetOf(m: Pick<Match, 'sides'>, from: Player): Player | null {
  const others = standing(m).filter((p) => p !== from);
  return others.find((p) => p >= m.sides[from]!.next) ?? others[0] ?? null;
}

export function stepMatch(before: Match, inputs: readonly Input[]): Match {
  const tick = before.tick + 1;
  const events = before.events.filter((e) => e.tick > tick - REMEMBER);
  let count = 0;
  const tell = (player: Player, what: object) => events.push({ id: `${tick}/${count++}`, tick, player, ...what } as MatchEvent);
  let m: Match = { ...before, tick, clock: before.clock + 1, events };

  for (const input of inputs) {
    if (input.k === 'start') {
      const { kinds, pace, seed } = input;
      m = { ...m, phase: 'ready', clock: 0, pace, seed, sides: kinds.map((kind, p): Side => ({ kind, table: freshTable(seed), next: (p + 1) % kinds.length, place: null })) };
    } else if (input.k === 'stop') m = { ...m, phase: 'idle', clock: 0, sides: [] };
    else if (m.phase === 'play' || (m.phase === 'ready' && input.act.do === 'soft')) {
      const side = m.sides[input.player];
      if (!side || side.place !== null) continue;
      const table = act(side.table, input.act);
      if (table === side.table) continue;
      if (input.act.do === 'drop') tell(input.player, { kind: 'drop' });
      if (input.act.do === 'turn') tell(input.player, { kind: 'turn' });
      m = { ...m, sides: m.sides.map((s, p) => (p === input.player ? { ...s, table } : s)) };
    }
  }

  if (m.phase === 'ready' && m.clock >= READY) {
    tell(0, { kind: 'go' });
    return { ...m, phase: 'play', clock: 0 };
  }
  if (m.phase === 'over' && m.clock >= OVER) return { ...m, phase: 'idle', clock: 0 };
  if (m.phase !== 'play') return m;

  const around = { tick, seed: m.seed, speed: speedAt(m.pace, m.clock) };
  const sides = [...m.sides];
  const attacks: { from: Player; what: Extract<Happening, { kind: 'attack' }> }[] = [];
  const fell: Player[] = [];
  m.sides.forEach((side, p) => {
    if (side.place !== null) return void (sides[p] = { ...side, table: stepTable(side.table, around).table });
    const { table, happened } = stepTable(side.table, around);
    sides[p] = { ...side, table };
    for (const what of happened) {
      if (what.kind === 'attack') attacks.push({ from: p, what });
      else tell(p, what);
      if (what.kind === 'out') fell.push(p);
    }
  });
  // Those who go out together share a place.
  const left = standing({ sides }).length - fell.length;
  for (const p of fell) sides[p] = { ...sides[p]!, place: left + 1 };

  for (const { from, what } of attacks) {
    const to = targetOf({ sides }, from);
    tell(from, { ...what, to });
    if (to === null) continue;
    sides[from] = { ...sides[from]!, next: (to + 1) % sides.length };
    owe(sides, to, what.balls, what.trick, tick + FLIGHT);
  }
  const late = m.clock - HOUSE_AFTER;
  if (sides.length > 1 && late >= 0 && late % HOUSE_EVERY === 0) {
    tell(0, { kind: 'house' });
    for (const p of standing({ sides })) owe(sides, p, HOUSE_BALLS + Math.floor(late / HOUSE_EVERY / 3), false, tick + FLIGHT);
  }

  m = { ...m, sides };
  if (left > (sides.length > 1 ? 1 : 0)) return m;
  tell(standing(m)[0] ?? fell[0] ?? 0, { kind: 'over' });
  return { ...m, phase: 'over', clock: 0, sides: sides.map((s) => (s.place === null ? { ...s, place: 1 } : s)) };
}

function owe(sides: Side[], to: Player, balls: number, trick: boolean, at: number): void {
  const side = sides[to]!;
  sides[to] = { ...side, table: { ...side.table, due: [...side.table.due, { balls, trick, at }] } };
}
