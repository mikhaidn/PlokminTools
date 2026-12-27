/** What the page and the phones say, and the settings it remembers. Pure. */
import { playerName } from '../../src/motion/names.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { finished, GALE_SECONDS, leaders, LENGTHS, TICKS_PER_SECOND, ticksLeft, type Config, type GameState } from './game.ts';

/** What the blades are: hands in front of the camera, or fingers on a screen. */
export type By = 'camera' | 'fingers';

export interface Settings {
  seconds: Config['seconds'];
  by: By;
  players: 1 | 2;
  /** Best score alone, by length of game. */
  best: Partial<Record<Config['seconds'], number>>;
}

export function readSettings(json: string | null): Settings {
  let raw: { seconds?: unknown; by?: unknown; players?: unknown; best?: Record<string, unknown> } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const best: Settings['best'] = {};
  for (const n of LENGTHS) {
    const score = raw.best?.[n];
    if (typeof score === 'number' && score > 0 && score < 10_000) best[n] = score;
  }
  return { seconds: LENGTHS.find((n) => n === raw.seconds) ?? LENGTHS[0], by: raw.by === 'fingers' ? 'fingers' : 'camera', players: raw.players === 2 ? 2 : 1, best };
}

export function newBest(s: GameState, best: Settings['best']): number | null {
  if (!finished(s) || s.players.length > 1) return null;
  const { score } = s.players[0]!;
  return score > (best[s.config.seconds] ?? 0) ? score : null;
}

export const points = (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`;

/** Big words over the orchard. */
export function callFor(s: GameState): string {
  const passed = (s.tick - s.since) / TICKS_PER_SECOND;
  if (s.phase === 'ready') return String(Math.max(1, Math.ceil(3 - passed)));
  if (s.phase === 'over') return 'Time!';
  if (s.phase !== 'playing') return '';
  if (passed < 0.8) return 'Swipe!';
  const left = ticksLeft(s) / TICKS_PER_SECOND;
  return left <= GALE_SECONDS && left > GALE_SECONDS - 1.6 ? 'Gale!' : '';
}

export const clockText = (s: GameState): string => String(Math.ceil(ticksLeft(s) / TICKS_PER_SECOND));

/** What somebody did, apart from the score. */
export function deeds(s: GameState, seat: Seat): string {
  const { cut, best } = s.players[seat]!;
  if (!cut) return 'All of it fell in the grass';
  return `${cut} of ${s.ripe} cut${best > 1 ? `, up to ${best} in one go` : ''}`;
}

export interface Panel {
  title: string;
  text: string;
}

export function panelFor(s: GameState, best: Settings['best']): Panel {
  const { seconds } = s.config;
  if (!finished(s)) return { title: 'Cut the fruit, not the nest', text: `${seconds} seconds of wind.${best[seconds] ? ` Your best is ${best[seconds]}.` : ''}` };
  if (s.players.length === 1) return { title: points(s.players[0]!.score), text: `${deeds(s, 0)}.${best[seconds] ? ` Your best is ${best[seconds]}.` : ''}` };
  const won = leaders(s);
  const scores = s.players.map((p, seat) => `${playerName(seat)}: ${points(p.score)}, ${deeds(s, seat)}.`).join(' ');
  if (!won.length) return { title: 'The grass wins', text: 'Nobody cut a thing.' };
  return { title: won.length > 1 ? `A tie at ${s.players[0]!.score}` : `${playerName(won[0]!)} wins with ${s.players[won[0]!]!.score}`, text: scores };
}

/** What a phone shows. With the camera on, it is only in the way. */
export interface PhoneStatus {
  /** Whether fingers on it are the blades. */
  swipe: boolean;
  title: string;
  detail: string;
}

export function phoneStatus(s: GameState, seat: Seat, by: By): PhoneStatus {
  const p = s.players[seat];
  const swipe = by === 'fingers';
  if (s.phase === 'idle' && p) {
    const won = leaders(s);
    const title = s.players.length === 1 || !won.length ? points(p.score) : won.includes(seat) ? (won.length > 1 ? 'A tie!' : 'You win!') : 'So close';
    return { swipe, title, detail: deeds(s, seat) };
  }
  if (!swipe) return { swipe, title: 'Put your phone away', detail: 'Your hands are the blades. Stand where the big screen’s camera can see you.' };
  if (!p) return { swipe, title: 'Swipe here', detail: 'This is your half of the big screen, only smaller. Cut the fruit, not the nest.' };
  return { swipe, title: points(p.score), detail: s.phase === 'ready' ? 'Look at the big screen' : 'Swipe through the fruit' };
}

/** A blade from a phone: where a finger went, -1 to 1 right and up, and how many milliseconds ago. Null for anything else. */
export function readBlade(data: unknown): { finger: number; points: { x: number; y: number; ago: number }[] } | null {
  const { finger, points: list } = (data ?? {}) as { finger?: unknown; points?: unknown };
  if (typeof finger !== 'number' || !Number.isInteger(finger) || !Array.isArray(list) || !list.length || list.length > 40) return null;
  const found = list.flatMap((p: unknown) => {
    if (!Array.isArray(p) || p.length !== 3 || !p.every((v) => typeof v === 'number' && Number.isFinite(v))) return [];
    const [x, y, ago] = p as [number, number, number];
    return Math.abs(x) <= 1.2 && Math.abs(y) <= 1.2 && ago >= 0 && ago < 1000 ? [{ x, y, ago }] : [];
  });
  return found.length === list.length ? { finger, points: found } : null;
}
