/** Every word on the screen and the phones that depends on how it is going, and what is kept between visits. */
import type { Device } from './devices.ts';
import { MOST, PACES, READY, standing, winnersOf, type Match, type Pace, type Player } from './match.ts';
import { LEVELS, type Level } from './monty.ts';
import type { Shape } from './rack.ts';
import type { Tally } from './table.ts';

export const SHAPE_NAMES: Readonly<Record<Shape, string>> = { triangle: 'Triangle!', line: 'Line!', hexagon: 'Hexagon!' };
export const MONTY = 'Monty';
/** Somebody alone against Monty, who didn't say a name. */
const YOU = 'You';

export const ordinal = (n: number): string => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const many = (n: number, one: string, more = `${one}s`): string => (n === 1 ? `1 ${one}` : `${n} ${more}`);
const list = (words: readonly string[]): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

export function deviceName(device: Device): string {
  if (device === 'keys') return 'keyboard';
  if (device === 'arrows') return 'arrow keys';
  if (device === 'touch') return 'this screen';
  return device.startsWith('pad') ? 'gamepad' : 'phone';
}

/** What each player is called, or null for one who didn't say. */
export type Names = readonly (string | null)[];
export function nameOf(m: Pick<Match, 'sides'>, p: Player, names: Names): string {
  if (m.sides[p]?.kind === 'monty') return MONTY;
  if (names[p]) return names[p];
  if (m.sides.length === 1) return 'Practice';
  return m.sides.some((s) => s.kind === 'monty') ? YOU : `Player ${p + 1}`;
}

/** Everybody who waits for the start, on every phone. */
export const waiting = (names: Names): string[] => names.map((name, p) => name ?? `Player ${p + 1}`);

export interface Call {
  title: string;
  detail: string;
}

/** What is said over the whole screen. */
export function callFor(m: Match, names: Names): Call | null {
  if (m.phase === 'ready') return { title: m.clock < READY * 0.6 ? 'Rack ’em' : 'Go!', detail: '' };
  if (m.phase !== 'over') return null;
  const winners = winnersOf(m).map((p) => nameOf(m, p, names));
  if (m.sides.length === 1) return { title: 'Over the line', detail: tallied(m.sides[0]!.table.tally) };
  if (winners.length > 1) return { title: 'A tie', detail: `${list(winners)} went down together` };
  return { title: winners[0] === YOU ? 'You win' : `${winners[0]} wins`, detail: 'The last one under the line' };
}

/** What somebody made in a game, in words. */
export function tallied({ popped, triangle, line, hexagon }: Tally): string {
  const made = [triangle && many(triangle, 'triangle'), line && many(line, 'line'), hexagon && many(hexagon, 'hexagon')].filter((s) => s !== 0);
  return `${many(popped, 'ball')} popped${made.length ? `, with ${list(made)}` : ''}`;
}

export function panelFor(m: Match, players: number, names: Names, { mode }: Settings): { title: string; text: string; start: string } {
  const start = players > 1 ? 'Rack ’em' : mode === 'monty' ? 'Play Monty' : 'Practise';
  if (m.sides.length) {
    const winners = winnersOf(m);
    const text = m.sides.length > 2 ? 'Same again?' : m.sides.map((s, p) => `${nameOf(m, p, names)}: ${tallied(s.table.tally)}.`).join(' ');
    return { title: m.sides.length === 1 ? 'Over the line' : winners.length > 1 ? 'A tie' : `${nameOf(m, winners[0]!, names)} won`, text, start };
  }
  return { title: 'Six of a colour and they’re gone', text: 'Turn and drop three balls at a time. Once six touch, that whole colour leaves your table. Six in a shape also send eight-balls to somebody else.', start };
}

/** What a phone says above its table. `player` is null while it has none. */
export function phoneCall(m: Match, player: Player | null, players: number, names: Names): Call {
  const side = player === null ? undefined : m.sides[player];
  if (m.phase === 'idle') {
    if (player === null) return { title: 'Watching', detail: 'Eight are playing already' };
    return players < 2 ? { title: 'You’re in', detail: 'Start against Monty, or wait for somebody' } : { title: 'Ready', detail: players < MOST ? `${players} of ${MOST} are in. Anybody can start.` : 'All eight are in. Anybody can start.' };
  }
  if (!side) return { title: 'Watching', detail: 'You’re in the next one' };
  if (m.phase === 'over' && m.sides.length > 1) {
    const winners = winnersOf(m);
    return winners.includes(player!) ? { title: winners.length > 1 ? 'A tie' : 'You win!', detail: tallied(side.table.tally) } : { title: `${nameOf(m, winners[0]!, names)} wins`, detail: `You came ${ordinal(side.place!)}` };
  }
  if (side.place !== null) return { title: `You came ${ordinal(side.place)}`, detail: `${standing(m).length} still in` };
  return { title: '', detail: '' };
}

export const MODES = ['monty', 'practice'] as const;
export interface Settings {
  /** For somebody alone. */
  mode: (typeof MODES)[number];
  level: Level;
  pace: Pace;
}
export function readSettings(stored: string | null): Settings {
  let kept: Partial<Settings> | null = null;
  try {
    kept = JSON.parse(stored ?? 'null') as Partial<Settings> | null;
  } catch {
    // Then it starts over.
  }
  return { mode: MODES.find((v) => v === kept?.mode) ?? 'monty', level: LEVELS.find((v) => v === kept?.level) ?? 'calm', pace: PACES.find((v) => v === kept?.pace) ?? 'normal' };
}
