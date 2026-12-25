/** Plays a gamepad's half of a game from a script, for tests: what somebody held, and what the screen was told. */
import { momentOf, PAD_KEYS, padOut, readPad, type PadGame, type PadHand, type PadKey, type PadNow, type RawPad } from './gamepad.ts';
import type { ToScreen } from './protocol.ts';

export interface Held {
  keys?: readonly PadKey[];
  /** Right and up, -1 to 1. */
  left?: readonly [number, number];
  right?: readonly [number, number];
}

export function rawPad({ keys = [], left = [0, 0], right = [0, 0] }: Held = {}): RawPad {
  return { index: 0, axes: [left[0], -left[1], right[0], -right[1]], buttons: PAD_KEYS.map((key) => ({ pressed: keys.includes(key), value: Number(keys.includes(key)) })) };
}

const FRAME_MS = 16;

export class Script {
  t = 0;
  said: ToScreen[] = [];
  private before: PadNow | null = null;

  constructor(private readonly hand: PadHand) {}

  static of(game: PadGame, seat = 0): Script {
    const script: Script = new Script(game.hand(padOut((msg) => script.said.push(msg), () => script.t, () => undefined), () => seat));
    return script.hold({});
  }

  /** Holds it like this for a while. */
  hold(how: Held, ms = FRAME_MS): this {
    for (let left = ms; left > 0; left -= FRAME_MS) {
      this.t += FRAME_MS;
      const raw = rawPad(how);
      const now = readPad(raw, this.t);
      this.hand.moment(momentOf(this.before, now, raw));
      this.before = now;
    }
    return this;
  }
  press(key: PadKey): this {
    return this.hold({ keys: [key] }).hold({});
  }
  /** The game was held still in between. */
  pause(): this {
    this.before = null;
    return this;
  }
  hear(data: unknown): this {
    this.hand.message?.(data);
    return this;
  }
  /** The moves, without the times. */
  get moves(): string[] {
    return this.said.flatMap((m) => (m.t === 'act' ? [m.name] : m.t === 'swing' ? ['swing'] : []));
  }
  get last(): ToScreen | undefined {
    return this.said.findLast((m) => m.t === 'act' || m.t === 'swing');
  }
}
