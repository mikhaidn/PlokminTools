/** What a phone and the big screen say to each other during a race. It comes from another device, so it is checked. Pure. */
import { LONGEST_NAME } from '../../src/motion/protocol.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { isMountain } from './mountains.ts';
import type { Phase, Race, Report } from './race.ts';

/** To the big screen. */
export type Said = { k: 'at' } & Report;
/** To a phone: how the race is going, and its own snowman in case it has lost him. Also for whoever comes in late or again. */
export interface News {
  k: 'race';
  mountain: string;
  phase: Phase;
  held: boolean;
  left: number;
  spent: number;
  people: readonly { seat: Seat; name: string }[];
  winners: readonly Seat[];
  you: Report | null;
}
export interface Spot {
  seat: Seat;
  t: number;
  x: number;
  y: number;
  hx: number;
  hy: number;
  rest: number;
}
/** Where everybody is, many times a second. */
export interface Spots {
  k: 'all';
  left: number;
  at: readonly Spot[];
}

const PHASES: readonly unknown[] = ['off', 'ready', 'go', 'over'] satisfies Phase[];
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const ms = (v: unknown): v is number => num(v, 0, 1e12);
const seat = (v: unknown): v is Seat => num(v, 0, MOST_SEATS - 1) && Number.isInteger(v);
/** As far as anything on the mountain can be. */
const metres = (...all: unknown[]): boolean => all.every((v) => num(v, -100, 200));
const short = (v: number): number => Math.round(v * 1000) / 1000;

function readReport(data: unknown): Report | null {
  const r = data as Partial<Report> | null;
  if (typeof r !== 'object' || r === null) return null;
  const { t, x, y, hx, hy, rest, best, falls, top } = r;
  if (!ms(t) || !metres(x, y, hx, hy, rest, best) || !num(falls, 0, 1e6) || typeof top !== 'boolean') return null;
  return { t, x, y, hx, hy, rest, best, falls, top } as Report;
}
function packReport({ t, x, y, hx, hy, rest, best, falls, top }: Report): Report {
  return { t: short(t), x: short(x), y: short(y), hx: short(hx), hy: short(hy), rest: short(rest), best: short(best), falls, top };
}

export const packSaid = (r: Report): Said => ({ k: 'at', ...packReport(r) });
export function readSaid(data: unknown): Report | null {
  return (data as { k?: unknown } | null)?.k === 'at' ? readReport(data) : null;
}

export function packNews(race: Race, held: boolean, people: News['people'], to: Seat): News {
  const you = race.runners[to];
  return { k: 'race', mountain: race.mountain, phase: race.phase, held, left: Math.round(race.left), spent: Math.round(race.spent), people, winners: race.winners, you: you ? packReport(you) : null };
}
/** Everything in one row of numbers each, because there are so many of these. */
export function packSpots(race: Race): unknown {
  return { k: 'all', left: Math.round(race.left), at: race.runners.flatMap((r, s) => (r ? [[s, r.t, r.x, r.y, r.hx, r.hy, r.rest].map(short)] : [])) };
}

export function readToPhone(data: unknown): News | Spots | null {
  const m = data as Record<string, unknown> | null;
  if (typeof m !== 'object' || m === null || !ms(m.left)) return null;
  if (m.k === 'all') {
    if (!Array.isArray(m.at)) return null;
    const at: Spot[] = [];
    for (const row of m.at as unknown[]) {
      const [s, t, x, y, hx, hy, rest] = Array.isArray(row) ? (row as unknown[]) : [];
      if (!seat(s) || !ms(t) || !metres(x, y, hx, hy, rest)) return null;
      at.push({ seat: s, t, x, y, hx, hy, rest } as Spot);
    }
    return { k: 'all', left: m.left, at };
  }
  if (m.k !== 'race' || (!isMountain(m.mountain) && m.phase !== 'off') || !PHASES.includes(m.phase) || typeof m.held !== 'boolean' || !ms(m.spent)) return null;
  if (!Array.isArray(m.winners) || !m.winners.every(seat) || !Array.isArray(m.people)) return null;
  const people = (m.people as Partial<News['people'][number]>[]).filter((p): p is News['people'][number] => seat(p?.seat) && typeof p.name === 'string' && p.name.length <= LONGEST_NAME * 4);
  return { k: 'race', mountain: String(m.mountain), phase: m.phase as Phase, held: m.held, left: m.left, spent: m.spent, people, winners: m.winners as Seat[], you: readReport(m.you) };
}
