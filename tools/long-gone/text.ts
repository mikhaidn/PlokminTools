/** What the page and the phones say, and the settings it remembers. Pure. */
import { playerName } from '../../src/motion/names.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { canThrow, feet, finished, leaders, LEVELS, live, pitcher, PITCHES, TICKS_PER_SECOND, TURN, type Config, type GameState, type Level, type Play, type Player } from './game.ts';

/** What the bat is: bare hands in front of the camera, or a phone, a key or a click. */
export type By = 'camera' | 'phones';

export interface Settings {
  pitches: Config['pitches'];
  level: Level;
  by: By;
  players: 1 | 2;
  /** Two of them pitch to each other. */
  duel: boolean;
  /** Most runs alone, by level and pitches: "rookie 10". */
  best: Record<string, number>;
}

export function readSettings(json: string | null): Settings {
  let raw: { pitches?: unknown; level?: unknown; by?: unknown; players?: unknown; duel?: unknown; best?: Record<string, unknown> } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const best: Settings['best'] = {};
  for (const level of LEVELS)
    for (const pitches of PITCHES) {
      const runs = raw.best?.[`${level} ${pitches}`];
      if (typeof runs === 'number' && runs > 0 && runs < 1000) best[`${level} ${pitches}`] = runs;
    }
  return {
    pitches: PITCHES.find((n) => n === raw.pitches) ?? PITCHES[0],
    level: LEVELS.find((l) => l === raw.level) ?? LEVELS[0],
    by: raw.by === 'phones' ? 'phones' : 'camera',
    players: raw.players === 2 ? 2 : 1,
    duel: raw.duel === true,
    best,
  };
}

export const bestKey = ({ level, pitches }: Pick<Config, 'level' | 'pitches'>): string => `${level} ${pitches}`;
export function newBest(s: GameState, best: Settings['best']): number | null {
  if (!finished(s) || s.players.length > 1) return null;
  const { runs } = s.players[0]!;
  return runs > (best[bestKey(s.config)] ?? 0) ? runs : null;
}

export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

export interface Call {
  title: string;
  detail: string;
  tone: 'great' | 'good' | 'bad' | 'plain';
}

/** "0.08 s early". Closer than this nobody can feel. */
const RIGHT_ON = 25;
const timing = (off: number | null) => (off === null ? '' : Math.abs(off) <= RIGHT_ON ? 'Right on time' : `${(Math.abs(off) / 1000).toFixed(2)} s ${off < 0 ? 'early' : 'late'}`);

const TITLES: Record<Play['result'], string> = { foul: 'Foul', caught: 'Caught', grounded: 'Out at first', single: 'Single', double: 'Double', triple: 'Triple', homer: 'Long gone!', strike: 'Strike', looking: 'Strike', walk: 'Good eye' };

/** Over one player's park. A swing that missed is called at once, and a hit once it is clear what it is. */
export function callFor(s: GameState, seat: Seat): Call | null {
  const play = s.players[seat]?.play;
  if (s.phase !== 'playing' || !play || play.pitch !== live(s)?.n || !play.settled) return null;
  const { result, off, runs, flight } = play;
  const hit = result === 'single' || result === 'double' || result === 'triple' || result === 'homer';
  const title = play.struckOut ? 'Strikeout' : TITLES[result];
  const swungAtWild = result === 'strike' && s.pitch!.kind === 'wild';
  const detail = [
    hit || result === 'caught' ? `${feet(flight!.far)} feet` : result === 'walk' ? 'You walk' : result === 'looking' ? 'That one was over the plate' : swungAtWild ? 'Too wild to reach' : timing(off),
    runs ? count(runs, 'run') : '',
    play.retired ? 'Three out, bases empty' : '',
  ].filter(Boolean).join(', ');
  return { title, detail, tone: result === 'homer' ? 'great' : hit || result === 'walk' ? 'good' : result === 'foul' ? 'plain' : 'bad' };
}

/** Big words over all of it. */
export function shoutFor(s: GameState): string {
  const passed = (s.tick - s.since) / TICKS_PER_SECOND;
  if (s.phase === 'ready') return String(Math.max(1, Math.ceil(3 - passed)));
  if (s.phase === 'over') return 'Game!';
  if (s.phase !== 'playing') return '';
  if (s.turn) return !live(s) && !canThrow(s) ? `${playerName(s.turn.bat)} is up` : '';
  if (!s.pitch) return '';
  const wound = s.tick - s.pitch.since < TICKS_PER_SECOND * 1.1;
  return !wound ? '' : s.pitch.n === 0 ? 'Batter up!' : s.pitch.n === s.config.pitches - 1 ? 'Last one!' : '';
}

/** What somebody is there for, when they pitch to each other. */
export function roleFor(s: GameState, seat: Seat): string {
  if (!s.turn || s.phase === 'over') return '';
  if (s.turn.bat === seat) return 'At bat';
  return canThrow(s) ? 'Throw!' : 'Pitching';
}

export const pitchText = (s: GameState): string => (s.turn ? `${TURN - s.turn.thrown + (live(s) ? 1 : 0)}` : s.pitch ? `${s.config.pitches - s.pitch.n}` : `${s.config.pitches}`);

export function deeds({ hits, homers, longest }: Player): string {
  if (!hits) return 'no hits';
  return `${count(hits, 'hit')}${homers ? `, ${homers} of them long gone` : ''}, the longest ${feet(longest)} feet`;
}

/** Fewer swings than this say nothing about the clock. */
const ENOUGH = 4;
/** Less than this is within what a good batter is off by. */
const WORTH_MS = 40;
/** How late somebody is most of the time, when that is steady enough to be the screen or the camera and not them. */
export function usuallyLate(offs: readonly number[]): number | null {
  if (offs.length < ENOUGH) return null;
  const middle = (list: readonly number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;
  const typical = middle(offs);
  return Math.abs(typical) < WORTH_MS || middle(offs.map((o) => Math.abs(o - typical))) > 60 ? null : Math.round(typical);
}

export interface Panel {
  title: string;
  text: string;
  /** Milliseconds everybody was late by, to allow for from now on. */
  late: number | null;
}

export function panelFor(s: GameState, best: Settings['best']): Panel {
  const record = best[bestKey(s.config)];
  const mine = record ? ` Your best is ${record}.` : '';
  if (!finished(s)) return { title: 'Hit it into the corn', text: `${s.config.pitches} pitches.${mine}`, late: null };
  const off = usuallyLate(s.players.flatMap((p) => p.offs));
  const words = off === null ? '' : ` Most swings were ${(Math.abs(off) / 1000).toFixed(2)} s ${off < 0 ? 'early' : 'late'}.`;
  if (s.players.length === 1) return { title: count(s.players[0]!.runs, 'run'), text: `${deeds(s.players[0]!).replace(/^./, (c) => c.toUpperCase())}.${mine}${words}`, late: off };
  const won = leaders(s);
  const lines = s.players.map((p, seat) => `${playerName(seat)}: ${count(p.runs, 'run')}, ${deeds(p)}.`).join(' ');
  const title = !won.length ? (s.turn ? 'Nobody scored' : 'The scarecrow wins') : won.length > 1 ? 'A tie' : `${playerName(won[0]!)} wins${s.players.every((p) => p.runs === s.players[0]!.runs) ? ' by the longest hit' : ''}`;
  return { title, text: lines + words, late: off };
}

export function phoneStatus(s: GameState, seat: Seat, by: By): { playing: boolean; title: string; detail: string } {
  const p = s.players[seat];
  const on = s.phase !== 'idle';
  if (!on && p) {
    const won = leaders(s);
    return { playing: false, title: s.players.length === 1 || !won.length ? count(p.runs, 'run') : won.includes(seat) ? (won.length > 1 ? 'A tie!' : 'You win!') : 'So close', detail: deeds(p) };
  }
  if (by === 'camera') return { playing: on, title: 'Put your phone away', detail: 'The big screen’s camera watches your hands.' };
  if (!on) return { playing: false, title: 'Ready', detail: 'Swing as the ball gets to you' };
  if (!p) return { playing: true, title: 'Next game', detail: 'Two are batting already' };
  if (pitcher(s) === seat) {
    if (canThrow(s)) return { playing: true, title: 'Throw!', detail: 'Over the top is fast, sidearm curves, underhand is slow. Too hard goes wild.' };
    const theirs = callFor(s, s.turn!.bat);
    return { playing: true, title: theirs?.title ?? 'You pitch', detail: theirs?.detail ?? `To ${playerName(s.turn!.bat)}` };
  }
  const call = callFor(s, seat);
  return call ? { playing: true, title: call.title, detail: call.detail } : { playing: true, title: count(p.runs, 'run'), detail: `${count(p.strikes, 'strike')}, ${p.outs} out` };
}
