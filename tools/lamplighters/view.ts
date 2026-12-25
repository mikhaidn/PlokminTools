/** What a phone gets to see, and what it may ask for. There is nothing to hide, but both come from another device. Pure. */
import type { Seat } from '../../src/motion/seats.ts';
import { TOWN } from './map.ts';
import { waitText, wayText, type Names, type Words } from './text.ts';
import { here, lightOf, seatsIn, watching, type Phase, type Town } from './town.ts';

export interface Way extends Words {
  way: readonly number[];
}
/** What this player can do now. `whom` are seats. */
export type Choice =
  | { k: 'throw' }
  | { k: 'take'; ways: readonly Way[] }
  | { k: 'challenge' | 'bet'; whom: readonly Seat[] }
  | null;

export interface Pawn {
  seat: Seat;
  name: string;
  place: number;
  matches: number;
  light: number;
}
/** What is drawn of the town. */
export interface Sight {
  phase: Phase;
  round: number;
  rounds: number;
  pawns: readonly Pawn[];
  lamps: readonly { at: number; owner: Seat | null; price: number }[];
  cat: number;
}
export interface View extends Sight, Words {
  me: Seat;
  die: number | null;
  choice: Choice;
}

export type Ask =
  | { k: 'throw' }
  /** One of the ways, or one of `whom`, by where it is in the list. */
  | { k: 'pick'; i: number }
  /** From a gamepad at the big screen: go through what there is to pick, and pick it. */
  | { k: 'turn'; by: -1 | 1 }
  | { k: 'go' };

export function choiceFor(t: Town, seat: Seat, name: Names): Choice {
  if (!t.walkers[seat]) return null;
  const plan = t.plans[seat];
  if (t.phase === 'plan' && !plan) return { k: 'throw' };
  if (t.phase === 'plan' && plan?.take === null) return { k: 'take', ways: plan.ways.map((way) => ({ way, ...wayText(t, seat, way, name) })) };
  if (t.phase === 'challenge' && t.challenger === seat) return { k: 'challenge', whom: here(t).filter((s) => s !== seat) };
  if (t.phase === 'bet' && watching(t).includes(seat) && !t.duel!.bets.has(seat)) return { k: 'bet', whom: [t.duel!.from, t.duel!.to] };
  return null;
}

export const sightOf = (t: Town, name: Names): Sight => ({
  phase: t.phase, round: t.round, rounds: t.rounds, cat: t.cat,
  pawns: seatsIn(t).map((seat) => ({ seat, name: name(seat), place: t.walkers[seat]!.place, matches: t.walkers[seat]!.matches, light: lightOf(t, seat) })),
  lamps: [...t.lamps].map(([at, lamp]) => ({ at, ...lamp })),
});

const PROMPTS: Record<NonNullable<Choice>['k'], Words> = {
  throw: { title: 'Throw your die', detail: '' },
  take: { title: 'Which way?', detail: '' },
  challenge: { title: 'Who will you duel with?', detail: '' },
  bet: { title: 'Who wins?', detail: 'A right guess is worth 3 matches' },
};

export function viewFor(t: Town, me: Seat, name: Names): View {
  const choice = choiceFor(t, me, name);
  return { ...sightOf(t, name), me, die: t.phase === 'plan' ? (t.plans[me]?.die ?? null) : null, choice, ...(choice ? PROMPTS[choice.k] : waitText(t, me, name)) };
}

// ---------- Reading ----------

type Loose = Record<string, unknown>;
const thing = (v: unknown): v is Loose => typeof v === 'object' && v !== null;
const whole = (v: unknown, most: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= most;
const seat = (v: unknown): v is Seat => whole(v, 7);
const place = (v: unknown): v is number => whole(v, TOWN.length - 1);
const words = (v: unknown): v is string => typeof v === 'string' && v.length <= 300;
const list = <T>(v: unknown, ok: (x: unknown) => x is T, most = 40): v is T[] => Array.isArray(v) && v.length <= most && v.every(ok);

const isPawn = (v: unknown): v is Pawn => thing(v) && seat(v.seat) && words(v.name) && place(v.place) && whole(v.matches, 9999) && whole(v.light, 99);
const isLamp = (v: unknown): v is Sight['lamps'][number] => thing(v) && place(v.at) && (v.owner === null || seat(v.owner)) && whole(v.price, 99);
const isWay = (v: unknown): v is Way => thing(v) && list(v.way, place, 6) && v.way.length > 0 && words(v.title) && words(v.detail);
function isChoice(v: unknown): v is Choice {
  if (v === null) return true;
  if (!thing(v)) return false;
  return v.k === 'throw' || (v.k === 'take' && list(v.ways, isWay)) || ((v.k === 'challenge' || v.k === 'bet') && list(v.whom, seat, 8));
}

export function readView(data: unknown): View | null {
  if (!thing(data)) return null;
  const { me, die, choice, title, detail, phase, round, rounds, pawns, lamps, cat } = data;
  const ok = seat(me) && (die === null || whole(die, 6)) && isChoice(choice) && words(title) && words(detail) && words(phase) && whole(round, 99) && whole(rounds, 99) && list(pawns, isPawn, 8) && list(lamps, isLamp) && place(cat);
  return ok ? ({ me, die, choice, title, detail, phase, round, rounds, pawns, lamps, cat } as View) : null;
}

export function readAsk(data: unknown): Ask | null {
  if (!thing(data)) return null;
  if (data.k === 'throw' || data.k === 'go') return { k: data.k };
  if (data.k === 'pick' && whole(data.i, 40)) return { k: 'pick', i: data.i };
  return data.k === 'turn' && (data.by === -1 || data.by === 1) ? { k: 'turn', by: data.by } : null;
}
