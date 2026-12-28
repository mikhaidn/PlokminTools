/**
 * Gamepads: an Xbox controller, or any other that a browser lays out the same way, paired over
 * Bluetooth or plugged in. Browsers don't say when one changes, so it is looked at every frame.
 * What a button means is up to the game (`PadHand`). Knows of no page and no connection.
 */
import type { ToScreen } from './protocol.ts';

/** Buttons by where they are on an Xbox controller, in the order browsers number them. */
export const PAD_KEYS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'ls', 'rs', 'up', 'down', 'left', 'right'] as const;
export type PadKey = (typeof PAD_KEYS)[number];
/** The part of the browser's `Gamepad` that is looked at. */
export type RawPad = Pick<Gamepad, 'index'> & { axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] };

export interface Stick {
  /** -1 to 1, right and up. */
  x: number;
  y: number;
}
export interface PadNow {
  t: number;
  left: Stick;
  right: Stick;
  /** The cross, or else the left stick. */
  way: Stick;
  /** How far the right trigger is pulled, 0 to 1. */
  trigger: number;
  down: ReadonlySet<PadKey>;
}

/** Sticks rarely rest exactly in the middle, or reach all the way. */
const DEAD = 0.18;
const FULL = 0.95;
/** A trigger pulled this far counts as pressed. */
const PULLED = 0.4;

const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));

function stick(x = 0, y = 0): Stick {
  const far = Math.hypot(x, y);
  if (far < DEAD) return { x: 0, y: 0 };
  const k = Math.min(1, (far - DEAD) / (FULL - DEAD)) / far;
  return { x: x * k, y: -y * k || 0 };
}

export function readPad(g: RawPad, t: number): PadNow {
  const down = new Set(PAD_KEYS.filter((key, i) => {
    const b = g.buttons[i];
    return key === 'lt' || key === 'rt' ? (b?.value ?? 0) > PULLED : b?.pressed;
  }));
  const left = stick(g.axes[0], g.axes[1]);
  const cross = { x: Number(down.has('right')) - Number(down.has('left')), y: Number(down.has('up')) - Number(down.has('down')) };
  return { t, left, right: stick(g.axes[2], g.axes[3]), way: cross.x || cross.y ? cross : left, trigger: clamp(g.buttons[7]?.value ?? 0, 0), down };
}

/** One look at a gamepad, and what changed since the one before. */
export interface PadMoment extends PadNow {
  /** Since the last look. Never long, so nothing jumps after a pause. */
  ms: number;
  /** The first look, or the first after a pause. Whatever was being held is forgotten. */
  fresh: boolean;
  /** Went down just now. What was already down when it was first looked at doesn't count. */
  pressed(key: PadKey): boolean;
  released(key: PadKey): boolean;
  raw: RawPad;
}
const LONGEST_MS = 50;

export function momentOf(before: PadNow | null, now: PadNow, raw: RawPad): PadMoment {
  return {
    ...now,
    raw,
    fresh: before === null,
    ms: before ? clamp(now.t - before.t, 0, LONGEST_MS) : 0,
    pressed: (key) => before !== null && now.down.has(key) && !before.down.has(key),
    released: (key) => before !== null && !now.down.has(key) && before.down.has(key),
  };
}

export type PadSource = () => readonly (RawPad | null)[];
/** Missing in some browsers, and refused by a frame that isn't allowed them. */
export const ownPads: PadSource = () => {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    return [];
  }
};

export interface PadWatcher {
  moment(index: number, m: PadMoment): void;
  /** Switched off, out of reach, or not to be heard for now. */
  gone?(index: number): void;
}

/** Looks at every gamepad with every frame. */
export function watchPads(source: PadSource, on: PadWatcher): void {
  const last = new Map<number, PadNow>();
  const look = () => {
    requestAnimationFrame(look);
    const t = performance.now();
    const here = new Set<number>();
    for (const g of source()) {
      if (!g) continue;
      here.add(g.index);
      const now = readPad(g, t);
      const before = last.get(g.index) ?? null;
      last.set(g.index, now);
      on.moment(g.index, momentOf(before, now, g));
    }
    for (const index of last.keys()) {
      if (here.has(index)) continue;
      last.delete(index);
      on.gone?.(index);
    }
  };
  requestAnimationFrame(look);
}

/** Shakes it, where the browser and the gamepad can. */
export function rumble(source: PadSource, index: number, force: number, ms = 120): void {
  const pad = source().find((g) => g?.index === index) as Gamepad | null | undefined;
  void pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(force, 0), weakMagnitude: clamp(force * 0.8, 0) }).catch(() => undefined);
}

// ---------- A gamepad at the big screen, which is a player like any phone ----------

/** Who it says it is, by its number. */
export const padId = (index: number): string => `gamepad-${index}`;
export function padNumber(id: string): number | null {
  const found = /^gamepad-(\d+)$/.exec(id);
  return found && Number(found[1]);
}
export const isPadId = (id: string): boolean => padNumber(id) !== null;

// ---------- What a game does with it ----------

export interface PadOut {
  /** One of the game's moves, as a phone would send it. */
  act(name: string, how?: { power?: number; aim?: number; curve?: number }): void;
  swing(how: { power: number; lift: number; curve: number }): void;
  /** Where it aims, for games that show it. */
  aim(x: number, y: number): void;
  /** The game's own message to the screen. */
  tell(data: unknown): void;
  /** Shakes the gamepad, from 0 to 1. */
  shake(force: number): void;
}

/** Whoever holds the gamepad. */
export interface PadHand {
  moment(m: PadMoment): void;
  /** The game's own message to this player. Check it. */
  message?(data: unknown): void;
}

export interface PadGame {
  /** `seat` is whose it is, where that is known: a gamepad at the big screen. */
  hand(out: PadOut, seat: () => number | null): PadHand;
  /** The stick aims, so a key in its place pushes it gently at first. */
  gentle?: true;
  /** What the buttons do, in a few words each. */
  help: readonly (readonly [button: string, does: string])[];
}

/** Moves from a gamepad are counted from here, so they are never taken for the same phone's own. */
const FIRST_SEQ = 1_000_000;

/** Says things the way a phone does. `at` is the time on the screen's clock, or null while that isn't known. */
export function padOut(send: (msg: ToScreen, delivery?: 'fast' | 'sure') => void, at: () => number | null, shake: (force: number) => void): PadOut {
  let seq = FIRST_SEQ;
  return {
    act: (name, { power = 0, aim = 0, curve = 0 } = {}) => {
      const time = at();
      if (time !== null) send({ t: 'act', seq: seq++, at: time, name, power, aim, curve });
    },
    swing: (how) => {
      const time = at();
      if (time !== null) send({ t: 'swing', seq: seq++, at: time, ...how });
    },
    aim: (x, y) => send({ t: 'aim', x, y }, 'fast'),
    tell: (data) => send({ t: 'game', data }),
    shake,
  };
}

export const helpLine = (help: PadGame['help']): string => help.map(([button, does]) => `${button}: ${does}`).join(' · ');

// ---------- Parts that several games use ----------

/** A power that climbs and falls for as long as a button is held, as on the keyboard. */
export class Windup {
  private since: number | null = null;
  constructor(private readonly period: number) {}

  start(t: number): void {
    this.since = t;
  }
  stop(): void {
    this.since = null;
  }
  get on(): boolean {
    return this.since !== null;
  }
  /** 0 to 1. */
  power(t: number): number {
    return this.since === null ? 0 : (1 - Math.cos(((t - this.since) / this.period) * 2 * Math.PI)) / 2;
  }
}

/** Below the first a stick rests, and past the second it has been flicked. */
const REST = 0.25;
const FLICKED = 0.8;
/** The quickest flick there is, and one so slow that it isn't one. */
const [QUICK_MS, SLOW_MS] = [20, 220];

/** Notices a stick being flicked to one side. It has to come back before the next one. */
export class Flick {
  private left: number | null = null;
  private ready = false;

  /** The direction, and a power from 0 to 1 by how quick it was. */
  feed({ x, y }: Stick, t: number): (Stick & { power: number }) | null {
    const far = Math.hypot(x, y);
    if (far < REST) {
      this.left = t;
      this.ready = true;
      return null;
    }
    if (far < FLICKED || !this.ready || this.left === null) return null;
    this.ready = false;
    const took = t - this.left;
    if (took > SLOW_MS) return null;
    return { x: x / far, y: y / far, power: clamp(1 - (took - QUICK_MS) / (SLOW_MS - QUICK_MS), 0) };
  }
}

/** Fine near the middle of the stick, quick at its edge. */
export const eased = (v: number): number => v * Math.abs(v);

const [REPEAT_AFTER_MS, REPEAT_MS] = [420, 140];
export type Way = 'up' | 'down' | 'left' | 'right';

/** Turns the cross or the stick into single steps, for menus. Held, it repeats. */
export class Steps {
  private way: Way | null = null;
  private next = 0;

  feed({ way: { x, y }, t }: PadNow): Way | null {
    const least = this.way ? 0.4 : 0.6;
    const now: Way | null = Math.max(Math.abs(x), Math.abs(y)) < least ? null : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y > 0 ? 'up' : 'down';
    if (now !== this.way) {
      this.way = now;
      this.next = t + REPEAT_AFTER_MS;
      return now;
    }
    if (!now || t < this.next) return null;
    this.next = t + REPEAT_MS;
    return now;
  }
}
