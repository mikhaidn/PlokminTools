/** What the big screen and a phone say to each other in the Game Lobby. Both check what arrives. Pure. */
import { DIALS, USUAL, type Feel } from './feel.ts';
import type { Fighter } from './fight.ts';
import { HALF, type Paper } from './paper.ts';

export type PadPhase = 'wait' | 'look' | 'draw' | 'watch' | 'tally' | 'over';
const PHASES: readonly PadPhase[] = ['wait', 'look', 'draw', 'watch', 'tally', 'over'];

/** Everything a phone has to know, whole every time, so that one that comes back is never behind. */
export interface PadView {
  k: 'view';
  phase: PadPhase;
  title: string;
  text: string;
  paper: Paper;
  next: Paper;
  /** How far the page went at the start of this round, so that it is shown as large as it is there. */
  reach: number;
  fighters: readonly Fighter[];
  feel: Feel;
}
/** Shakes the phone: 0 to 1. */
export interface Jolt {
  k: 'jolt';
  force: number;
}
/** The printed page, in pieces that fit through the connection. */
export interface Piece {
  k: 'comic';
  at: number;
  of: number;
  data: string;
}
export type ToPad = PadView | Jolt | Piece;

/** As long as a message may be, with room to spare. */
const PIECE = 48_000;
const MOST_PIECES = 30;
export const pieces = (url: string): Piece[] => Array.from({ length: Math.ceil(url.length / PIECE) }, (_, at) => ({ k: 'comic', at, of: Math.ceil(url.length / PIECE), data: url.slice(at * PIECE, (at + 1) * PIECE) }));

const two = (v: number) => Math.round(v * 100) / 100;
const pack = (paper: Paper): Paper => paper.map((panel) => panel.map((p) => ({ x: two(p.x), y: two(p.y) })));
export const viewOf = (v: Omit<PadView, 'k'>): PadView => ({ ...v, k: 'view', paper: pack(v.paper), next: pack(v.next), fighters: v.fighters.map((f) => ({ ...f, x: two(f.x), y: two(f.y) })) });

const near = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) <= HALF * 3;
const isSpot = (v: unknown): boolean => typeof v === 'object' && v !== null && near((v as { x?: unknown }).x) && near((v as { y?: unknown }).y);
const isPaper = (v: unknown): v is Paper => Array.isArray(v) && v.length <= 9 && v.every((panel) => Array.isArray(panel) && panel.length > 2 && panel.length <= 16 && panel.every(isSpot));
const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;

export function readToPad(data: unknown): ToPad | null {
  if (typeof data !== 'object' || data === null) return null;
  const d = data as Record<string, unknown>;
  if (d.k === 'jolt') return typeof d.force === 'number' && d.force >= 0 && d.force <= 1 ? { k: 'jolt', force: d.force } : null;
  if (d.k === 'comic') {
    const { at, of } = d;
    return Number.isInteger(at) && Number.isInteger(of) && (at as number) >= 0 && (at as number) < (of as number) && (of as number) <= MOST_PIECES && isText(d.data, PIECE) ? { k: 'comic', at: at as number, of: of as number, data: d.data } : null;
  }
  const phase = PHASES.find((p) => p === d.phase);
  if (d.k !== 'view' || !phase || !isText(d.title, 200) || !isText(d.text, 400) || !isPaper(d.paper) || !isPaper(d.next) || !near(d.reach) || d.reach < 1) return null;
  if (!Array.isArray(d.fighters) || d.fighters.length > 16 || !d.fighters.every((f) => isSpot(f) && typeof (f as Fighter).on === 'boolean' && near((f as Fighter).hurt))) return null;
  const feel = { ...USUAL };
  const told = (d.feel ?? {}) as Partial<Record<keyof Feel, unknown>>;
  for (const { id, from, to } of DIALS) {
    const v = told[id];
    if (typeof v !== 'number' || v < from || v > to) return null;
    feel[id] = v;
  }
  return { k: 'view', phase, title: d.title, text: d.text, paper: d.paper, next: d.next, reach: d.reach, fighters: d.fighters as Fighter[], feel };
}
/** Only a picture, whatever else somebody might send. */
export const isComic = (url: string): boolean => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url);
