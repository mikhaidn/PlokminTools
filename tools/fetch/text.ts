/** What the page and the phones say, and the settings it remembers. Pure. */
import { playerName } from '../../src/motion/names.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { offText } from './coach.ts';
import { apart, basketOf, lengthOf } from './course.ts';
import { offAt } from './disc.ts';
import { canThrow, finished, holeNumber, holeOf, HOLES, leaders, playing, secs, toPar, total, type Config, type GameState, type Player } from './game.ts';

/** How discs are thrown: with bare hands in front of the camera, or with a phone, a finger or a key. */
export type By = 'camera' | 'phones';

export interface Settings {
  holes: Config['holes'];
  by: By;
  players: 1 | 2;
  /** Throws over par, alone, by how many holes. */
  best: Partial<Record<Config['holes'], number>>;
}

export function readSettings(json: string | null): Settings {
  let raw: { holes?: unknown; by?: unknown; players?: unknown; best?: Record<string, unknown> } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const best: Settings['best'] = {};
  for (const n of HOLES) {
    const over = raw.best?.[n];
    if (typeof over === 'number' && Math.abs(over) < 100) best[n] = over;
  }
  return { holes: HOLES.find((n) => n === raw.holes) ?? HOLES[0], by: raw.by === 'phones' ? 'phones' : 'camera', players: raw.players === 2 ? 2 : 1, best };
}

export function newBest(s: GameState, best: Settings['best']): number | null {
  if (!finished(s) || s.config.practice || s.players.length > 1) return null;
  const over = toPar(s, s.players[0]!);
  return over < (best[s.config.holes] ?? Infinity) ? over : null;
}

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
/** "2 under par". */
export const parText = (over: number): string => (over ? `${Math.abs(over)} ${over < 0 ? 'under' : 'over'} par` : 'on par');
export const parShort = (over: number): string => (over ? `${over < 0 ? '−' : '+'}${Math.abs(over)}` : 'E');

const NAMES: Readonly<Record<number, string>> = { [-3]: 'Albatross!', [-2]: 'Eagle!', [-1]: 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' };
export const resultOf = (throws: number, par: number): string => (throws === 1 ? 'Hole in one!' : (NAMES[throws - par] ?? `${throws} throws`));

export interface Call {
  title: string;
  detail: string;
  tone: 'great' | 'good' | 'bad' | 'plain';
}
/** How long a call stays up. */
const CALLED = secs(2);

/** Over one player's wood, once a disc has come to rest. */
export function callFor(s: GameState, seat: Seat): Call | null {
  const p = s.players[seat];
  if (s.phase !== 'playing' || !p) return null;
  const { shot } = p;
  const h = holeOf(s);
  if (p.done !== null) {
    if (p.lifted) return { title: 'Picked up', detail: 'On to the next one', tone: 'plain' };
    const over = p.throws - h.par;
    return { title: resultOf(p.throws, h.par), detail: [shot!.gimme ? 'The dog dropped it in' : `From ${metres(shot!.flight.far)}`, count(p.throws, 'throw')].join(', '), tone: over < 0 ? 'great' : over ? 'plain' : 'good' };
  }
  if (!shot?.settled || s.tick > shot.settles + CALLED) return null;
  const { flight } = shot;
  if (s.config.practice) return { title: flight.ends === 'in' ? 'In!' : metres(flight.far), detail: offText(offAt(flight, basketOf(h).z)), tone: flight.ends === 'in' ? 'great' : 'plain' };
  const left = `${metres(apart(p.lie, basketOf(h)))} to go`;
  if (flight.ends === 'wet') return { title: 'Splash!', detail: `One extra throw, ${left}`, tone: 'bad' };
  const what = flight.hits.map((x) => x.what);
  if (what.includes('chains') || what.includes('clang')) return { title: what.includes('chains') ? 'Too hard!' : 'Clang!', detail: `The basket spat it out, ${left}`, tone: 'bad' };
  if (what.includes('tree') || what.includes('leaves')) return { title: 'Timber!', detail: left, tone: 'bad' };
  return { title: metres(flight.far), detail: left, tone: 'plain' };
}
export const metres = (n: number): string => `${Math.max(1, Math.round(n))} m`;

export interface Shout {
  title: string;
  lines: string[];
}
/** Big words over all of it. */
export function shoutFor(s: GameState): Shout | null {
  const h = holeOf(s);
  if (s.phase === 'tee') return { title: h.name, lines: [`Hole ${holeNumber(s)}, par ${h.par}, ${metres(lengthOf(h))}`] };
  if (s.phase === 'green') return { title: s.players.length === 1 ? resultOf(s.players[0]!.throws, h.par) : `Hole ${holeNumber(s)}`, lines: s.players.map((p, n) => `${s.players.length > 1 ? `${playerName(n)}: ${count(p.throws, 'throw')}, ` : ''}${parText(toPar(s, p))}${s.players.length > 1 ? '' : ' so far'}`) };
  if (s.phase === 'over') return { title: 'Good dog!', lines: [] };
  return null;
}

export const headText = (s: GameState): string => (s.config.practice ? 'Practice. Raise both hands when you have had enough' : `Hole ${holeNumber(s)} · Par ${holeOf(s).par}`);
export const togo = (s: GameState, seat: Seat): string => {
  const p = s.players[seat]!;
  return p.done !== null ? 'In' : metres(apart(p.lie, basketOf(holeOf(s))));
};

/** What to do next, for whoever stands in front of the camera and has just started, or hesitates. */
export function hintFor(s: GameState, seat: Seat, holds: boolean): string {
  const p = s.players[seat];
  if (!p || !canThrow(s, seat)) return '';
  if (p.card.length || p.throws > 1) return s.tick - p.ready < secs(8) ? '' : holds ? 'Draw your arm back, and whip it across' : 'Close your hand on a disc';
  return holds ? 'Lean to aim. Then draw your arm back, and whip it across' : 'Reach for a disc and close your hand on it';
}

export interface Panel {
  title: string;
  text: string;
}
const cardOf = (p: Player): string => `${count(total(p), 'throw')} (${p.card.join(', ')})`;
export function panelFor(s: GameState, best: Settings['best']): Panel {
  const record = best[s.config.holes];
  const mine = record === undefined ? '' : ` Your best is ${parText(record)}.`;
  if (finished(s) && s.config.practice) return { title: 'Practice is over', text: `${count(s.players.reduce((sum, p) => sum + p.throws, 0), 'throw')}. Now play, or practise some more.` };
  if (!finished(s)) return { title: 'Frisbee golf, with a dog', text: `${s.config.holes} holes.${mine}` };
  if (s.players.length === 1) return { title: parText(toPar(s, s.players[0]!)).replace(/^./, (c) => c.toUpperCase()), text: `${cardOf(s.players[0]!)}.${longestOf(s.players[0]!)}${mine}` };
  const won = leaders(s);
  return { title: won.length > 1 ? 'A tie' : `${playerName(won[0]!)} wins`, text: s.players.map((p, seat) => `${playerName(seat)}: ${cardOf(p)}, ${parText(toPar(s, p))}.`).join(' ') };
}
const longestOf = ({ longest }: Player): string => (longest > 12 ? ` The longest into the basket was ${metres(longest)}.` : '');

export function phoneStatus(s: GameState, seat: Seat, by: By): { playing: boolean; title: string; detail: string } {
  const p = s.players[seat];
  const on = playing(s);
  if (!on && p) {
    const won = leaders(s);
    const title = s.players.length === 1 ? parText(toPar(s, p)) : won.includes(seat) ? (won.length > 1 ? 'A tie!' : 'You win!') : 'So close';
    return { playing: false, title, detail: `${count(total(p), 'throw')}, ${parText(toPar(s, p))}` };
  }
  if (by === 'camera') return { playing: on, title: 'Put your phone away', detail: 'The big screen’s camera watches your hands.' };
  if (!on) return { playing: false, title: 'Ready', detail: 'Swipe up to throw' };
  if (!p) return { playing: true, title: 'Next game', detail: 'Two are playing already' };
  const call = callFor(s, seat);
  if (call) return { playing: true, title: call.title, detail: call.detail };
  return canThrow(s, seat) ? { playing: true, title: `${togo(s, seat)} to go`, detail: `Throw ${p.throws + 1}, par ${holeOf(s).par}` } : { playing: true, title: headText(s), detail: holeOf(s).name };
}
