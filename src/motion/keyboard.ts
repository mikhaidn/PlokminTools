/**
 * A keyboard as a gamepad, or as two for two people: WASD and what is around it, and the arrows
 * and what is left of them. Games never know, except for the words about buttons (`keyWords`).
 * Knows of no page.
 */
import { padId, padNumber, PAD_KEYS, type PadGame, type PadKey, type RawPad } from './gamepad.ts';

export type Half = 'left' | 'right';
export const HALVES: readonly Half[] = ['left', 'right'];

type Way = 'up' | 'down' | 'left' | 'right';
/** `second` turns the keys for the stick into the other stick for as long as it is held. */
type Does = Exclude<PadKey, Way | 'start' | 'back' | 'ls' | 'rs'> | `stick-${Way}` | 'second';

const ARROWS: Readonly<Record<string, Does>> = { ArrowUp: 'stick-up', ArrowLeft: 'stick-left', ArrowDown: 'stick-down', ArrowRight: 'stick-right' };
/** By where a key is, so it works on every keyboard. */
const KEYS: Readonly<Record<Half, Readonly<Record<string, Does>>>> = {
  left: {
    KeyW: 'stick-up', KeyA: 'stick-left', KeyS: 'stick-down', KeyD: 'stick-right',
    KeyF: 'a', KeyG: 'b', Space: 'x', KeyT: 'y', KeyQ: 'lb', KeyE: 'rb', KeyR: 'lt', KeyV: 'rt', KeyH: 'second',
  },
  right: {
    ...ARROWS,
    Comma: 'a', Period: 'b', Semicolon: 'x', Quote: 'y', BracketLeft: 'lb', BracketRight: 'rb', KeyP: 'lt', KeyM: 'rt', Slash: 'second',
  },
};
/** For whoever has the left half and the keyboard to themselves: the arrows, and the buttons under the other hand. */
const SPARE: Readonly<Record<string, Does>> = { ...ARROWS, KeyJ: 'a', KeyK: 'b', KeyL: 'second' };

/** Far from any real one's number. */
const FIRST = 100;
export const halfNumber = (half: Half): number => FIRST + HALVES.indexOf(half);
export const halfOf = (number: number | null): Half | null => HALVES[(number ?? 0) - FIRST] ?? null;
export const halfOfId = (id: string): Half | null => halfOf(padNumber(id));
export const halfId = (half: Half): string => padId(halfNumber(half));

/** A tap counts for this long, or a slow frame would miss it. */
const LEAST_MS = 40;
/** A key is all or nothing. For aiming, the stick goes from the first of these to all the way over, in the time of the second. */
const [GENTLY, RAMP_MS] = [0.42, 500];

export class Keyboard {
  /** Who plays. */
  readonly halves = new Set<Half>();
  /** Taps are small steps, and holding on gets faster. For games that aim with the stick. */
  gentle = false;
  private readonly held = new Map<string, { since: number; until: number }>();

  /** What a key does, and for whom. Null when it is nobody's. */
  private find(code: string): { half: Half; does: Does } | null {
    for (const half of this.halves) if (Object.hasOwn(KEYS[half], code)) return { half, does: KEYS[half][code]! };
    return this.halves.has('left') && !this.halves.has('right') && Object.hasOwn(SPARE, code) ? { half: 'left', does: SPARE[code]! } : null;
  }
  has(code: string): boolean {
    return this.find(code) !== null;
  }

  /** Whether this key lets a second person in: one of the right half that nobody uses yet. */
  invites(code: string): boolean {
    return this.halves.has('left') && !this.has(code) && Object.hasOwn(KEYS.right, code);
  }

  join(half: Half): void {
    this.halves.add(half);
    this.clear();
  }
  leave(half: Half): void {
    this.halves.delete(half);
    this.clear();
  }

  press(code: string, t: number): void {
    this.held.set(code, { since: t, until: Infinity });
  }
  release(code: string, t: number): void {
    const key = this.held.get(code);
    if (key) key.until = Math.max(t, key.since + LEAST_MS);
  }
  /** Nobody hears about keys that are let go of on another page. */
  clear(): void {
    this.held.clear();
  }

  /** As the browser would show them. */
  pads(t: number): RawPad[] {
    for (const [code, { until }] of this.held) if (until <= t) this.held.delete(code);
    return [...this.halves].map((half) => {
      const down = new Map<Does, number>();
      for (const [code, { since }] of this.held) {
        const key = this.find(code);
        if (key?.half === half) down.set(key.does, Math.min(since, down.get(key.does) ?? Infinity));
      }
      const push = (way: Way) => {
        const since = down.get(`stick-${way}`);
        return since === undefined ? 0 : this.gentle ? Math.min(1, GENTLY + ((1 - GENTLY) * (t - since)) / RAMP_MS) : 1;
      };
      const stick = [push('right') - push('left'), push('down') - push('up')];
      const axes = down.has('second') ? [0, 0, ...stick] : [...stick, 0, 0];
      return { index: halfNumber(half), axes, buttons: PAD_KEYS.map((key) => ({ pressed: down.has(key as Does), value: Number(down.has(key as Does)) })) };
    });
  }
}

// ---------- What to call it ----------

/** What each half is called, as a player. */
export const HALF_NAMES: Readonly<Record<Half, string>> = { left: 'WASD', right: 'Arrows' };

const LABELS: Readonly<Record<Half, Readonly<Record<string, string>>>> = {
  left: { A: 'F', B: 'G', X: 'Space', Y: 'T', LB: 'Q', RB: 'E', LT: 'R', RT: 'V', stick: 'WASD', second: 'H with WASD', sides: 'A or D', Up: 'W', Down: 'S' },
  right: { A: 'Comma', B: 'Period', X: 'Semicolon', Y: 'Quote', LB: '[', RB: ']', LT: 'P', RT: 'M', stick: 'Arrows', second: 'Slash with arrows', sides: '← or →', Up: '↑', Down: '↓' },
};
/** The longer ones first. */
const BUTTONS = / or right stick round|[Rr]ight stick|[Ll]eft stick|Stick or cross|[Ll]ean the stick|[Ss]tick|Left and right|\b(?:LB|RB|LT|RT)\b|\bUp\b|\bDown\b|\b[ABXY]\b/g;

/** Words about a gamepad's buttons, for whoever has keys instead: "Hold A" is "Hold F". Not for text with somebody's name in it. */
export function keyWords(half: Half, text: string): string {
  const label = LABELS[half];
  return text.replace(BUTTONS, (found) => {
    if (found.startsWith(' or')) return '';
    if (/^[Rr]ight/.test(found)) return label.second!;
    if (/^[Ll]ean/.test(found)) return `${found.startsWith('L') ? 'Hold' : 'hold'} ${label.sides}`;
    if (/stick/i.test(found)) return label.stick!;
    if (found === 'Left and right') return label.sides!;
    return label[found]!;
  });
}

/** Keys have no cross to go slowly with: a tap does that. */
export const keyHelp = (half: Half, help: PadGame['help']): PadGame['help'] => help.filter(([button]) => button !== 'Cross').map(([button, does]) => [keyWords(half, button), does]);
