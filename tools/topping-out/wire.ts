/** What the phone and the screen say to each other. It comes from another device, so every message is checked. */
import type { FromCast } from '../../src/motion/mirror.ts';
import { HANDS, type Hand } from './gestures.ts';
import { ALL_BUTTONS, isFighter, MOST, STOCKS, type FighterKind, type Pad, type Player } from './rules.ts';

export type FromPhone =
  /** The controller from `at` on, on the screen's clock. Without `at`, from now on. `hand` is the part of it that this is: see Input. `near`: they look at the phone, so the TV's delay is nothing to them. */
  | { k: 'pad'; seq: number; at: number | null; pad: Pad; hand: Hand; near: boolean }
  | { k: 'ping'; at: number }
  | { k: 'start' }
  | { k: 'reset' }
  | { k: 'targets' }
  /** Whom they want to play. */
  | { k: 'fighter'; kind: FighterKind }
  /** On to the next stage. */
  | { k: 'stage' }
  /** A finger landing during the check of the TV's delay. */
  | { k: 'tap'; at: number };

/** What a phone shows above its buttons. */
export interface PhoneView {
  k: 'view';
  /** Which player it is, or null while it only watches. */
  player: Player | null;
  playing: boolean;
  practice: boolean;
  /** Null in target test, where there is none. */
  damage: number | null;
  stocks: number;
  /** How many stocks everybody started with. */
  most: number;
  /** Whom they play, or will. */
  fighter: FighterKind;
  /** Whether changing that now would do anything. */
  swap: boolean;
  /** What the next fight's stage is called. */
  stage: string;
  title: string;
  detail: string;
  /** Everybody's, for the fight on the phone itself. */
  names: readonly (string | null)[];
  /** The best target test on this screen so far, in ticks. */
  best: number | null;
  /** There is a big screen for everybody, with the sound on. Without one, each phone makes its own. */
  shared: boolean;
}
export type ToPhone =
  | PhoneView
  | { k: 'pong'; at: number; now: number }
  /** Something happened to you. `force` is 0 to 1. */
  | { k: 'feel'; what: 'hit' | 'struck' | 'out'; force: number }
  | { k: 'taps'; on: boolean };
export type Said = ToPhone | FromCast;

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const time = (v: unknown): v is number => num(v, 0, Number.MAX_SAFE_INTEGER);
const words = (v: unknown): v is string => typeof v === 'string' && v.length <= 120;
const fields = (data: unknown) => (typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null);

export function readFromPhone(data: unknown): FromPhone | null {
  const m = fields(data);
  switch (m?.k) {
    case 'pad': {
      const { seq, at, x, y, cx = 0, cy = 0, b, hand = 0, near = false } = m;
      if (!time(seq) || !(at === null || time(at)) || ![x, y, cx, cy].every((v) => num(v, -1, 1)) || !num(b, 0, ALL_BUTTONS) || !Number.isInteger(b) || !HANDS.includes(hand as Hand) || typeof near !== 'boolean') return null;
      return { k: 'pad', seq, at, pad: { x, y, cx, cy, b } as Pad, hand: hand as Hand, near };
    }
    case 'ping':
    case 'tap':
      return time(m.at) ? { k: m.k, at: m.at } : null;
    case 'fighter':
      return isFighter(m.kind) ? { k: 'fighter', kind: m.kind } : null;
    case 'start':
    case 'reset':
    case 'targets':
    case 'stage':
      return { k: m.k };
    default:
      return null;
  }
}

export function readToPhone(data: unknown): ToPhone | null {
  const m = fields(data);
  switch (m?.k) {
    case 'view': {
      const { player, playing, practice, damage, stocks, most, fighter, swap, stage, title, detail, names, best, shared } = m;
      if (!(player === null || (num(player, 0, MOST - 1) && Number.isInteger(player))) || typeof playing !== 'boolean' || typeof practice !== 'boolean' || !isFighter(fighter) || typeof swap !== 'boolean') return null;
      if (!Array.isArray(names) || names.length > MOST || !names.every((name): name is string | null => name === null || words(name)) || !(best === null || time(best)) || typeof shared !== 'boolean') return null;
      return (damage === null || num(damage, 0, 999)) && num(stocks, 0, STOCKS) && num(most, 1, STOCKS) && words(stage) && words(title) && words(detail) ? { k: 'view', player, playing, practice, damage, stocks, most, fighter, swap, stage, title, detail, names, best, shared } : null;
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
