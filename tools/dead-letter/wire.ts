/** What the screen and a phone say to each other. A phone hears only what its own player may see. Pure. */
import type { Seat } from '../../src/motion/seats.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { FEEL } from './board.ts';
import { accused, canStart, here, isFake, LETTERS, nameOf, resting, roundsOf, shownAt, unrest, winners, type Claim, type Phase, type State, type Vote } from './game.ts';

export type FromPhone =
  /** Where the finger is on the board, over and over. `n` goes up, because they can arrive in any order. */
  | { k: 'finger'; n: number; x: number; y: number }
  /** It has let go. */
  | { k: 'lift'; n: number }
  | { k: 'call'; on: Seat }
  | { k: 'vote'; turn: number; on: Vote }
  /** Only computers say this here. People have voices. */
  | { k: 'claim'; claim: Claim }
  | { k: 'start' };

export interface Other {
  seat: Seat;
  name: string;
  claim: Claim | null;
}
/** One word, as somebody at the table sees it. */
export interface Table {
  k: 'table';
  phase: Exclude<Phase, 'idle' | 'end'>;
  turn: number;
  round: number;
  rounds: number;
  ask: string;
  letters: string;
  /** The letters this player was shown, with a dot for each of the others. */
  secret: string;
  /** What a fake wants it to say, or null for everybody else. */
  lie: string | null;
  got: string;
  /** Milliseconds, or null without a clock. */
  left: number | null;
  others: Other[];
  calls: number;
  off: { seat: Seat; by: Seat } | null;
  /** Undefined until this player has voted. */
  vote?: Vote;
  waiting: string[];
  /** Once it is over. */
  reveal: { truth: string; fakes: Seat[]; named: Vote | undefined; gain: number; points: number } | null;
}
export interface Lobby {
  k: 'lobby';
  ready: boolean;
  names: string[];
  /** After a game, who won it. */
  winners: string[] | null;
  points: number;
}
export type View = Table | Lobby | { k: 'late' };
/** Where the planchette is, over and over. */
export interface Move {
  k: 'move';
  x: number;
  y: number;
  /** From 0 to 1, how close it is to settling on a letter. */
  rest: number;
  /** How much they are working against each other. */
  unrest: number;
}

export function viewFor(s: State, seat: Seat): View {
  if (resting(s) || !s.word) return { k: 'lobby', ready: canStart(s), names: here(s).map((p) => nameOf(s, p)), winners: s.phase === 'end' ? winners(s).map((p) => nameOf(s, p)) : null, points: s.people[seat]?.points ?? 0 };
  const w = s.word;
  const i = w.circle.indexOf(seat);
  if (i < 0) return { k: 'late' };
  const over = s.phase === 'reveal';
  return {
    k: 'table', phase: s.phase as Table['phase'], turn: s.turn, round: s.round, rounds: roundsOf(s), ask: w.ask, letters: w.letters,
    secret: [...w.truth].map((c, n) => (w.shown[i]![n] ? c : '·')).join(''),
    lie: isFake(s, seat) ? w.lie : null, got: w.got,
    left: s.ends === null ? null : s.ends - s.now,
    others: w.circle.filter((p) => p !== seat).map((p) => ({ seat: p, name: nameOf(s, p), claim: s.claims[p] ?? null })),
    calls: s.calls[seat] ?? 0, off: s.off && s.now < s.off.until ? { seat: s.off.seat, by: s.off.by } : null,
    ...(s.votes[seat] !== undefined && { vote: s.votes[seat] }),
    waiting: s.phase === 'accuse' ? w.circle.filter((p) => s.votes[p] === undefined).map((p) => nameOf(s, p)) : [],
    reveal: over ? { truth: w.truth, fakes: [...w.fakes], named: accused(s), gain: s.gains[seat] ?? 0, points: s.people[seat]?.points ?? 0 } : null,
  };
}
const tidy = (n: number): number => Math.round(n * 1000) / 1000;
export function moveOf(s: State): Move {
  const at = shownAt(s);
  return { k: 'move', x: tidy(at.x), y: tidy(at.y), rest: s.phase === 'slide' ? tidy(Math.min(1, s.glide.rest / FEEL.rest)) : 0, unrest: tidy(unrest(s)) };
}

// ---------- Checks. All of this comes from another device. ----------

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const whole = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && num(v, lo, hi);
const isSeat = (v: unknown): v is Seat => whole(v, 0, MOST_SEATS - 1);
const text = (v: unknown, most = 80): v is string => typeof v === 'string' && v.length <= most;
const record = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null);
const LONGEST = 12;

function readClaim(v: unknown): Claim | null {
  const c = record(v);
  return c && (c.slot === null || whole(c.slot, 0, LONGEST)) && typeof c.right === 'boolean' ? { slot: c.slot as number | null, right: c.right } : null;
}

export function readFromPhone(data: unknown): FromPhone | null {
  const m = record(data);
  switch (m?.k) {
    case 'finger':
      return whole(m.n, 0, Number.MAX_SAFE_INTEGER) && num(m.x, -2, 2) && num(m.y, -2, 2) ? { k: 'finger', n: m.n, x: m.x, y: m.y } : null;
    case 'lift':
      return whole(m.n, 0, Number.MAX_SAFE_INTEGER) ? { k: 'lift', n: m.n } : null;
    case 'call':
      return isSeat(m.on) ? { k: 'call', on: m.on } : null;
    case 'vote':
      return whole(m.turn, 0, Number.MAX_SAFE_INTEGER) && (m.on === null || isSeat(m.on)) ? { k: 'vote', turn: m.turn, on: m.on } : null;
    case 'claim': {
      const claim = readClaim(m.claim);
      return claim && { k: 'claim', claim };
    }
    case 'start':
      return { k: 'start' };
    default:
      return null;
  }
}

const PHASES: readonly Table['phase'][] = ['touch', 'slide', 'stamp', 'accuse', 'reveal'];

/** The screen belongs to somebody else too, so a phone checks as well. */
export function readFromScreen(data: unknown): View | Move | null {
  const m = record(data);
  switch (m?.k) {
    case 'move':
      return num(m.x, -2, 2) && num(m.y, -2, 2) && num(m.rest, 0, 1) && num(m.unrest, 0, 1) ? { k: 'move', x: m.x, y: m.y, rest: m.rest, unrest: m.unrest } : null;
    case 'late':
      return { k: 'late' };
    case 'lobby': {
      const names = (v: unknown): v is string[] => Array.isArray(v) && v.length <= MOST_SEATS && v.every((n) => text(n));
      return typeof m.ready === 'boolean' && names(m.names) && (m.winners === null || names(m.winners)) && num(m.points, 0, 1000) ? { k: 'lobby', ready: m.ready, names: m.names, winners: m.winners, points: m.points } : null;
    }
    case 'table': {
      const phase = PHASES.find((p) => p === m.phase);
      const plain = text(m.ask) && text(m.letters, LETTERS) && m.letters.length === LETTERS && text(m.secret, LONGEST) && (m.lie === null || text(m.lie, LONGEST)) && text(m.got, LONGEST);
      const counts = [m.turn, m.round, m.rounds, m.calls].every((v) => whole(v, 0, Number.MAX_SAFE_INTEGER)) && (m.left === null || num(m.left, -1e6, 1e6));
      if (!phase || !plain || !counts || !Array.isArray(m.others) || m.others.length >= MOST_SEATS || !Array.isArray(m.waiting) || !m.waiting.every((n) => text(n))) return null;
      const others = m.others.map(record);
      if (!others.every((o) => o && isSeat(o.seat) && text(o.name) && (o.claim === null || readClaim(o.claim)))) return null;
      const off = record(m.off);
      if (off && !(isSeat(off.seat) && isSeat(off.by))) return null;
      const r = record(m.reveal);
      const isVote = (v: unknown) => v === undefined || v === null || isSeat(v);
      if (!isVote(m.vote)) return null;
      if (r && !(text(r.truth, LONGEST) && Array.isArray(r.fakes) && r.fakes.every(isSeat) && isVote(r.named) && num(r.gain, 0, 100) && num(r.points, 0, 1000))) return null;
      return m as unknown as Table;
    }
    default:
      return null;
  }
}
