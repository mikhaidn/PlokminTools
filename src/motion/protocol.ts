/**
 * What a phone and a screen say to each other once connected. Any phone page that speaks this
 * is a controller, whatever it uses for input. Times are ms on the screen's clock.
 */
import type { Quat } from './quat.ts';
import { MOST_SEATS } from './seats.ts';

export type ToScreen =
  /** First message: which phone this is, so it gets its old place back after a dropout. */
  | { t: 'hello'; id: string }
  | { t: 'ping'; at: number }
  /** Phone attitude, turned so that north is towards the screen. Unreliable and frequent. */
  | { t: 'pose'; q: Quat }
  | { t: 'swing'; seq: number; at: number; power: number; lift: number; curve: number }
  /** Anything else a game understands, stamped like a swing. What the names mean is the game's business, and which of the numbers it uses: aim and curve are -1 (left) to 1. */
  | { t: 'act'; seq: number; at: number; name: string; power: number; aim: number; curve: number }
  /** A button on the phone. */
  | { t: 'press'; button: 'start' | 'stop' };

const CUES = ['hit', 'net', 'miss', 'block', 'clash', 'struck', 'strike'] as const;
export type CueKind = (typeof CUES)[number];

export type ToPhone =
  /** Which player this phone is, counting from 0. */
  | { t: 'seat'; player: number }
  | { t: 'pong'; at: number; now: number }
  /** Something to feel and hear. */
  | { t: 'cue'; kind: CueKind }
  /** What to show in your hand. */
  | { t: 'status'; playing: boolean; title: string; detail: string };

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const time = (v: unknown): v is number => num(v, 0, Number.MAX_SAFE_INTEGER);
const short = (v: unknown): v is string => typeof v === 'string' && v.length <= 200;

function parse(data: unknown): Record<string, unknown> | null {
  if (typeof data !== 'string' || data.length > 2000) return null;
  try {
    const m: unknown = JSON.parse(data);
    return typeof m === 'object' && m !== null ? (m as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Messages come from another device, so nothing is taken on trust. */
export function readToScreen(data: unknown): ToScreen | null {
  const m = parse(data);
  switch (m?.t) {
    case 'hello':
      return typeof m.id === 'string' && /^[\w-]{8,64}$/.test(m.id) ? { t: 'hello', id: m.id } : null;
    case 'ping':
      return time(m.at) ? { t: 'ping', at: m.at } : null;
    case 'pose':
      return Array.isArray(m.q) && m.q.length === 4 && m.q.every((v) => num(v, -1.01, 1.01)) ? { t: 'pose', q: m.q as unknown as Quat } : null;
    case 'swing': {
      const { seq, at, power, lift, curve } = m;
      return time(seq) && time(at) && num(power, 0, 1) && num(lift, -1, 1) && num(curve, -1, 1) ? { t: 'swing', seq, at, power, lift, curve } : null;
    }
    case 'act': {
      const { seq, at, name, power, aim = 0, curve = 0 } = m;
      if (!time(seq) || !time(at) || typeof name !== 'string' || !/^[a-z-]{1,24}$/.test(name)) return null;
      return num(power, 0, 1) && num(aim, -1, 1) && num(curve, -1, 1) ? { t: 'act', seq, at, name, power, aim, curve } : null;
    }
    case 'press':
      return m.button === 'start' || m.button === 'stop' ? { t: 'press', button: m.button } : null;
    default:
      return null;
  }
}

export function readToPhone(data: unknown): ToPhone | null {
  const m = parse(data);
  switch (m?.t) {
    case 'seat':
      return Number.isInteger(m.player) && num(m.player, 0, MOST_SEATS - 1) ? { t: 'seat', player: m.player } : null;
    case 'pong':
      return time(m.at) && time(m.now) ? { t: 'pong', at: m.at, now: m.now } : null;
    case 'cue': {
      const kind = CUES.find((k) => k === m.kind);
      return kind ? { t: 'cue', kind } : null;
    }
    case 'status':
      return typeof m.playing === 'boolean' && short(m.title) && short(m.detail) ? { t: 'status', playing: m.playing, title: m.title, detail: m.detail } : null;
    default:
      return null;
  }
}
