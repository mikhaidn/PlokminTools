/**
 * Quick cuts, for one: a bamboo pole springs up with an arrow on it, and you cut the way the
 * arrow points as fast as you can. Same rules of purity as duel.ts.
 */
import { random } from '../../src/motion/random.ts';
import { CUTS, type Cut, type Guard } from './blade.ts';
import { MS_PER_TICK, TICKS_PER_SECOND, type Config, type GameEvent, type Input, type Level } from './rules.ts';

export const ROUND = 10;
/** Ticks you have, by level. */
export const LIMIT: Record<Level, number> = { calm: 1.6 * TICKS_PER_SECOND, keen: 1.0 * TICKS_PER_SECOND, fierce: 0.7 * TICKS_PER_SECOND };
/** Nobody reacts faster than this; it was a guess. The rule sprinters start under. */
export const GUESS_MS = 100;
/** A cut made just in time may still be on its way from the phone. */
const GRACE = 14;
const OVER = 130;

export type Outcome = 'clean' | 'wrong' | 'early' | 'slow';

export interface Result {
  outcome: Outcome;
  /** The way the arrow pointed, and the way you cut. */
  arrow: Cut;
  made: Cut | null;
  /** From the pole appearing to the fastest moment of the cut. */
  ms: number | null;
}

export interface SliceState {
  game: 'slice';
  tick: number;
  config: Config;
  rng: number;
  phase: 'idle' | 'wait' | 'target' | 'over';
  since: number;
  /** When the next pole appears, while waiting. */
  showAt: number;
  number: number;
  arrow: Cut;
  results: readonly Result[];
  guard: Guard | null;
  events: readonly GameEvent[];
}

export function initialSlice(rng: number, config: Config): SliceState {
  return { game: 'slice', tick: 0, config, rng, phase: 'idle', since: 0, showAt: 0, number: 0, arrow: 'down', results: [], guard: null, events: [] };
}

const emit = (s: SliceState, kind: GameEvent['kind']): SliceState => ({ ...s, events: [...s.events.slice(-9), { id: `${s.number}:${s.tick}:${kind}`, kind, player: 0 }] });

export function stepSlice(prev: SliceState, inputs: readonly Input[]): SliceState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1 };
  switch (s.phase) {
    case 'idle':
      return s;
    case 'wait':
      return s.tick >= s.showAt ? emit({ ...s, phase: 'target', since: s.tick }, 'show') : s;
    case 'target':
      return s.tick - s.since > LIMIT[s.config.level] + GRACE ? finish(s, { outcome: 'slow', arrow: s.arrow, made: null, ms: null }) : s;
    case 'over':
      if (s.tick - s.since < OVER) return s;
      return s.number >= ROUND ? { ...s, phase: 'idle', since: s.tick } : next(s);
  }
}

function applyInput(s: SliceState, i: Input): SliceState {
  switch (i.k) {
    case 'start':
      return next({ ...s, number: 0, results: [] });
    case 'stop':
      return { ...s, phase: 'idle', since: s.tick, number: 0, results: [] };
    case 'guard':
      return { ...s, guard: i.guard };
    case 'cut':
      return cut(s, i.cut, i.peak);
    case 'config':
      return s;
  }
}

/** Waits an unpredictable moment, then shows an arrow. */
function next(s: SliceState): SliceState {
  const wait = random(s.rng);
  const way = random(wait.next);
  const first = s.number === 0 ? 90 : 0;
  return { ...s, phase: 'wait', since: s.tick, showAt: s.tick + first + 90 + Math.floor(wait.value * 210), rng: way.next, number: s.number + 1, arrow: CUTS[Math.floor(way.value * CUTS.length)]! };
}

function cut(s: SliceState, made: Cut, peak: number): SliceState {
  const { arrow } = s;
  if (s.phase === 'wait') return finish(s, { outcome: 'early', arrow, made, ms: null });
  if (s.phase !== 'target') return s;
  const ms = (peak - s.since) * MS_PER_TICK;
  if (ms < GUESS_MS) return finish(s, { outcome: 'early', arrow, made, ms: null });
  if (peak - s.since > LIMIT[s.config.level]) return s; // the pole is as good as gone
  return finish(s, { outcome: made === arrow ? 'clean' : 'wrong', arrow, made, ms });
}

const finish = (s: SliceState, r: Result): SliceState => emit({ ...s, phase: 'over', since: s.tick, results: [...s.results, r] }, r.outcome === 'clean' ? 'slice' : 'fault');

export interface Summary {
  clean: number;
  average: number | null;
  fastest: number | null;
}

export function summarise(results: readonly Result[]): Summary {
  const times = results.flatMap((r) => (r.outcome === 'clean' ? [r.ms!] : []));
  return { clean: times.length, average: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null, fastest: times.length ? Math.min(...times) : null };
}
