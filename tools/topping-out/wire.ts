/** What the phone and the screen say to each other. It comes from another device, so every message is checked. */
import { ALL_BUTTONS, STOCKS, type Pad } from './rules.ts';

export type FromPhone =
  /** The controller from `at` on, on the screen's clock. Without `at`, from now on. Only a gamepad has a second stick. */
  | { k: 'pad'; seq: number; at: number | null; pad: Pad }
  | { k: 'ping'; at: number }
  | { k: 'start' }
  | { k: 'reset' }
  /** A finger landing during the check of the TV's delay. */
  | { k: 'tap'; at: number };

/** What a phone shows above its buttons. */
export interface PhoneView {
  k: 'view';
  /** Which player it is, or null while it only watches. */
  player: 0 | 1 | null;
  playing: boolean;
  practice: boolean;
  damage: number;
  stocks: number;
  title: string;
  detail: string;
}
export type ToPhone =
  | PhoneView
  | { k: 'pong'; at: number; now: number }
  /** Something happened to you. `force` is 0 to 1. */
  | { k: 'feel'; what: 'hit' | 'struck' | 'out'; force: number }
  | { k: 'taps'; on: boolean };

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const time = (v: unknown): v is number => num(v, 0, Number.MAX_SAFE_INTEGER);
const words = (v: unknown): v is string => typeof v === 'string' && v.length <= 120;
const fields = (data: unknown) => (typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null);

export function readFromPhone(data: unknown): FromPhone | null {
  const m = fields(data);
  switch (m?.k) {
    case 'pad': {
      const { seq, at, x, y, cx = 0, cy = 0, b } = m;
      if (!time(seq) || !(at === null || time(at)) || ![x, y, cx, cy].every((v) => num(v, -1, 1)) || !num(b, 0, ALL_BUTTONS) || !Number.isInteger(b)) return null;
      return { k: 'pad', seq, at, pad: { x, y, cx, cy, b } as Pad };
    }
    case 'ping':
    case 'tap':
      return time(m.at) ? { k: m.k, at: m.at } : null;
    case 'start':
    case 'reset':
      return { k: m.k };
    default:
      return null;
  }
}

export function readToPhone(data: unknown): ToPhone | null {
  const m = fields(data);
  switch (m?.k) {
    case 'view': {
      const { player, playing, practice, damage, stocks, title, detail } = m;
      if (!(player === 0 || player === 1 || player === null) || typeof playing !== 'boolean' || typeof practice !== 'boolean') return null;
      return num(damage, 0, 999) && num(stocks, 0, STOCKS) && words(title) && words(detail) ? { k: 'view', player, playing, practice, damage, stocks, title, detail } : null;
    }
    case 'pong':
      return time(m.at) && time(m.now) ? { k: 'pong', at: m.at, now: m.now } : null;
    case 'feel':
      return (m.what === 'hit' || m.what === 'struck' || m.what === 'out') && num(m.force, 0, 1) ? { k: 'feel', what: m.what, force: m.force } : null;
    case 'taps':
      return typeof m.on === 'boolean' ? { k: 'taps', on: m.on } : null;
    default:
      return null;
  }
}
