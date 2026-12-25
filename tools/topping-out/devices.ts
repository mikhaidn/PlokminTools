/** What people play with: which keys and gamepad buttons do what, and which device is which player. Knows nothing of the page. */
import { bit, clamp, REST, type Button, type Pad, type Player } from './rules.ts';

/** `keys` is the left half of a keyboard (or all of it, for one), `arrows` the right half, `touch` this very screen. */
export type Device = 'keys' | 'arrows' | 'touch' | `pad-${number}` | `phone-${number}`;

type Does = Button | 'left' | 'right' | 'up' | 'down';
/** By where a key is, so it works on every keyboard. Hits are under both hands for whoever has the keyboard to themselves. */
const KEYS: Record<'keys' | 'arrows', Record<string, Does>> = {
  keys: {
    KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Space: 'jump',
    KeyF: 'hit', KeyG: 'special', KeyH: 'heavy', KeyE: 'shield',
    KeyJ: 'hit', KeyK: 'special', KeyL: 'heavy', KeyI: 'shield',
  },
  arrows: {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Semicolon: 'jump',
    Comma: 'hit', Period: 'special', Slash: 'heavy', Quote: 'shield',
  },
};
export const KEY_DEVICES = ['keys', 'arrows'] as const;
export const deviceOfKey = (code: string): 'keys' | 'arrows' | null => KEY_DEVICES.find((d) => code in KEYS[d]) ?? null;

export function padOfKeys(device: 'keys' | 'arrows', down: ReadonlySet<string>): Pad {
  const on = new Set([...down].map((code) => KEYS[device][code]));
  const x = Number(on.has('right')) - Number(on.has('left'));
  const y = Number(on.has('up')) - Number(on.has('down'));
  const k = x && y ? Math.SQRT1_2 : 1;
  const b = (['hit', 'special', 'heavy', 'jump', 'shield'] as const).reduce((sum, name) => sum | (on.has(name) ? bit(name) : 0), 0);
  return { ...REST, x: x * k, y: y * k, b };
}

/** The usual layout: buttons from the bottom and clockwise from the right are A B X Y, or cross, circle, square, triangle. */
const GAMEPAD: Record<number, Button> = { 0: 'hit', 1: 'special', 2: 'jump', 3: 'jump', 4: 'shield', 5: 'grab', 6: 'shield', 7: 'shield' };
export const GAMEPAD_START = 9;
const DEAD = 0.2;
const live = (v: number) => (Math.abs(v) < DEAD ? 0 : clamp(Math.round((Math.sign(v) * (Math.abs(v) - DEAD) * 20) / (0.95 - DEAD)) / 20, -1, 1));

export function padOfGamepad(g: { axes: readonly number[]; buttons: readonly { pressed: boolean }[] }): Pad {
  const on = (i: number) => Number(g.buttons[i]?.pressed ?? false);
  const [cx, cy] = [live(g.axes[2] ?? 0), -live(g.axes[3] ?? 0)];
  const cross = { x: on(15) - on(14), y: on(12) - on(13) };
  let b = Object.entries(GAMEPAD).reduce((sum, [i, name]) => sum | (on(Number(i)) ? bit(name) : 0), 0);
  // The second stick is a heavy hit that way.
  if (Math.max(Math.abs(cx), Math.abs(cy)) > 0.5) b |= bit('heavy');
  return { x: cross.x || live(g.axes[0] ?? 0), y: cross.y || -live(g.axes[1] ?? 0) || 0, cx, cy: cy || 0, b };
}

/** Which device is which player. First come, first served. */
export class Players {
  readonly who: [Device | null, Device | null] = [null, null];

  of(device: Device): Player | null {
    const i = this.who.indexOf(device);
    return i < 0 ? null : (i as Player);
  }

  /** The place this device has or gets. A phone was paired on purpose, so it can take the place of something that wasn't. */
  join(device: Device): Player | null {
    const own = this.of(device);
    if (own !== null) return own;
    const free = this.who.indexOf(null);
    const place = free >= 0 ? free : device.startsWith('phone') ? this.who.findLastIndex((d) => !d!.startsWith('phone')) : -1;
    if (place < 0) return null;
    this.who[place] = device;
    return place as Player;
  }

  leave(device: Device): void {
    const i = this.of(device);
    if (i !== null) this.who[i] = null;
  }

  get count(): number {
    return this.who.filter(Boolean).length;
  }
}
