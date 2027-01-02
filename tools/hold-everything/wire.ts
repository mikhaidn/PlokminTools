/** What the big screen and a phone say to each other in the Game Lobby. Both check what arrives. Pure. */
import { DIALS, USUAL, type Feel } from './feel.ts';
import { JOBS, type JobId } from './jobs.ts';
import type { Line } from './line.ts';
import type { Phase } from './shift.ts';

const PHASES: readonly Phase[] = ['look', 'draw', 'set', 'roll', 'tally', 'over'];

/** Everything a phone has to know, whole every time, so that one that comes back is never behind. */
export interface PadView {
  k: 'view';
  phase: Phase;
  turn: number;
  title: string;
  text: string;
  job: JobId;
  level: number;
  seed: number;
  /** Whether this phone draws this time. */
  on: boolean;
  /** How long its line can be. */
  ink: number;
  /** How far into the drawing it is, in ms. */
  at: number;
  ghosts: Line[];
  feel: Feel;
}
/** What the others have so far, by seat. Only what is new. */
export interface PadLines {
  k: 'lines';
  turn: number;
  lines: [seat: number, line: Line][];
}
export interface Jolt {
  k: 'jolt';
  force: number;
}
/** The picture at the end, in pieces that fit through the connection. */
export interface Piece {
  k: 'piece';
  at: number;
  of: number;
  data: string;
}
export type ToPad = PadView | PadLines | Jolt | Piece;
/** What somebody has drawn so far. */
export interface FromPad {
  k: 'line';
  turn: number;
  /** Counts up, because the quick ones can overtake each other. */
  n: number;
  line: Line;
  up: boolean;
}

/** As long as a message may be, with room to spare. */
const PIECE = 48_000;
const MOST_PIECES = 30;
/** More numbers than this is not a line by a finger with so much ink. */
const MOST_NUMBERS = 1200;
export const pieces = (url: string): Piece[] => Array.from({ length: Math.ceil(url.length / PIECE) }, (_, at) => ({ k: 'piece', at, of: Math.ceil(url.length / PIECE), data: url.slice(at * PIECE, (at + 1) * PIECE) }));
/** Only a picture, whatever else somebody might send. */
export const isPicture = (url: string): boolean => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url);

const isLine = (v: unknown): v is Line => Array.isArray(v) && v.length <= MOST_NUMBERS && v.length % 2 === 0 && v.every((n) => typeof n === 'number' && Math.abs(n) <= 20);
const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;
const isCount = (v: unknown, most = 2 ** 31): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= most;
const isSize = (v: unknown, most: number): v is number => typeof v === 'number' && v >= 0 && v <= most;
const record = (v: unknown) => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null);

export function readFromPad(data: unknown): FromPad | null {
  const d = record(data);
  return d?.k === 'line' && isCount(d.turn) && isCount(d.n) && isLine(d.line) && typeof d.up === 'boolean' ? { k: 'line', turn: d.turn, n: d.n, line: d.line, up: d.up } : null;
}

export function readToPad(data: unknown): ToPad | null {
  const d = record(data);
  if (!d) return null;
  if (d.k === 'jolt') return isSize(d.force, 1) ? { k: 'jolt', force: d.force } : null;
  if (d.k === 'piece') return isCount(d.at) && isCount(d.of, MOST_PIECES) && d.at < d.of && isText(d.data, PIECE) ? { k: 'piece', at: d.at, of: d.of, data: d.data } : null;
  if (d.k === 'lines') {
    const ok = isCount(d.turn) && Array.isArray(d.lines) && d.lines.length <= 16 && d.lines.every((l) => Array.isArray(l) && l.length === 2 && isCount(l[0], 15) && isLine(l[1]));
    return ok ? { k: 'lines', turn: d.turn as number, lines: d.lines as PadLines['lines'] } : null;
  }
  const phase = PHASES.find((p) => p === d.phase);
  const job = JOBS.find((j) => j === d.job);
  if (d.k !== 'view' || !phase || !job || !isCount(d.turn) || !isText(d.title, 200) || !isText(d.text, 400) || !isCount(d.level, 99) || !isCount(d.seed)) return null;
  if (typeof d.on !== 'boolean' || !isSize(d.ink, 500) || !isSize(d.at, 1e7) || !Array.isArray(d.ghosts) || d.ghosts.length > 16 || !d.ghosts.every(isLine)) return null;
  const feel = { ...USUAL };
  const told = record(d.feel) ?? {};
  for (const { id, from, to } of DIALS) {
    const v = told[id];
    if (typeof v !== 'number' || !(v >= from && v <= to)) return null;
    feel[id] = v;
  }
  return { k: 'view', phase, turn: d.turn, title: d.title, text: d.text, job, level: d.level, seed: d.seed, on: d.on, ink: d.ink, at: d.at, ghosts: d.ghosts, feel };
}
