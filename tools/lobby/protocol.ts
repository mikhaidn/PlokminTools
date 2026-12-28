/**
 * What the lobby and a phone say to each other. A game's own messages travel over the same
 * connection, and are told apart by having no `r`.
 */
import { HALVES } from '../../src/motion/keyboard.ts';
import { tidyName } from '../../src/motion/protocol.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import type { Chosen, Outer, Person, Phase, Room } from './room.ts';

export type ToLobby =
  | { r: 'enter'; id: string; name: string }
  /** Still here. A phone that says nothing for a few seconds counts as gone. */
  | { r: 'beat' }
  /** Pick this game, or vote for it. */
  | { r: 'choose'; game: string }
  /** The phone is ready for the game that is about to start. */
  | { r: 'ready' }
  | { r: 'leave' }
  /** The next player is me, while everybody lines up. Or else: I don't sit out any more. */
  | { r: 'here' }
  // The rest is for the host.
  | { r: 'voting'; on: boolean }
  | { r: 'start' }
  | { r: 'back' }
  /** Open the menu, which holds the game still, or close it. */
  | { r: 'pause'; on: boolean }
  /** The same game from the beginning. */
  | { r: 'again' }
  | { r: 'option'; game: string; id: string; value: string }
  /** One of the game's own actions. */
  | { r: 'act'; id: string }
  /** Everybody presses in the order they want to play. */
  | { r: 'lineup'; to: 'open' | 'done' | 'cancel' }
  | { r: 'host'; n: number }
  | { r: 'remove'; n: number };

export type FromLobby =
  | { r: 'beat' }
  | { r: 'room'; me: number; room: Room }
  | { r: 'full' }
  /** Taken out by the host, or taken over by another tab. */
  | { r: 'out'; why: 'removed' | 'moved' };

const LONGEST = 4000;

function parse(data: unknown): Record<string, unknown> | null {
  if (typeof data !== 'string' || data.length > LONGEST) return null;
  try {
    const m: unknown = JSON.parse(data);
    return typeof m === 'object' && m !== null && 'r' in m ? (m as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const place = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < MOST_SEATS;
const slug = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);
const places = (v: unknown): v is number[] => Array.isArray(v) && v.length <= MOST_SEATS && v.every(place);

/** Messages come from another device, so nothing is taken on trust. */
export function readToLobby(data: unknown): ToLobby | null {
  const m = parse(data);
  switch (m?.r) {
    case 'enter': {
      const name = typeof m.name === 'string' && m.name.length <= 200 ? tidyName(m.name) : '';
      return typeof m.id === 'string' && /^[\w-]{8,64}$/.test(m.id) && name ? { r: 'enter', id: m.id, name } : null;
    }
    case 'choose':
      return slug(m.game) ? { r: 'choose', game: m.game } : null;
    case 'voting':
    case 'pause':
      return typeof m.on === 'boolean' ? { r: m.r, on: m.on } : null;
    case 'option':
      return slug(m.game) && slug(m.id) && slug(m.value) ? { r: 'option', game: m.game, id: m.id, value: m.value } : null;
    case 'lineup':
      return m.to === 'open' || m.to === 'done' || m.to === 'cancel' ? { r: 'lineup', to: m.to } : null;
    case 'act':
      return slug(m.id) ? { r: 'act', id: m.id } : null;
    case 'host':
    case 'remove':
      return place(m.n) ? { r: m.r, n: m.n } : null;
    case 'beat':
    case 'ready':
    case 'leave':
    case 'here':
    case 'start':
    case 'back':
    case 'again':
      return { r: m.r };
    default:
      return null;
  }
}

function readPerson(v: unknown): Person | null {
  const p = v as Person | null;
  if (typeof p !== 'object' || p === null || !place(p.n) || typeof p.name !== 'string' || typeof p.here !== 'boolean') return null;
  if (!Number.isInteger(p.wins) || !(p.vote === null || slug(p.vote))) return null;
  return { n: p.n, name: tidyName(p.name), here: p.here, wins: p.wins, vote: p.vote, ...(p.pad === true && { pad: true as const }), ...(HALVES.includes(p.keys!) && { keys: p.keys! }), ...(p.out === true && { out: true as const }), ...(p.com === true && { com: true as const }) };
}

/** A page from before a game had options has none to tell. */
function readOptions(v: unknown): Chosen {
  if (typeof v !== 'object' || v === null) return {};
  const chosen = (set: unknown) => Object.entries(typeof set === 'object' && set !== null ? set : {}).filter((e): e is [string, string] => slug(e[0]) && slug(e[1]));
  return Object.fromEntries(Object.entries(v).flatMap(([game, set]) => (slug(game) ? [[game, Object.fromEntries(chosen(set))]] : [])));
}

function readOuter(v: unknown): Outer | null {
  const o = v as Outer | null | undefined;
  return o && slug(o.pick) && places(o.seats) && places(o.chairs) ? { pick: o.pick, seats: o.seats, chairs: o.chairs } : null;
}

const PHASES: readonly Phase[] = ['choose', 'ready', 'play', 'over'];

export function readRoom(v: unknown): Room | null {
  const r = v as Room | null;
  if (typeof r !== 'object' || r === null || !Array.isArray(r.people) || r.people.length > MOST_SEATS) return null;
  const people = r.people.map(readPerson);
  const { host, pick, voting, line, seats, ready, winners, round } = r;
  // A page from before latecomers has only the seats.
  const chairs = r.chairs ?? seats;
  const phase = PHASES.find((p) => p === r.phase);
  if (!phase || !people.every((p) => p !== null) || !(host === null || place(host)) || !slug(pick) || typeof voting !== 'boolean' || !Number.isInteger(round)) return null;
  return places(line) && places(seats) && places(chairs) && places(ready) && places(winners) ? { people, host, phase, pick, voting, line, seats, chairs, ready, winners, round, owner: place(r.owner) ? r.owner : host, paused: r.paused === true, options: readOptions(r.options), outer: readOuter(r.outer), lineup: places(r.lineup) ? r.lineup : null } : null;
}

export function readFromLobby(data: unknown): FromLobby | null {
  const m = parse(data);
  switch (m?.r) {
    case 'beat':
    case 'full':
      return { r: m.r };
    case 'out':
      return m.why === 'removed' || m.why === 'moved' ? { r: 'out', why: m.why } : null;
    case 'room': {
      const room = readRoom(m.room);
      return room && place(m.me) ? { r: 'room', me: m.me, room } : null;
    }
    default:
      return null;
  }
}
