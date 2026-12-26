/**
 * What a phone and a screen say to each other once connected. Any phone page that speaks this
 * is a controller, whatever it uses for input. Times are ms on the screen's clock.
 */
import type { Quat, V3 } from './quat.ts';
import { MOST_SEATS } from './seats.ts';

export type ToScreen =
  /** First message: which phone this is, so it gets its old place back after a dropout. */
  | { t: 'hello'; id: string; name?: string }
  | { t: 'ping'; at: number }
  /** Phone attitude, turned so that north is towards the screen, and how it is being pushed (push.ts). Unreliable and frequent. */
  | { t: 'pose'; q: Quat; at?: number; push?: V3 }
  /** Where the phone has worked out that it points: -1 to 1, right and up. For games with a mark on the screen. As frequent as a pose. */
  | { t: 'aim'; x: number; y: number }
  | { t: 'swing'; seq: number; at: number; power: number; lift: number; curve: number }
  /** Anything else a game understands, stamped like a swing. What the names mean is the game's business, and which of the numbers it uses: aim and curve are -1 (left) to 1. */
  | { t: 'act'; seq: number; at: number; name: string; power: number; aim: number; curve: number }
  /** A finger landing, while the screen is having its delay checked (delay-check.ts). */
  | { t: 'tap'; at: number }
  /** A button on the phone. */
  | { t: 'press'; button: 'start' | 'stop' }
  /** Whatever else a game wants to say, such as a bet or a drawing. The game checks what is in it. */
  | { t: 'game'; data: unknown };

const CUES = ['hit', 'net', 'miss', 'block', 'clash', 'struck', 'strike'] as const;
export type CueKind = (typeof CUES)[number];

export type ToPhone =
  /** Which player this phone is, counting from 0. */
  | { t: 'seat'; player: number }
  | { t: 'pong'; at: number; now: number }
  /** Something to feel and hear. `force` is 0 to 1, for games where it matters how hard. */
  | { t: 'cue'; kind: CueKind; force?: number }
  /** Tap in time with the ball on the screen, until it says to stop. */
  | { t: 'taps'; on: boolean }
  /** What to show in your hand. */
  | { t: 'status'; playing: boolean; title: string; detail: string }
  /** Every place is taken. */
  | { t: 'full' }
  /** The same player has joined from somewhere else, so this page should let go. */
  | { t: 'moved' }
  /** For one phone's eyes: the game's own message, which its phone page checks. */
  | { t: 'game'; data: unknown };

/** The longest message a game may send, in characters. Every browser takes 64 KB in a single piece (RFC 8841, section 6). */
export const MOST_GAME_DATA = 60_000;
export const LONGEST_NAME = 12;

/** A name as it is shown: one line, no longer than there is room for. */
export const tidyName = (name: string): string => [...name.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, LONGEST_NAME).join('').trim();

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const time = (v: unknown): v is number => num(v, 0, Number.MAX_SAFE_INTEGER);
const short = (v: unknown): v is string => typeof v === 'string' && v.length <= 200;

function parse(data: unknown): Record<string, unknown> | null {
  if (typeof data !== 'string' || data.length > MOST_GAME_DATA) return null;
  try {
    const m: unknown = JSON.parse(data);
    if (typeof m !== 'object' || m === null) return null;
    const msg = m as Record<string, unknown>;
    return msg.t === 'game' || data.length <= 2000 ? msg : null;
  } catch {
    return null;
  }
}

/** Messages come from another device, so nothing is taken on trust. */
export function readToScreen(data: unknown): ToScreen | null {
  const m = parse(data);
  switch (m?.t) {
    case 'hello':
      if (typeof m.id !== 'string' || !/^[\w-]{8,64}$/.test(m.id)) return null;
      return short(m.name) && tidyName(m.name) ? { t: 'hello', id: m.id, name: tidyName(m.name) } : { t: 'hello', id: m.id };
    case 'ping':
      return time(m.at) ? { t: 'ping', at: m.at } : null;
    case 'pose':
      if (!Array.isArray(m.q) || m.q.length !== 4 || !m.q.every((v) => num(v, -1.01, 1.01))) return null;
      return {
        t: 'pose',
        q: m.q as unknown as Quat,
        ...(time(m.at) ? { at: m.at } : {}),
        ...(Array.isArray(m.push) && m.push.length === 3 && m.push.every((v) => num(v, -10, 10)) ? { push: m.push as unknown as V3 } : {}),
      };
    case 'aim':
      return num(m.x, -1, 1) && num(m.y, -1, 1) ? { t: 'aim', x: m.x, y: m.y } : null;
    case 'swing': {
      const { seq, at, power, lift, curve } = m;
      return time(seq) && time(at) && num(power, 0, 1) && num(lift, -1, 1) && num(curve, -1, 1) ? { t: 'swing', seq, at, power, lift, curve } : null;
    }
    case 'act': {
      const { seq, at, name, power, aim = 0, curve = 0 } = m;
      if (!time(seq) || !time(at) || typeof name !== 'string' || !/^[a-z-]{1,24}$/.test(name)) return null;
      return num(power, 0, 1) && num(aim, -1, 1) && num(curve, -1, 1) ? { t: 'act', seq, at, name, power, aim, curve } : null;
    }
    case 'tap':
      return time(m.at) ? { t: 'tap', at: m.at } : null;
    case 'press':
      return m.button === 'start' || m.button === 'stop' ? { t: 'press', button: m.button } : null;
    case 'game':
      return 'data' in m ? { t: 'game', data: m.data } : null;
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
      if (!kind) return null;
      return num(m.force, 0, 1) ? { t: 'cue', kind, force: m.force } : { t: 'cue', kind };
    }
    case 'taps':
      return typeof m.on === 'boolean' ? { t: 'taps', on: m.on } : null;
    case 'status':
      return typeof m.playing === 'boolean' && short(m.title) && short(m.detail) ? { t: 'status', playing: m.playing, title: m.title, detail: m.detail } : null;
    case 'full':
    case 'moved':
      return { t: m.t };
    case 'game':
      return 'data' in m ? { t: 'game', data: m.data } : null;
    default:
      return null;
  }
}
