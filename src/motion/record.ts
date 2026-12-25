/**
 * The last few movements as text somebody can copy out of the game and paste into a chat, for when
 * "it feels off" is all there is to say. There is no server to send them to. Read one with
 * `node scripts/read-swings.ts <code>`.
 */
import type { MotionSample } from './peak.ts';
import type { Quat } from './quat.ts';
import type { Take } from './takes.ts';

export interface Recorded {
  take: Take;
  /** What the phone told the screen about it, and what came of that. Empty when the game saw nothing in it. */
  made: readonly string[];
}

export interface Recording {
  game: string;
  /** The numbers the game was going by, or null for the standard ones. */
  feel: object | null;
  /** The browser's own description of itself and the phone. */
  browser: string;
  moves: readonly Recorded[];
}

const MARK = 'swings1';
/** Bytes of motion in one code. It is pasted into a chat, so there is a limit to what's polite. */
const MOST = 3000;
/** While little happens, a reading this often will do. */
const SLOW = 150;
const SLOW_MS = 45;

const zigzag = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
const unzigzag = (n: number) => (n % 2 ? -(n + 1) / 2 : n / 2);

/** Time in ms, speed in steps of 4 degrees per second, attitude in hundredths. */
const whole = (s: MotionSample, t0: number) => [Math.round(s.t - t0), Math.round(s.rate / 4), ...s.q.map((v) => Math.round(v * 100))];

/** Each reading as its difference from the one before, in as few bytes as that takes. */
function pack(take: Take): number[] {
  const kept: MotionSample[] = [];
  for (const s of take) if (!kept.length || s.rate >= SLOW || s.t - kept.at(-1)!.t >= SLOW_MS) kept.push(s);
  const bytes: number[] = [];
  const put = (n: number) => {
    let v = zigzag(n);
    for (; v > 127; v = Math.floor(v / 128)) bytes.push((v % 128) + 128);
    bytes.push(v);
  };
  put(kept.length);
  let last = [0, 0, 0, 0, 0, 0];
  for (const s of kept) {
    const now = whole(s, kept[0]!.t);
    now.forEach((v, i) => put(v - last[i]!));
    last = now;
  }
  return bytes;
}

function* numbers(bytes: Uint8Array): Generator<number, undefined> {
  let [v, scale] = [0, 1];
  for (const b of bytes) {
    v += (b % 128) * scale;
    scale *= 128;
    if (b < 128) {
      yield unzigzag(v);
      [v, scale] = [0, 1];
    }
  }
}

const toText = (bytes: Iterable<number>) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromText = (text: string) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** The newest movements that fit. */
export function writeRecording({ moves, ...about }: Recording): string {
  const packed: { bytes: number[]; made: readonly string[] }[] = [];
  let size = 0;
  for (const { take, made } of moves.toReversed()) {
    const bytes = pack(take);
    size += bytes.length;
    if (packed.length && size > MOST) break;
    packed.unshift({ bytes, made });
  }
  const head = new TextEncoder().encode(JSON.stringify({ ...about, made: packed.map((p) => p.made) }));
  return [MARK, toText(head), toText(packed.flatMap((p) => p.bytes))].join('.');
}

export function readRecording(code: string): Recording {
  // Chats like to break long lines.
  const [mark, head, body] = code.replace(/\s+/g, '').split('.');
  if (mark !== MARK || !head || body === undefined) throw new Error('That isn’t a swing recording');
  const { made, ...about } = JSON.parse(new TextDecoder().decode(fromText(head))) as Omit<Recording, 'moves'> & { made: string[][] };
  const next = numbers(fromText(body));
  const number = () => {
    const { value } = next.next();
    if (value === undefined) throw new Error('The end of the recording is missing');
    return value;
  };
  const moves = made.map((m) => {
    let last = [0, 0, 0, 0, 0, 0];
    const take = Array.from({ length: number() }, () => {
      last = last.map((v) => v + number());
      const [t, rate, ...q] = last as [number, number, number, number, number, number];
      return { t, rate: rate * 4, q: q.map((v) => v / 100) as unknown as Quat };
    });
    return { take, made: m };
  });
  return { ...about, moves };
}

/** Keeps the last few movements while a game is played, and what came of them. */
export class Recorder {
  private readonly moves: { take: Take; made: string[] }[] = [];
  /** Said before the movement they belong to is over. */
  private pending: string[] = [];
  private endedAt = -Infinity;

  add(take: Take): void {
    this.moves.push({ take, made: this.pending });
    this.pending = [];
    this.endedAt = take.at(-1)!.t;
    if (this.moves.length > 8) this.moves.shift();
  }

  /** What the game made of the movement going on now. */
  note(text: string): void {
    this.pending.push(text);
  }

  /** What came of it, which is often known only once it is over. */
  result(text: string, now: number): void {
    const last = this.moves.at(-1);
    if (this.pending.length || !last || now - this.endedAt > 8000) this.pending.push(text);
    else if (last.made.at(-1) !== text) last.made.push(text);
  }

  get all(): readonly Recorded[] {
    return this.moves;
  }
}
