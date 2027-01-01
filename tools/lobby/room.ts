/** Who is in the room, who decides, and who plays next. Pure: every change returns a new room. */
import type { Half } from '../../src/motion/keyboard.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { COMPANY, COMS, gameBy, posterBy, posterSlug, type Game } from './games.ts';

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
  /** That gamepad is really this half of the keyboard. */
  keys?: Half;
  /** They sit out: in the room, but in no game until they say so. */
  out?: true;
  /** The computer plays for them. They are only here for a game that the host wanted them in. */
  com?: true;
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
  /** Player 1 first: in the order they came, or the one they pressed in (`lineUp`). The host's role is passed on in that order. */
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
  /** Who has pressed so far, while everybody does so in the order they want to play. */
  lineup: readonly number[] | null;
}

export const emptyRoom = (pick: string): Room => ({ people: [], host: null, owner: null, phase: 'choose', pick, voting: false, line: [], seats: [], chairs: [], ready: [], winners: [], round: 0, paused: false, options: {}, outer: null, lineup: null });

export const person = (r: Room, n: number | null): Person | undefined => r.people.find((p) => p.n === n);
export const present = (r: Room): readonly Person[] => r.people.filter((p) => p.here);
/** Whoever is here, doesn't sit out, and has what the game needs. */
export const able = (r: Room, game: Pick<Game, 'phoneOnly'>): readonly Person[] => present(r).filter((p) => !p.out && !(p.pad && game.phoneOnly));
/** Whoever is here in person. */
export const people = (r: Room): readonly Person[] => present(r).filter((p) => !p.com);

/** Names for computer players, by their place. Few people are called these. */
const COM_NAMES = ['Wick', 'Ember', 'Flint', 'Tallow', 'Cinder', 'Moth', 'Snuff', 'Taper'] as const;

/** How many computer players would join this game if it started now. */
export function comsFor(r: Room, game: Game): number {
  const option = game.options.find((o) => o.id === COMS.id);
  const playing = able(r, game).filter((p) => !p.com).length;
  if (!option || !playing) return 0;
  const chosen = r.options[game.slug]?.[COMS.id] ?? option.usual;
  const wanted = chosen === COMS.usual ? (playing < 2 ? COMPANY : Math.max(0, game.fewest - playing)) : Number(chosen) || 0;
  // Somebody who is only away for a moment keeps their place.
  const free = MOST_SEATS - r.people.filter((p) => !p.com).length;
  return Math.max(0, Math.min(wanted, free, game.seats - playing));
}

/** How many would play this game if it started now. */
export const playersFor = (r: Room, game: Game): number => able(r, game).filter((p) => !p.com).length + comsFor(r, game);

function withoutComs(r: Room): Room {
  const coms = r.people.flatMap((p) => (p.com ? [p.n] : []));
  return coms.length ? { ...r, people: r.people.filter((p) => !p.com), line: r.line.filter((n) => !coms.includes(n)) } : r;
}
/** The room with new computer players for this game, and where they are. */
function withComs(r: Room, slug: string): [Room, number[]] {
  const fresh = withoutComs(r);
  const taken = (name: string) => fresh.people.some((p) => p.name.toLowerCase() === name.toLowerCase());
  const places = Array.from({ length: MOST_SEATS }, (_, n) => n).filter((n) => !person(fresh, n)).slice(0, comsFor(fresh, gameBy(slug)));
  const coms = places.map((n): Person => ({ n, name: taken(COM_NAMES[n]!) ? `${COM_NAMES[n]!} 2` : COM_NAMES[n]!, here: true, wins: 0, vote: null, com: true }));
  return [places.length ? { ...fresh, people: [...fresh.people, ...coms], line: [...fresh.line, ...places] } : fresh, places];
}

const change = (r: Room, n: number, to: Partial<Person>): Room => ({ ...r, people: r.people.map((p) => (p.n === n ? { ...p, ...to } : p)) });

/** The place a newcomer would get, or null when the room is full. People who left for a moment keep theirs as long as there is room. In a game with computer players, a newcomer takes over from one, and rather from one with nothing to do at the moment. */
export function placeFor(r: Room): number | null {
  const coms = r.people.filter((p) => p.com);
  const com = coms.find((p) => !r.seats.includes(p.n)) ?? coms[0];
  if (running(r) && com) return com.n;
  const free = Array.from({ length: MOST_SEATS }, (_, n) => n).find((n) => !person(r, n));
  return free ?? com?.n ?? r.people.find((p) => !p.here && !isPlaying(r, p.n) && p.n !== r.owner)?.n ?? null;
}

/** In the game, or in the one it is a part of. */
export const isPlaying = (r: Room, n: number): boolean => r.seats.includes(n) || !!r.outer?.seats.includes(n);

/** Whoever has the game on their phone without playing, where it can be watched like that. Somebody with a gamepad has the big screen. */
export function watchers(r: Room): readonly Person[] {
  if (!running(r) || r.outer || !gameBy(r.pick).watchable) return [];
  return people(r).filter((p) => !p.pad && !r.seats.includes(p.n));
}

/** Who a phone we don't know probably is: somebody by that name whose own phone has gone. They cleared their browser, or scanned the code with another app. */
export const comingBack = (r: Room, name: string): number | null => r.people.find((p) => !p.here && !p.pad && p.name.toLowerCase() === name.toLowerCase())?.n ?? null;

/** Somebody new. */
export function enter(r: Room, n: number, name: string, pad = false, keys: Half | null = null): Room {
  // They take over from whoever that was, so nobody has said yet that they are ready.
  const ready = r.ready.filter((x) => x !== n);
  const people = [...r.people.filter((p) => p.n !== n), { n, name, here: true, wins: 0, vote: null, ...(pad && { pad }), ...(keys && { keys }) }];
  return passHost({ ...r, people, ready, line: [...r.line.filter((x) => x !== n), n] });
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
  return passHost({ ...r, people: r.people.filter((p) => p.n !== n), line: without(r.line), lineup: r.lineup && without(r.lineup) });
}

/** Gives the room a host if it needs one: whoever has been here longest. `away` also finds a stand-in for one whose phone is quiet. */
export function passHost(r: Room, away = true): Room {
  const host = person(r, r.host);
  const next = host && (host.here || !away) ? host.n : (people(r)[0]?.n ?? host?.n ?? null);
  // Only leaving gives the role up for good.
  const owner = person(r, r.owner) ? r.owner : next;
  return next === r.host && owner === r.owner ? r : { ...r, host: next, owner };
}

export const makeHost = (r: Room, n: number): Room => (people(r).some((p) => p.n === n) ? { ...r, host: n, owner: n, paused: false } : r);

// ---------- Who is player 1 ----------

/** Which player somebody is, from 1, or null for whoever sits out. */
export function playerNumber(r: Room, n: number): number | null {
  const at = r.people.filter((p) => !p.out).findIndex((p) => p.n === n);
  return at < 0 ? null : at + 1;
}

/** Seats are fixed while a game runs, so this is for in between. */
export const canLineUp = (r: Room): boolean => r.phase === 'choose' && people(r).length > 1;
/** From now on, everybody presses in the order they want to play. */
export const openLineup = (r: Room): Room => (canLineUp(r) && !r.lineup ? { ...r, lineup: [] } : r);
export const lineUp = (r: Room, n: number): Room => (r.lineup && person(r, n)?.here && !r.lineup.includes(n) ? { ...r, lineup: [...r.lineup, n] } : r);
export const cancelLineup = (r: Room): Room => (r.lineup ? { ...r, lineup: null } : r);
export const allLinedUp = (r: Room): boolean => !!r.lineup?.length && people(r).every((p) => r.lineup!.includes(p.n));

/** Whoever pressed plays in that order, and also goes first where not everybody fits. Whoever is here and didn't press sits out. Names, colours and wins stay with the person. */
export function closeLineup(r: Room): Room {
  const { lineup } = r;
  if (!lineup?.length) return cancelLineup(r);
  const settle = ({ out, ...p }: Person): Person => (!lineup.includes(p.n) && (p.here || out) ? { ...p, out: true } : p);
  const rest = r.people.filter((p) => !lineup.includes(p.n));
  return { ...r, lineup: null, people: [...lineup.flatMap((n) => person(r, n) ?? []), ...rest].map(settle), line: [...lineup, ...r.line.filter((n) => !lineup.includes(n))] };
}

/** No longer sits out. */
export const comeIn = (r: Room, n: number): Room => (person(r, n)?.out ? { ...r, people: r.people.map(({ out, ...p }) => (out && p.n !== n ? { ...p, out } : p)) } : r);

// ---------- Choosing a game ----------

/** The game on this poster that would start: what the host chose there, or else the first that enough people are here for. */
function gameOn(r: Room, slug: string): string {
  const poster = posterBy(slug);
  if (!poster?.which) return slug;
  const { games, which } = poster;
  const chosen = games.find((g) => g.slug === r.options[poster.slug]?.[which.id]) ?? games.find((g) => g.fewest <= playersFor(r, g));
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
  // Everyone keeps their side of the screen from game to game, by which player they are.
  const at = (n: number) => r.people.findIndex((p) => p.n === n);
  const seats = [...playing].sort((a, b) => at(a) - at(b));
  const others = Array.from({ length: MOST_SEATS }, (_, n) => n).filter((n) => !seats.includes(n));
  // A game within a game is nobody's turn.
  const line = r.outer ? r.line : [...r.line.filter((n) => !seats.includes(n)), ...playing];
  return { ...r, phase: 'ready', seats, chairs: [...seats, ...others], line, ready: seats.filter((n) => person(r, n)?.com), winners: [], paused: false, lineup: null, round: r.round + 1 };
}

/** Seats whoever has waited longest, and sends them to the back of the line. */
export function start(r: Room, seats: number): Room {
  const pick = ahead(r);
  if (!pick || r.outer || running(r)) return r;
  const playing = waiting(withoutComs(r), pick).slice(0, seats);
  if (!playing.length) return r;
  const [full, coms] = withComs({ ...setVoting(r, false), pick }, pick);
  return sitDown(full, [...playing, ...coms]);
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
  if (!running(r)) return r;
  // The host may have chosen other computer players by now. In a game within a game they are who they are.
  const [room, coms] = r.outer ? [r, []] : withComs(r, r.pick);
  const still = r.seats.filter((n) => person(room, n)?.here && !coms.includes(n));
  const others = r.outer ? [] : waiting(room, r.pick).filter((n) => !still.includes(n) && !coms.includes(n));
  const playing = [...still, ...others].slice(0, Math.max(still.length, gameBy(r.pick).seats));
  return playing.length ? sitDown(room, [...playing, ...coms]) : r;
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

export const back = (r: Room): Room => ({ ...withoutComs(r), pick: r.outer?.pick ?? r.pick, outer: null, lineup: null, phase: 'choose', paused: false, seats: [], chairs: [], ready: [], winners: [] });

/** "Ana", "Ana and Ben", "Ana, Ben and Cleo". */
export function names(r: Room, list: readonly number[]): string {
  const all = list.flatMap((n) => person(r, n)?.name ?? []);
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}
