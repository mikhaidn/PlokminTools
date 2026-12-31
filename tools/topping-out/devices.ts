/** What people play with: which keys and gamepad buttons do what, and which device is which player. Knows nothing of the page. */
import type { PadGame } from '../../src/motion/gamepad.ts';
import { bit, clamp, MOST, REST, samePad, type Button, type Pad, type Player } from './rules.ts';
import { readToPhone, type ToPhone } from './wire.ts';

/** `keys` is the left half of a keyboard (or all of it, for one), `arrows` the right half, `touch` this very screen. */
export type Device = 'keys' | 'arrows' | 'touch' | `pad-${number}` | `phone-${number}`;

/** A key is all the way over at once, which is a run. With `walk` held it only leans. */
type Does = Button | 'left' | 'right' | 'up' | 'down' | 'walk';
const LEAN = 0.6;
/** By where a key is, so it works on every keyboard. Hits are under both hands for whoever has the keyboard to themselves. */
const KEYS: Record<'keys' | 'arrows', Record<string, Does>> = {
  keys: {
    KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Space: 'jump', ShiftLeft: 'walk',
    KeyF: 'hit', KeyG: 'special', KeyH: 'grab', KeyE: 'shield',
    KeyJ: 'hit', KeyK: 'special', KeyL: 'grab', KeyI: 'shield',
  },
  arrows: {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Semicolon: 'jump', ShiftRight: 'walk',
    Comma: 'hit', Period: 'special', Slash: 'grab', Quote: 'shield',
  },
};
export const KEY_DEVICES = ['keys', 'arrows'] as const;
export const deviceOfKey = (code: string): 'keys' | 'arrows' | null => KEY_DEVICES.find((d) => code in KEYS[d]) ?? null;

export function padOfKeys(device: 'keys' | 'arrows', down: ReadonlySet<string>): Pad {
  const on = new Set([...down].map((code) => KEYS[device][code]));
  const x = Number(on.has('right')) - Number(on.has('left'));
  const y = Number(on.has('up')) - Number(on.has('down'));
  const k = on.has('walk') ? LEAN : x && y ? Math.SQRT1_2 : 1;
  const b = (['hit', 'special', 'jump', 'shield', 'grab'] as const).reduce((sum, name) => sum | (on.has(name) ? bit(name) : 0), 0);
  return { ...REST, x: x * k, y: y * (x && y ? Math.SQRT1_2 : 1), b };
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

/** How much of what happens to you is felt. */
export const SHAKES: Record<Extract<ToPhone, { k: 'feel' }>['what'], number> = { hit: 0.5, struck: 1, out: 1 };

/** In the lobby, a gamepad at the big screen says the same things as a phone. */
export const riggerPad: PadGame = {
  help: [['A', 'hit'], ['B', 'special'], ['X or Y', 'jump'], ['LB, LT, RT', 'shield'], ['RB', 'grab'], ['Right stick', 'heavy hit']],
  hand: (out) => {
    let pad = REST;
    let seq = 0;
    let tapping = false;
    let stale = 0;
    return {
      moment: (m) => {
        if (tapping) return void (m.pressed('a') && out.tell({ k: 'tap', at: m.t }));
        const next = padOfGamepad(m.raw);
        // The button that closed the menu isn't a hit.
        stale = m.fresh ? next.b : stale & next.b;
        next.b &= ~stale;
        if (samePad(next, pad)) return;
        pad = next;
        out.tell({ k: 'pad', seq: seq++, at: m.t, ...pad });
      },
      message: (data) => {
        const msg = readToPhone(data);
        if (msg?.k === 'feel') out.shake(SHAKES[msg.what] * (0.4 + 0.6 * msg.force));
        else if (msg?.k === 'taps') tapping = msg.on;
      },
    };
  },
};

/** Which device is which player. First come, first served, and nobody's place is empty with somebody after it. */
export class Players {
  readonly who: Device[] = [];

  of(device: Device): Player | null {
    const i = this.who.indexOf(device);
    return i < 0 ? null : i;
  }

  /**
   * The place this device has or gets. A phone was paired on purpose, so it can take the place of
   * something that wasn't: one that `isLeft`, or any at all once every place is taken. Whoever
   * plays on this screen has a phone too.
   */
  join(device: Device, isLeft: (d: Device) => boolean = () => false): Player | null {
    const own = this.of(device);
    if (own !== null) return own;
    const full = this.who.length >= MOST;
    const place = isPhone(device) ? this.who.findLastIndex((d) => !isPhone(d) && d !== 'touch' && (full || isLeft(d))) : -1;
    if (place < 0 && full) return null;
    if (place < 0) return this.who.push(device) - 1;
    this.who[place] = device;
    return place;
  }

  /** Somebody goes on with something else. */
  swap(from: Device, to: Device): void {
    const i = this.of(from);
    if (i !== null && this.of(to) === null) this.who[i] = to;
  }

  leave(device: Device): void {
    const i = this.of(device);
    if (i !== null) this.who.splice(i, 1);
  }

  /** Phones in the order of their seats, which is the order of their colours in the lobby. */
  bySeat(): void {
    this.who.sort((a, b) => (isPhone(a) && isPhone(b) ? seatOf(a)! - seatOf(b)! : 0));
  }

  get count(): number {
    return this.who.length;
  }
}

const isPhone = (device: Device) => device.startsWith('phone-');
/** Which seat this phone has, or null for anything else. */
export const seatOf = (device: Device | undefined): number | null => (device && isPhone(device) ? Number(device.slice(6)) : null);
