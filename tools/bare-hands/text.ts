/** What the wall says, and what it remembers. Pure. */
import type { Fit } from '../../src/camera/check.ts';
import { GAMES, handsFree, settingsFor, type Game, type Option } from '../lobby/games.ts';

/** Whatever can be played without holding anything, and first what was made for it. A new camera game is here as soon as the lobby has it. */
export const BARE: readonly Game[] = GAMES.filter((g) => g.handsFree).sort((a, b) => Number(handsFree(b, 1)) - Number(handsFree(a, 1)));

export const nextAfter = (game: Game): Game => BARE[(BARE.indexOf(game) + 1) % BARE.length]!;

/** Here everything is by camera. */
export const aboutHere = (game: Game): string => game.aboutHands ?? game.about.replace(/, by camera$/, '');

// ---------- What it remembers ----------

export interface Kept {
  /** By game, then by option. */
  options: Record<string, Record<string, string>>;
  /** The best score somebody alone has had, by `bestKey`. */
  best: Record<string, number>;
}

function entries<T>(raw: unknown, read: (v: unknown) => T | null): Record<string, T> {
  if (typeof raw !== 'object' || !raw) return {};
  return Object.fromEntries(Object.entries(raw).flatMap(([k, v]) => {
    const value = read(v);
    return value === null ? [] : [[k, value]];
  }));
}

export function readKept(json: string | null): Kept {
  let raw: { options?: unknown; best?: unknown } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged ones fall back to nothing.
  }
  return {
    options: entries(raw.options, (v) => entries(v, (o) => (typeof o === 'string' ? o : null))),
    best: entries(raw.best, (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)),
  };
}

export interface Setting {
  option: Option;
  value: string;
}

/** What people can change here: not whether it is played by camera, because on this page it is. */
export const settingsHere = (game: Game, players: number, kept: Kept): Setting[] => settingsFor(game, players, kept.options[game.slug]).filter(({ option }) => !(option.id in game.handsFree!));

/** All of them, for the game itself. */
export const optionsFor = (game: Game, players: number, kept: Kept): Record<string, string> => ({ ...Object.fromEntries(settingsHere(game, players, kept).map(({ option, value }) => [option.id, value])), ...game.handsFree });

export function nextValue({ option, value }: Setting): string {
  const at = option.values.findIndex((v) => v.value === value);
  return option.values[(at + 1) % option.values.length]!.value;
}
export const nameOf = ({ option, value }: Setting): string => option.values.find((v) => v.value === value)?.name ?? value;

/** Scores of a short game and a long one can't be compared. */
export const bestKey = (game: Game, kept: Kept): string => [game.slug, ...settingsHere(game, 1, kept).map(({ value }) => value)].join(' ');

// ---------- What it says ----------

export const DARK = 0.1;

/** Under the games: what to do now. */
export function menuLine(people: number, fit: Fit, light: number): string {
  if (people && light < DARK) return 'It is dark in here. A light in front of you helps.';
  if (!people || fit === 'missing') return 'Stand where the camera sees you, about two metres back';
  if (fit === 'back') return 'Step back a little, until it sees your head and your chest';
  if (fit === 'closer') return 'Come a little closer';
  return people > 1 ? 'Two of you. Hold a hand over a game to play it.' : 'Hold a hand over a game to play it';
}

export const SIDES = ['Left', 'Right'] as const;
export const nameFor = (seat: number, players: number): string => (players > 1 ? SIDES[seat]! : 'You');

export interface Ending {
  title: string;
  detail: string;
}

/** `wins` are of the games so far, this one too. `best` is the one before this game. */
export function endingOf(game: Game, players: number, winners: readonly number[], scores: readonly number[], best: number | undefined, wins: readonly number[]): Ending {
  // Somebody stopped it.
  if (!winners.length) return { title: 'That was short', detail: 'No score this time' };
  const said = scores.length === players && game.scoreText ? scores.map((s) => game.scoreText!(s)) : null;
  if (players > 1) {
    const title = winners.length > 1 ? 'It’s a tie' : `${SIDES[winners[0]!]!} wins`;
    const sofar = wins.some(Boolean) ? `Games so far: ${wins[0]} – ${wins[1]}` : '';
    return { title, detail: [said?.join(' – '), sofar].filter(Boolean).join('. ') };
  }
  const score = scores[0];
  if (!said || score === undefined) return { title: 'Good game', detail: score !== undefined && best !== undefined && score > best ? 'Your best yet' : '' };
  return { title: said[0]!, detail: best === undefined ? '' : score > best ? 'Your best yet' : `Your best is ${game.scoreText!(best)}` };
}
