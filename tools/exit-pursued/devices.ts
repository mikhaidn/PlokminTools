/** What people play with: which keys and gamepad buttons do what, and which device is which player. Knows nothing of the page. */
import type { PadGame } from '../../src/motion/gamepad.ts';
import { bit, HIGH, LOW, REST, samePad, WALKS, type Button, type Pad, type Player } from './rules.ts';
import { readToPhone, type Feeling } from './wire.ts';

/** `keys` is the left half of a keyboard (or all of it, for one), `arrows` the right half, `touch` this very screen. */
export type Device = 'keys' | 'arrows' | 'touch' | `pad-${number}` | `phone-${number}`;

type Does = Button | 'left' | 'right' | 'up' | 'down';
/** By where a key is, so it works on every keyboard. */
const KEYS: Record<'keys' | 'arrows', Record<string, Does>> = {
  keys: {
    KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Space: 'jump',
    KeyF: 'lunge', KeyG: 'throw', KeyE: 'duck', KeyJ: 'lunge', KeyK: 'throw', KeyL: 'duck',
  },
  arrows: {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Slash: 'jump',
    Comma: 'lunge', Period: 'throw', Semicolon: 'duck',
  },
};
export const KEY_DEVICES = ['keys', 'arrows'] as const;
export const deviceOfKey = (code: string): 'keys' | 'arrows' | null => KEY_DEVICES.find((d) => code in KEYS[d]) ?? null;

export function padOfKeys(device: 'keys' | 'arrows', down: ReadonlySet<string>): Pad {
  const on = new Set([...down].map((code) => KEYS[device][code]));
  const b = (['lunge', 'throw', 'jump', 'duck'] as const).reduce((sum, name) => sum | (on.has(name) ? bit(name) : 0), 0);
  return { ...REST, x: Number(on.has('right')) - Number(on.has('left')), y: Number(on.has('up')) - Number(on.has('down')), b };
}

/** The usual layout: buttons from the bottom and clockwise from the right are A B X Y, or cross, circle, square, triangle. */
const GAMEPAD: Record<number, Button> = { 0: 'lunge', 1: 'throw', 2: 'jump', 3: 'jump', 4: 'duck', 5: 'duck', 6: 'duck', 7: 'lunge' };
export const GAMEPAD_START = 9;
const sideOf = (v: number, dead: number) => (v > dead ? 1 : v < -dead ? -1 : 0);

export function padOfGamepad(g: { axes: readonly number[]; buttons: readonly { pressed: boolean }[] }): Pad {
  const on = (i: number) => Number(g.buttons[i]?.pressed ?? false);
  const [lx, ly, ry] = [g.axes[0] ?? 0, -(g.axes[1] ?? 0), -(g.axes[3] ?? 0)];
  return {
    x: on(15) - on(14) || sideOf(lx, 0.3) * (Math.abs(lx) > 0.8 ? 1 : WALKS),
    // Only when it is meant: a stick pushed sideways is rarely quite level.
    y: on(12) - on(13) || (Math.abs(ly) > Math.abs(lx) * 0.8 ? sideOf(ly, 0.6) : 0),
    // The second stick is the blade.
    g: ry > 0.5 ? HIGH : ry < -0.5 ? LOW : null,
    b: Object.entries(GAMEPAD).reduce((sum, [i, name]) => sum | (on(Number(i)) ? bit(name) : 0), 0),
  };
}

/** How much of what happens is felt. */
export const SHAKES: Record<Feeling, number> = { clash: 0.35, hit: 0.6, touched: 1 };

/** In the lobby, a gamepad at the big screen says the same things as a phone. */
export const foilPad: PadGame = {
  help: [['Stick', 'move, and the blade up and down'], ['A', 'lunge'], ['B', 'throw your sword'], ['X or Y', 'jump'], ['LB, RB, LT', 'duck and crawl, or roll']],
  hand: (out) => {
    let pad = REST;
    let seq = 0;
    let tapping = false;
    let stale = 0;
    return {
      moment: (m) => {
        if (tapping) return void (m.pressed('a') && out.tell({ k: 'tap', at: m.t }));
        const next = padOfGamepad(m.raw);
        // The button that closed the menu isn't a lunge.
        stale = m.fresh ? next.b : stale & next.b;
        next.b &= ~stale;
        if (samePad(next, pad)) return;
        pad = next;
        out.tell({ k: 'pad', seq: seq++, at: m.t, ...pad });
      },
      message: (data) => {
        const msg = readToPhone(data);
        if (msg?.k === 'feel') out.shake(SHAKES[msg.what]);
        else if (msg?.k === 'taps') tapping = msg.on;
      },
    };
  },
};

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
