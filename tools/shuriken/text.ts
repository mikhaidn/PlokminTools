/** What the page and the phones say, and the settings it remembers. Pure. */
import { playerName } from '../../src/motion/names.ts';
import type { Seat } from '../../src/motion/seats.ts';
import type { Shape } from './field.ts';
import { bonus, finished, leaders, LENGTHS, RUSH_SECONDS, seatsIn, TICKS_PER_SECOND, ticksLeft, type Config, type GameState } from './game.ts';

/** Best score alone, by length of game. */
export type Best = Partial<Record<Config['seconds'], number>>;

export interface Settings {
  seconds: Config['seconds'];
  best: Best;
}

export function readSettings(json: string | null): Settings {
  let raw: { seconds?: unknown; best?: Record<string, unknown> } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const best: Best = {};
  for (const n of LENGTHS) {
    const score = raw.best?.[n];
    if (typeof score === 'number' && score > 0 && score < 10_000) best[n] = score;
  }
  return { seconds: LENGTHS.find((n) => n === raw.seconds) ?? LENGTHS[0], best };
}

export const configFrom = (settings: Settings, shape: Shape): Config => ({ seconds: settings.seconds, shape });

export function newBest(s: GameState, best: Best): number | null {
  const seats = seatsIn(s);
  if (!finished(s) || seats.length > 1) return null;
  const { score } = s.players[seats[0]!]!;
  return score > (best[s.config.seconds] ?? 0) ? score : null;
}

export const points = (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`;

/** Big words over the courtyard. */
export function callFor(s: GameState): string {
  const passed = (s.tick - s.since) / TICKS_PER_SECOND;
  if (s.phase === 'ready') return String(Math.max(1, Math.ceil(3 - passed)));
  if (s.phase === 'over') return 'Time!';
  if (s.phase !== 'playing') return '';
  if (passed < 0.8) return 'Throw!';
  const left = ticksLeft(s) / TICKS_PER_SECOND;
  return left <= RUSH_SECONDS && left > RUSH_SECONDS - 1.6 ? 'Double points!' : '';
}

export const clockText = (s: GameState): string => String(Math.ceil(ticksLeft(s) / TICKS_PER_SECOND));

/** Best first; the same score is the same place. */
export function standings(s: GameState): { seat: Seat; score: number; place: number }[] {
  const all = seatsIn(s).map((seat) => ({ seat, score: s.players[seat]!.score }));
  return all.map((x) => ({ ...x, place: 1 + all.filter((y) => y.score > x.score).length })).sort((a, b) => a.place - b.place || a.seat - b.seat);
}

const and = (names: readonly string[]): string => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Hits out of throws, for one person. */
function aimText(s: GameState, seat: Seat): string {
  const { hits, thrown } = s.players[seat]!;
  return thrown ? `${hits} of ${thrown} stars hit` : 'No stars thrown';
}

export interface Panel {
  title: string;
  text: string;
}

export function panelFor(s: GameState, best: Best, phones: number): Panel {
  const { seconds } = s.config;
  const record = best[seconds] ? ` Your best is ${best[seconds]}.` : '';
  if (finished(s)) {
    const list = standings(s);
    if (list.length === 1) return { title: points(list[0]!.score), text: `${aimText(s, list[0]!.seat)}.${record}` };
    const won = leaders(s);
    if (!won.length) return { title: 'Nobody hit a thing', text: 'The courtyard is safe. Again?' };
    const title = won.length > 1 ? `${and(won.map(playerName))} tie at ${list[0]!.score}` : `${playerName(won[0]!)} wins with ${list[0]!.score}`;
    const rest = list.filter((x) => !won.includes(x.seat)).map((x) => `${playerName(x.seat)} ${x.score}`);
    return { title, text: rest.length ? rest.join(', ') : 'Play again to settle it.' };
  }
  if (phones > 1) return { title: `${phones} throwers, one courtyard`, text: `${seconds} seconds. The first star in a target gets the points.` };
  return { title: 'Hit everything but the cat', text: `${seconds} seconds.${record || ' Up to 8 phones can throw at the same time.'}` };
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

/** What the phone in someone's hand says. */
export function phoneStatus(s: GameState, seat: Seat): { playing: boolean; title: string; detail: string } {
  const p = s.players[seat];
  const list = standings(s);
  const mine = list.find((x) => x.seat === seat);
  if (s.phase === 'idle') {
    if (!p || !mine) return { playing: false, title: 'Ready', detail: 'Start here or on the screen' };
    const won = leaders(s);
    const title = list.length === 1 || !won.length ? points(p.score) : won.includes(seat) ? (won.length > 1 ? 'A tie for first!' : 'You win!') : `${ORDINAL[mine.place]} place`;
    return { playing: false, title, detail: aimText(s, seat) };
  }
  if (s.phase === 'ready') return { playing: true, title: 'Get ready', detail: 'Point at the screen and find your mark' };
  if (!p || !mine) return { playing: true, title: 'Watching', detail: 'You’re in from the next game' };
  const extra = bonus(p.streak);
  const place = list.length > 1 && p.score ? `${ORDINAL[mine.place]} of ${list.length}` : '';
  return { playing: true, title: points(p.score), detail: extra ? `${p.streak} in a row: +${extra} a hit` : place || 'Point to aim, swipe up to throw' };
}
