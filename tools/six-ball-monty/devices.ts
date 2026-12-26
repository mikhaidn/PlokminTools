/** What people play with: which keys and gamepad buttons do what, and which device is which player. Knows nothing of the page. */
import type { PadGame, PadMoment } from '../../src/motion/gamepad.ts';
import { MOST, type Player } from './match.ts';
import type { Side } from './rack.ts';
import type { Act } from './table.ts';
import { readToPhone } from './wire.ts';

/** `keys` is the left half of a keyboard, `arrows` the right half, `touch` this very screen. A gamepad at the big screen counts as a phone. */
export type Device = 'keys' | 'arrows' | 'touch' | `phone-${number}`;

type Does = 'left' | 'right' | 'soft' | 'turn' | 'back' | 'drop';
/** By where a key is, so it works on every keyboard. */
const KEYS: Record<'keys' | 'arrows', Record<string, Does>> = {
  keys: { KeyA: 'left', KeyD: 'right', KeyS: 'soft', KeyW: 'turn', KeyE: 'turn', KeyQ: 'back', Space: 'drop' },
  arrows: { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'soft', ArrowUp: 'turn', Period: 'turn', Comma: 'back', Enter: 'drop', Slash: 'drop' },
};
export const KEY_DEVICES = ['keys', 'arrows'] as const;
export type KeyDevice = (typeof KEY_DEVICES)[number];
export const deviceOfKey = (code: string): KeyDevice | null => KEY_DEVICES.find((d) => code in KEYS[d]) ?? null;

/** Held to one side, a piece goes on by itself: after this long, and then this often. */
const AFTER_MS = 170;
const EVERY_MS = 42;

/** Something held to one side, turned into steps. Call `wait` with every frame. */
export class Repeat {
  private way: Side | 0 = 0;
  private next = 0;
  constructor(private readonly say: (act: Act, at: number) => void) {}

  hold(way: Side | 0, t: number): void {
    if (way === this.way) return;
    this.way = way;
    this.next = t + AFTER_MS;
    if (way) this.say({ do: 'shift', by: way }, t);
  }
  wait(t: number): void {
    if (!this.way) return;
    // After a pause it doesn't catch up.
    if (t - this.next > 5 * EVERY_MS) this.next = t;
    for (; this.next <= t; this.next += EVERY_MS) this.say({ do: 'shift', by: this.way }, this.next);
  }
}

/** One half of a keyboard. */
export class Keys {
  private readonly down: string[] = [];
  private readonly repeat: Repeat;
  constructor(private readonly device: KeyDevice, private readonly say: (act: Act, at: number) => void) {
    this.repeat = new Repeat(say);
  }

  private does(code: string): Does | undefined {
    return KEYS[this.device][code];
  }
  private sideways(t: number): void {
    // Of two at once, the last one counts.
    const last = this.down.map((code) => this.does(code)).findLast((d) => d === 'left' || d === 'right');
    this.repeat.hold(last === 'left' ? -1 : last === 'right' ? 1 : 0, t);
  }
  press(code: string, t: number): void {
    if (this.down.includes(code)) return;
    this.down.push(code);
    const does = this.does(code);
    if (does === 'turn' || does === 'back') this.say({ do: 'turn', by: does === 'turn' ? 1 : -1 }, t);
    else if (does === 'drop') this.say({ do: 'drop' }, t);
    else if (does === 'soft') this.say({ do: 'soft', on: true }, t);
    else this.sideways(t);
  }
  release(code: string, t: number): void {
    const i = this.down.indexOf(code);
    if (i < 0) return;
    this.down.splice(i, 1);
    if (this.does(code) === 'soft') this.say({ do: 'soft', on: false }, t);
    else this.sideways(t);
  }
  releaseAll(t: number): void {
    for (const code of [...this.down]) this.release(code, t);
  }
  wait(t: number): void {
    this.repeat.wait(t);
  }
}

/** Whoever has a gamepad, at the big screen or on their phone. */
export class PadThumbs {
  private readonly repeat: Repeat;
  private soft = false;
  private up = true;
  constructor(private readonly say: (act: Act, at: number) => void) {
    this.repeat = new Repeat(say);
  }

  moment(m: PadMoment): void {
    const { x, y } = m.way;
    const upright = Math.abs(y) > Math.abs(x);
    this.repeat.hold(!upright && Math.abs(x) > 0.5 ? (x < 0 ? -1 : 1) : 0, m.t);
    this.repeat.wait(m.t);
    const soft = upright && y < -0.55;
    if (soft !== this.soft) this.say({ do: 'soft', on: (this.soft = soft) }, m.t);
    const up = upright && y > 0.75;
    if ((up && !this.up && !m.fresh) || m.pressed('y')) this.say({ do: 'drop' }, m.t);
    this.up = up;
    if (m.pressed('a') || m.pressed('rb')) this.say({ do: 'turn', by: 1 }, m.t);
    if (m.pressed('b') || m.pressed('x') || m.pressed('lb')) this.say({ do: 'turn', by: -1 }, m.t);
  }
}

export const rackPad: PadGame = {
  help: [['Stick or cross', 'move'], ['A', 'turn'], ['B', 'turn back'], ['Down', 'hurry'], ['Up or Y', 'drop']],
  hand: (out) => {
    let seq = 0;
    const thumbs = new PadThumbs((act, at) => out.tell({ k: 'act', seq: seq++, at, act }));
    return {
      moment: (m) => thumbs.moment(m),
      message: (data) => {
        const msg = readToPhone(data);
        if (msg?.k === 'feel') out.shake(msg.force);
      },
    };
  },
};

const isPhone = (device: Device) => device.startsWith('phone-');
/** Which seat this phone has, or null for anything else. */
export const seatOf = (device: Device | undefined): number | null => (device && isPhone(device) ? Number(device.slice(6)) : null);

/** Which device is which player. First come, first served, and nobody's place is empty with somebody after it. */
export class Players {
  readonly who: Device[] = [];

  of(device: Device): Player | null {
    const i = this.who.indexOf(device);
    return i < 0 ? null : i;
  }
  /** The place this device has or gets. A phone was paired on purpose, so with every place taken it gets one that a key has. Whoever plays on this screen has a phone too. */
  join(device: Device): Player | null {
    const own = this.of(device);
    if (own !== null) return own;
    if (this.who.length < MOST) return this.who.push(device) - 1;
    const place = isPhone(device) ? this.who.findLastIndex((d) => !isPhone(d) && d !== 'touch') : -1;
    if (place < 0) return null;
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
    this.who.sort((a, b) => (seatOf(a) ?? MOST) - (seatOf(b) ?? MOST));
  }
  get count(): number {
    return this.who.length;
  }
}
