/** Who is in the room, who decides, and who plays next. Pure: every change returns a new room. */
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { gameBy, posterBy, posterSlug, type Game } from './games.ts';

export interface Person {
  /** Their place in the room, from 0, which is also their colour. */
  n: number;
  name: string;
  here: boolean;
  wins: number;
  /** The poster they are standing at during a vote. */
  vote: string | null;
  /** They have a gamepad at the big screen, and no phone. */
  pad?: true;
}

export type Phase = 'choose' | 'ready' | 'play' | 'over';

/** What the host has chosen, by game (or by poster, for which game on it) and then by option. Whatever is missing is as usual. */
export type Chosen = Readonly<Record<string, Readonly<Record<string, string>>>>;

/** A game that has put another one on, and goes on after it. */
export interface Outer {
  pick: string;
  seats: readonly number[];
  chairs: readonly number[];
}

export interface Room {
  /** In the order they came, which is the order the host's role is passed on. */
  people: readonly Person[];
  host: number | null;
  /** Whose role that is: the first person in, or whoever they handed it to. While their phone is away, somebody else stands in as host. */
  owner: number | null;
  phase: Phase;
  /** The game the host has picked, or what was played last. */
  pick: string;
  voting: boolean;
  /** Whoever has waited longest is first. */
  line: readonly number[];
  /** Who plays. */
  seats: readonly number[];
  /** Everybody's seat in the game, also of those who may still come in, so that seats and colours never change while it runs. */
  chairs: readonly number[];
  /** Who has their phone ready for the game. */
  ready: readonly number[];
  winners: readonly number[];
  /** How many games have been started, so a phone can tell a second game from the first. */
  round: number;
  /** The host has the menu open, so the game waits. */
  paused: boolean;
  options: Chosen;
  /** The game that this one is a part of. */
  outer: Outer | null;
}

export const emptyRoom = (pick: string): Room => ({ people: [], host: null, owner: null, phase: 'choose', pick, voting: false, line: [], seats: [], chairs: [], ready: [], winners: [], round: 0, paused: false, options: {}, outer: null });

export const person = (r: Room, n: number | null): Person | undefined => r.people.find((p) => p.n === n);
export const present = (r: Room): readonly Person[] => r.people.filter((p) => p.here);
/** Whoever is here and has what the game needs. */
export const able = (r: Room, game: Pick<Game, 'phoneOnly'>): readonly Person[] => present(r).filter((p) => !(p.pad && game.phoneOnly));
const change = (r: Room, n: number, to: Partial<Person>): Room => ({ ...r, people: r.people.map((p) => (p.n === n ? { ...p, ...to } : p)) });

/** The place a newcomer would get, or null when the room is full. People who left for a moment keep theirs as long as there is room. */
export function placeFor(r: Room): number | null {
  const free = Array.from({ length: MOST_SEATS }, (_, n) => n).find((n) => !person(r, n));
  return free ?? r.people.find((p) => !p.here && !isPlaying(r, p.n) && p.n !== r.owner)?.n ?? null;
}

/** In the game, or in the one it is a part of. */
export const isPlaying = (r: Room, n: number): boolean => r.seats.includes(n) || !!r.outer?.seats.includes(n);

/** Who a phone we don't know probably is: somebody by that name whose own phone has gone. They cleared their browser, or scanned the code with another app. */
export const comingBack = (r: Room, name: string): number | null => r.people.find((p) => !p.here && !p.pad && p.name.toLowerCase() === name.toLowerCase())?.n ?? null;

/** Somebody new. */
export function enter(r: Room, n: number, name: string, pad = false): Room {
  const people = [...r.people.filter((p) => p.n !== n), { n, name, here: true, wins: 0, vote: null, ...(pad && { pad }) }];
  return passHost({ ...r, people, line: [...r.line.filter((x) => x !== n), n] });
}

/** Somebody's phone went quiet, or came back. */
export function setHere(r: Room, n: number, here: boolean): Room {
  const next = change(r, n, { here });
  return here ? passHost(n === r.owner ? { ...next, host: n } : next, false) : next;
}

/** Leaving for good. */
export function leave(r: Room, n: number): Room {
  const without = (list: readonly number[]) => list.filter((x) => x !== n);
  // Their seat stays theirs until the game ends: seats are fixed while it runs.
  return passHost({ ...r, people: r.people.filter((p) => p.n !== n), line: without(r.line) });
}

/** Gives the room a host if it needs one: whoever has been here longest. `away` also finds a stand-in for one whose phone is quiet. */
export function passHost(r: Room, away = true): Room {
  const host = person(r, r.host);
  const next = host && (host.here || !away) ? host.n : (present(r)[0]?.n ?? host?.n ?? null);
  // Only leaving gives the role up for good.
  const owner = person(r, r.owner) ? r.owner : next;
  return next === r.host && owner === r.owner ? r : { ...r, host: next, owner };
}

export const makeHost = (r: Room, n: number): Room => (person(r, n)?.here ? { ...r, host: n, owner: n, paused: false } : r);

// ---------- Choosing a game ----------

/** The game on this poster that would start: what the host chose there, or else the first that enough people are here for. */
function gameOn(r: Room, slug: string): string {
  const poster = posterBy(slug);
  if (!poster?.which) return slug;
  const { games, which } = poster;
  const chosen = games.find((g) => g.slug === r.options[poster.slug]?.[which.id]) ?? games.find((g) => g.fewest <= able(r, g).length);
  return (chosen ?? games[0]!).slug;
}

/** `slug` is a poster, or one of several games on a poster. */
export function pick(r: Room, slug: string): Room {
  const poster = posterBy(slug);
  const next = poster?.which && poster.slug !== slug ? setOption(r, poster.slug, poster.which.id, slug) : r;
  return { ...next, pick: gameOn(next, slug) };
}

export function choose(r: Room, by: number, slug: string): Room {
  if (r.phase !== 'choose') return r;
  if (r.voting) return change(r, by, { vote: posterSlug(slug) });
  return by === r.host ? pick(r, slug) : r;
}

export function setVoting(r: Room, voting: boolean): Room {
  if (r.phase !== 'choose' || r.voting === voting) return r;
  // The game in front when a vote ends is the one that was picked.
  const pick = voting ? r.pick : (ahead(r) ?? r.pick);
  return { ...r, voting, pick, people: r.people.map((p) => ({ ...p, vote: null })) };
}

export function votes(r: Room): Map<string, number> {
  const count = new Map<string, number>();
  for (const { vote } of present(r)) if (vote) count.set(vote, (count.get(vote) ?? 0) + 1);
  return count;
}

/** The posters with the most votes. */
export function leading(r: Room): string[] {
  const count = votes(r);
  const most = Math.max(0, ...count.values());
  return [...count].flatMap(([slug, n]) => (n === most ? [slug] : []));
}

/** The game that would start now, or null while a vote is open or tied. The host's vote settles a tie. */
export function ahead(r: Room): string | null {
  if (!r.voting) return r.pick;
  const tied = leading(r);
  const first = tied.length === 1 ? tied[0] : tied.find((slug) => slug === person(r, r.host)?.vote);
  return first ? gameOn(r, first) : null;
}

// ---------- Playing ----------

const waiting = (r: Room, game: string): number[] => {
  const can = able(r, gameBy(game));
  return r.line.filter((n) => can.some((p) => p.n === n));
};
/** Who gets the next go, or nobody when there is room for all. During a game, that is somebody who isn't in it. */
export function nextUp(r: Room, seats: number): number[] {
  if (r.outer || seats >= able(r, gameBy(r.pick)).length) return [];
  const busy = r.phase === 'ready' || r.phase === 'play';
  return waiting(r, r.pick).filter((n) => !busy || !r.seats.includes(n)).slice(0, seats);
}

/** These people play now, and anybody else who comes in sits after them. */
function sitDown(r: Room, playing: readonly number[]): Room {
  // Everyone keeps their side of the screen from game to game.
  const seats = [...playing].sort((a, b) => a - b);
  const others = Array.from({ length: MOST_SEATS }, (_, n) => n).filter((n) => !seats.includes(n));
  // A game within a game is nobody's turn.
  const line = r.outer ? r.line : [...r.line.filter((n) => !seats.includes(n)), ...playing];
  return { ...r, phase: 'ready', seats, chairs: [...seats, ...others], line, ready: [], winners: [], paused: false, round: r.round + 1 };
}

/** Seats whoever has waited longest, and sends them to the back of the line. */
export function start(r: Room, seats: number): Room {
  const pick = ahead(r);
  const playing = pick ? waiting(r, pick).slice(0, seats) : [];
  if (!pick || !playing.length || r.outer || running(r)) return r;
  return sitDown({ ...setVoting(r, false), pick }, playing);
}

/** Puts another game on in the middle of this one, for whoever of these is here. */
export function aside(r: Room, pick: string, playing: readonly number[]): Room {
  const game = gameBy(pick);
  const can = able(r, game);
  const seats = playing.filter((n) => r.seats.includes(n) && can.some((p) => p.n === n)).slice(0, game.seats);
  if (r.outer || r.phase !== 'play' || seats.length < Math.max(2, game.fewest)) return r;
  return sitDown({ ...r, pick, outer: { pick: r.pick, seats: r.seats, chairs: r.chairs } }, seats);
}

/** Back to the game that this one was a part of. */
export const resume = (r: Room): Room => (r.outer ? { ...r, ...r.outer, outer: null, phase: 'play', paused: false, ready: [], winners: [], round: r.round + 1 } : r);

/** The same game from the beginning, for whoever is still in it, and for whoever is waiting if there is room. */
export function again(r: Room): Room {
  const still = r.seats.filter((n) => person(r, n)?.here);
  const others = r.outer ? [] : waiting(r, r.pick).filter((n) => !still.includes(n));
  const playing = [...still, ...others].slice(0, Math.max(still.length, gameBy(r.pick).seats));
  return running(r) && playing.length ? sitDown(r, playing) : r;
}

/** Somebody has come in while a game is on. They play at once if it has room for them, and hasn't started yet or takes people in the middle. */
export function joinIn(r: Room, n: number): Room {
  const game = gameBy(r.pick);
  if (r.outer || !running(r) || r.seats.includes(n) || r.seats.length >= game.seats || !able(r, game).some((p) => p.n === n)) return r;
  // Without a gap: a game counts its players from the first seat.
  if (r.phase === 'play' ? !game.latecomers : r.chairs.indexOf(n) !== r.seats.length) return r;
  return { ...r, seats: [...r.seats, n], line: [...r.line.filter((x) => x !== n), n] };
}

export const running = (r: Room): boolean => r.phase === 'ready' || r.phase === 'play';
export const pause = (r: Room, paused: boolean): Room => (running(r) && r.paused !== paused ? { ...r, paused } : r);

export function setOption(r: Room, of: string, id: string, value: string): Room {
  const next = { ...r, options: { ...r.options, [of]: { ...r.options[of], [id]: value } } };
  // Choosing another game on the poster that is picked picks that game.
  const which = r.phase === 'choose' && posterBy(r.pick)?.slug === of && posterBy(of)?.which?.id === id;
  return which ? { ...next, pick: value } : next;
}

export function setReady(r: Room, n: number): Room {
  return r.phase === 'ready' && r.seats.includes(n) && !r.ready.includes(n) ? { ...r, ready: [...r.ready, n] } : r;
}

/** Everyone who is playing has their phone ready. Nobody waits for a phone that has gone. */
export const allReady = (r: Room): boolean => r.phase === 'ready' && !r.paused && r.ready.length > 0 && r.seats.every((n) => r.ready.includes(n) || !person(r, n)?.here);

export const play = (r: Room): Room => (r.phase === 'ready' ? { ...r, phase: 'play', paused: false } : r);

/** `winningSeats` are seats in this game. Beating nobody isn't a win. */
export function finish(r: Room, winningSeats: readonly number[]): Room {
  if (r.phase !== 'play') return r;
  const winners = r.seats.length > 1 ? winningSeats.flatMap((seat) => r.chairs[seat] ?? []).filter((n) => r.seats.includes(n)) : [];
  // What counts as a win is the game it is a part of.
  if (r.outer) return { ...r, phase: 'over', paused: false, winners };
  return { ...r, phase: 'over', paused: false, winners, people: r.people.map((p) => (winners.includes(p.n) ? { ...p, wins: p.wins + 1 } : p)) };
}

export const back = (r: Room): Room => ({ ...r, pick: r.outer?.pick ?? r.pick, outer: null, phase: 'choose', paused: false, seats: [], chairs: [], ready: [], winners: [] });

/** "Ana", "Ana and Ben", "Ana, Ben and Cleo". */
export function names(r: Room, list: readonly number[]): string {
  const all = list.flatMap((n) => person(r, n)?.name ?? []);
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}
