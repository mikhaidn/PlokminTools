/**
 * What a big screen and the phone that is its camera say to each other. The phone finds the people in its
 * own pictures, and only where they are is sent, about 500 bytes for each picture. Pure.
 */
import type { Body, Pair, Point, Sight } from './body.ts';

export type ToBig =
  /** The camera is on. `id` is the phone's, and `name` the camera's. */
  | { t: 'hello'; id: string; name: string }
  | { t: 'ping'; at: number }
  /** A `Sight` on the big screen's clock, and the width of its picture in its own heights. */
  | { t: 'sight'; sight: Sight; width: number }
  | { t: 'felt'; n: number; stretch: number | null }
  /** Somebody has turned it off on the phone. */
  | { t: 'bye' };

export type ToEye =
  | { t: 'pong'; at: number; now: number }
  /** How many to look for. */
  | { t: 'people'; people: number }
  /** Look closely at this hand, as in `Grips`. */
  | { t: 'feel'; n: number; hand: Point; size: number }
  /** The big screen needs no camera now, or another phone has become it. */
  | { t: 'bye'; why: 'off' | 'moved' };

/** Nobody plays with more than this, and a message with more isn't from our phone. */
const MOST_PEOPLE = 4;
const LONGEST = 8000;
const PAIRS = ['shoulders', 'elbows', 'wrists', 'hands', 'hips', 'knees', 'ankles'] as const;
const NUMBERS = 3 * (1 + 2 * PAIRS.length);

const round = (v: number) => Math.round(v * 1000) / 1000;
const flat = (p: Point) => [round(p.x), round(p.y), round(p.seen)];
const packBody = (b: Body): number[] => [b.head, ...PAIRS.flatMap((name) => b[name])].flatMap(flat);

function unpackBody(list: unknown): Body | null {
  if (!Array.isArray(list) || list.length !== NUMBERS || !list.every((v) => num(v, -20, 20))) return null;
  const point = (n: number): Point => ({ x: list[3 * n] as number, y: list[3 * n + 1] as number, seen: list[3 * n + 2] as number });
  const pairs = Object.fromEntries(PAIRS.map((name, i): [string, Pair] => [name, [point(1 + 2 * i), point(2 + 2 * i)]]));
  return { head: point(0), ...pairs } as unknown as Body;
}

/** Makes a message small. Everything else goes as it is. */
export function pack(msg: ToBig): object {
  if (msg.t !== 'sight') return msg;
  const { at, light, people } = msg.sight;
  return { t: 'sight', at: Math.round(at * 10) / 10, light: round(light), width: round(msg.width), people: people.map(packBody) };
}

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const time = (v: unknown): v is number => num(v, 0, Number.MAX_SAFE_INTEGER);

function parse(data: unknown): Record<string, unknown> | null {
  if (typeof data !== 'string' || data.length > LONGEST) return null;
  try {
    const m: unknown = JSON.parse(data);
    return typeof m === 'object' && m !== null ? (m as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Messages come from another device, so nothing is taken on trust. */
export function readToBig(data: unknown): ToBig | null {
  const m = parse(data);
  switch (m?.t) {
    case 'hello':
      return typeof m.id === 'string' && /^[\w-]{8,64}$/.test(m.id) && typeof m.name === 'string' ? { t: 'hello', id: m.id, name: m.name.slice(0, 100) } : null;
    case 'ping':
      return time(m.at) ? { t: 'ping', at: m.at } : null;
    case 'sight': {
      const { at, light, width, people } = m;
      if (!time(at) || !num(light, 0, 1) || !num(width, 0.2, 5) || !Array.isArray(people) || people.length > MOST_PEOPLE) return null;
      const bodies = people.map(unpackBody);
      return bodies.includes(null) ? null : { t: 'sight', width, sight: { at, light, people: bodies as Body[] } };
    }
    case 'felt':
      return time(m.n) && (m.stretch === null || num(m.stretch, 0, 100)) ? { t: 'felt', n: m.n, stretch: m.stretch } : null;
    case 'bye':
      return { t: 'bye' };
    default:
      return null;
  }
}

export function readToEye(data: unknown): ToEye | null {
  const m = parse(data);
  switch (m?.t) {
    case 'pong':
      return time(m.at) && time(m.now) ? { t: 'pong', at: m.at, now: m.now } : null;
    case 'people':
      return Number.isInteger(m.people) && num(m.people, 1, MOST_PEOPLE) ? { t: 'people', people: m.people } : null;
    case 'feel': {
      const hand = m.hand as Partial<Point> | null | undefined;
      return time(m.n) && num(m.size, 0, 5) && num(hand?.x, -20, 20) && num(hand?.y, -20, 20) ? { t: 'feel', n: m.n, size: m.size, hand: { x: hand!.x!, y: hand!.y!, seen: 1 } } : null;
    }
    case 'bye':
      return m.why === 'off' || m.why === 'moved' ? { t: 'bye', why: m.why } : null;
    default:
      return null;
  }
}
