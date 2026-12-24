/**
 * A small world that runs on its own clock. Nothing in it really waits: the clock jumps from
 * one event to the next, and a seed decides how long each call takes. The same seed gives the
 * same order of events every time, so a run that went wrong can be shown step by step.
 */
export interface Line {
  /** Milliseconds on the world's clock. */
  at: number;
  who: string;
  what: string;
  kind: 'do' | 'log' | 'die';
}

interface Task {
  at: number;
  order: number;
  fn: () => void;
}

/** Nothing is left to happen, but the code is still waiting for something. */
export class Stuck extends Error {}
/** Things keep happening, and it never finishes. */
export class Endless extends Error {}

const MAX_EVENTS = 200_000;
const MAX_LINES = 400;

/** Small seeded random number generator (mulberry32). */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Lets every promise that's ready run its callbacks. Needs a real turn of the event loop. */
const settle: () => Promise<void> = (() => {
  if (typeof setImmediate === 'function') return () => new Promise<void>((r) => setImmediate(r));
  const { port1, port2 } = new MessageChannel();
  const waiting: (() => void)[] = [];
  port1.onmessage = () => waiting.shift()?.();
  return () =>
    new Promise<void>((r) => {
      waiting.push(r);
      port2.postMessage(0);
    });
})();

export class World {
  time = 0;
  readonly lines: Line[] = [];
  readonly random: () => number;
  /** Says what everyone is waiting for, for the message when the world gets stuck. */
  readonly explain: (() => string)[] = [];
  private tasks: Task[] = [];
  private idlers: { until: number; done: () => void }[] = [];
  private order = 0;

  constructor(readonly seed = 1) {
    this.random = randomFrom(seed * 7919);
  }

  /** Runs `fn` after `ms` on this world's clock. */
  after(ms: number, fn: () => void): Task {
    const task: Task = { at: this.time + Math.max(0, Number(ms) || 0), order: this.order++, fn };
    let i = this.tasks.length;
    while (i > 0 && this.tasks[i - 1]!.at > task.at) i--;
    this.tasks.splice(i, 0, task);
    return task;
  }

  cancel(task: Task): void {
    const i = this.tasks.indexOf(task);
    if (i >= 0) this.tasks.splice(i, 1);
  }

  /** How long a call to the outside takes. */
  latency(): number {
    return 1 + Math.floor(this.random() * 9);
  }

  note(who: string, what: string, kind: Line['kind'] = 'do'): void {
    // The end is where things go wrong, so the beginning goes first.
    if (this.lines.length >= MAX_LINES) this.lines.splice(0, MAX_LINES / 4);
    this.lines.push({ at: this.time, who, what, kind });
  }

  /** Moves the clock along until `work` settles. */
  async play<T>(work: Promise<T>): Promise<T> {
    let outcome: { value: T } | { error: unknown } | undefined;
    work.then(
      (value) => (outcome = { value }),
      (error: unknown) => (outcome = { error }),
    );
    for (let events = 0; ; events++) {
      await settle();
      if (outcome) {
        if ('error' in outcome) throw outcome.error;
        return outcome.value;
      }
      const idler = this.idlers[0];
      if (idler && !(this.tasks[0] && this.tasks[0].at <= idler.until)) {
        this.idlers.shift();
        idler.done();
        continue;
      }
      const task = this.tasks.shift();
      if (!task) throw new Stuck(['Nothing is left to happen, but your code is still waiting.', ...this.explain.map((f) => f()).filter(Boolean)].join(' '));
      if (events > MAX_EVENTS) throw new Endless(`Still going after ${MAX_EVENTS.toLocaleString('en')} events, so it will probably never finish.`);
      this.time = Math.max(this.time, task.at);
      task.fn();
    }
  }

  /** Resolves once nothing more is planned within the next `ms`. */
  idle(ms = 60_000): Promise<void> {
    return new Promise((done) => void this.idlers.push({ until: this.time + ms, done }));
  }
}

/** Something that can be killed. After that its calls do nothing and never answer. */
export class Process {
  alive = true;
  /** Calls to the outside that took effect so far. */
  calls = 0;
  /** Pull the plug right after this many calls: the last one happened, but the code never hears. */
  dieAfter = Infinity;
  readonly onDeath: (() => void)[] = [];

  constructor(
    readonly world: World,
    readonly name: string,
  ) {}

  /** One call to the outside. It takes a moment, happens, and then the code hears about it. */
  call<T>(label: string, effect: (done: (value: T) => void, fail: (error: unknown) => void) => void, ms = this.world.latency()): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (!this.alive) return;
      this.world.after(ms, () => {
        if (!this.alive) return;
        if (this.calls >= this.dieAfter) return this.die();
        const heard = (what: string, tell: () => void) => {
          if (!this.alive) return;
          this.world.note(this.name, what);
          if (++this.calls >= this.dieAfter) this.die();
          else tell();
        };
        effect(
          (value) => heard(value === undefined ? label : `${label} → ${show(value)}`, () => resolve(value)),
          (error) => heard(`${label} ✗ ${error instanceof Error ? error.message : String(error)}`, () => reject(error)),
        );
      });
    });
  }

  die(): void {
    if (!this.alive) return;
    this.alive = false;
    this.world.note(this.name, 'dies here', 'die');
    for (const fn of this.onDeath) fn();
  }

  /** What the code inside this process can use in place of the browser's own timers and clock. */
  env() {
    const { world } = this;
    const timers = new Map<number, Task>();
    let nextTimer = 1;
    const later = (fn: () => void, ms: number, again: boolean) => {
      const id = nextTimer++;
      const plan = () =>
        timers.set(
          id,
          world.after(ms, () => {
            if (!this.alive) return;
            if (again) plan();
            else timers.delete(id);
            fn();
          }),
        );
      plan();
      return id;
    };
    const stop = (id?: number) => {
      const task = id === undefined ? undefined : timers.get(id);
      if (task) world.cancel(task);
      if (id !== undefined) timers.delete(id);
    };
    const log = (...args: unknown[]) => world.note('console', args.map((a) => (typeof a === 'string' ? a : show(a))).join(' '), 'log');
    return {
      sleep: (ms: number) => new Promise<void>((r) => void world.after(ms, () => this.alive && r())),
      now: () => world.time,
      random: world.random,
      setTimeout: (fn: () => void, ms = 0) => later(fn, ms, false),
      setInterval: (fn: () => void, ms = 0) => later(fn, Math.max(1, ms), true),
      clearTimeout: stop,
      clearInterval: stop,
      console: { log, info: log, warn: log, error: log, debug: log },
      assert: (ok: unknown, message = 'assertion failed') => {
        if (!ok) throw new Error(message);
      },
      same,
    };
  }
}

export type Env = ReturnType<Process['env']>;

/** Names the player's code can use without defining them. */
export const ENV_NAMES = ['sleep', 'now', 'random', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'console', 'assert', 'same'] as const satisfies (keyof Env)[];

/** Deep equality for plain data. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** A value as short, readable text: { left: 2 } and not {"left":2}. */
export function show(value: unknown, depth = 0): string {
  if (typeof value === 'string') return depth ? `'${value}'` : value;
  if (typeof value === 'function') return value.name ? `${value.name}()` : 'a function';
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value !== 'object' || value === null) return String(value);
  if (value instanceof Map) return `Map ${show(Object.fromEntries(value), depth)}`;
  if (value instanceof Set) return `Set ${show([...value], depth)}`;
  if (value instanceof Promise) return 'a promise';
  if (depth > 3) return '…';
  const cut = (parts: string[]) => (parts.length > 12 ? [...parts.slice(0, 12), `… ${parts.length - 12} more`] : parts).join(', ');
  if (Array.isArray(value)) return `[${cut(value.map((v) => show(v, depth + 1)))}]`;
  const parts = Object.entries(value).map(([k, v]) => `${k}: ${show(v, depth + 1)}`);
  return parts.length ? `{ ${cut(parts)} }` : '{}';
}
