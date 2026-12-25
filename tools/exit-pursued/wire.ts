/** What the phone and the screen say to each other. It comes from another device, so every message is checked. */
import { ALL_BUTTONS, HANDS, type Guard, type Hand, type Pad, type Player } from './rules.ts';

export type FromPhone =
  /** The controller from `at` on, on the screen's clock. Without `at`, from now on. `hand` is the part of it that this is. */
  | { k: 'pad'; seq: number; at: number | null; pad: Pad; hand: Hand }
  | { k: 'ping'; at: number }
  | { k: 'start' }
  /** A finger landing during the check of the TV's delay. */
  | { k: 'tap'; at: number };

/** What a phone shows around its thumbs. */
export interface PhoneView {
  k: 'view';
  /** Which player it is, or null while it only watches. */
  player: Player | null;
  playing: boolean;
  guard: Guard;
  armed: boolean;
  /** Which set is on, out of `last` on either side of the middle, and who has the right of way. */
  set: number;
  last: number;
  lead: Player | null;
  title: string;
  detail: string;
}
/** Things that are felt: a parry, a touch made, a touch taken. */
export const FEELINGS = ['clash', 'hit', 'touched'] as const;
export type Feeling = (typeof FEELINGS)[number];
export type ToPhone =
  | PhoneView
  | { k: 'pong'; at: number; now: number }
  | { k: 'feel'; what: Feeling }
  | { k: 'taps'; on: boolean };

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const whole = (v: unknown, lo: number, hi: number): v is number => num(v, lo, hi) && Number.isInteger(v);
const time = (v: unknown): v is number => num(v, 0, Number.MAX_SAFE_INTEGER);
const words = (v: unknown): v is string => typeof v === 'string' && v.length <= 120;
const seat = (v: unknown): v is Player | null => v === null || v === 0 || v === 1;
const fields = (data: unknown) => (typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null);

export function readFromPhone(data: unknown): FromPhone | null {
  const m = fields(data);
  switch (m?.k) {
    case 'pad': {
      const { seq, at, x, y, g, b, hand = 0 } = m;
      if (!time(seq) || !(at === null || time(at)) || !num(x, -1, 1) || !num(y, -1, 1) || !(g === null || whole(g, 0, 2)) || !whole(b, 0, ALL_BUTTONS) || !HANDS.includes(hand as Hand)) return null;
      return { k: 'pad', seq, at, pad: { x, y, g: g as Guard | null, b }, hand: hand as Hand };
    }
    case 'ping':
    case 'tap':
      return time(m.at) ? { k: m.k, at: m.at } : null;
    case 'start':
      return { k: 'start' };
    default:
      return null;
  }
}

export function readToPhone(data: unknown): ToPhone | null {
  const m = fields(data);
  switch (m?.k) {
    case 'view': {
      const { player, playing, guard, armed, set, last, lead, title, detail } = m;
      if (!seat(player) || !seat(lead) || typeof playing !== 'boolean' || typeof armed !== 'boolean' || !whole(guard, 0, 2) || !whole(last, 1, 3) || !whole(set, -last, last)) return null;
      return words(title) && words(detail) ? { k: 'view', player, playing, guard: guard as Guard, armed, set, last, lead, title, detail } : null;
    }
    case 'pong':
      return time(m.at) && time(m.now) ? { k: 'pong', at: m.at, now: m.now } : null;
    case 'feel':
      return FEELINGS.includes(m.what as Feeling) ? { k: 'feel', what: m.what as Feeling } : null;
    case 'taps':
      return typeof m.on === 'boolean' ? { k: 'taps', on: m.on } : null;
    default:
      return null;
  }
}
