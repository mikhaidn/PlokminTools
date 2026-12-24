/** Sorts a trace into lanes, one per person or machine, so overlaps show. Pure. */
import type { Line } from './sandbox/world.ts';

export interface Laned {
  lanes: string[];
  rows: (Line & { lane: number })[];
}

const MOST = 7;

/** One lane each, in order of appearance. With too many of them, "job 1" and "job 2" share one. */
export function inLanes(lines: readonly Line[]): Laned {
  const names = new Set(lines.map((l) => l.who));
  const nameOf = names.size <= MOST ? (who: string) => who : (who: string) => who.replace(/\s*\d+$/, '');
  const lanes = [...new Set(lines.map((l) => nameOf(l.who)))].slice(0, MOST);
  return { lanes, rows: lines.map((l) => ({ ...l, lane: Math.max(0, lanes.indexOf(nameOf(l.who))) })) };
}
