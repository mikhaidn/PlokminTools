/** Runs a challenge's checks against somebody's code and says what went wrong, step by step. */
import { Store, type Db } from './store.ts';
import { Endless, Process, Stuck, World, type Env, type Line } from './world.ts';

/** A verdict from a checker, in plain words for the player. */
export class Wrong extends Error {}

export function ensure(ok: unknown, why: string): asserts ok {
  if (!ok) throw new Wrong(why);
}

/** The functions a player's code defines, by name. */
export type Code = Record<string, (...args: any[]) => any>;
/** Starts a fresh copy of the player's code that lives in the given surroundings. */
export type Load = (env: Env) => Code;

export interface Started {
  proc: Process;
  code: Code;
  db: Db;
}

export interface Scene {
  world: World;
  store: Store;
  /** Which try this is, from 1. */
  n: number;
  /** The checker's own clock and tools. */
  env: Env;
  /** Starts the player's code in a process of its own, like a server that just booted. */
  start(name?: string): Started;
}

export interface Check {
  name: string;
  /** How many different orders of events to try. */
  tries?: number;
  /** This check moves the clock itself. */
  raw?: boolean;
  run(scene: Scene): Promise<void> | void;
}

export interface Suite {
  /** Functions the code has to define. */
  needs: string[];
  checks: Check[];
}

export interface Result {
  name: string;
  ok: boolean;
  why?: string;
  /** Line in the player's code, when an error came from there. */
  line?: number;
  /** What happened, in order: the failing try, or console output of a passing one. */
  lines?: Line[];
  /** The try that failed, and how many there are. */
  failedTry?: number;
  tries?: number;
}

export interface RunOptions {
  /** Finds the line in the player's code an error came from. */
  lineOf?: (err: unknown) => number | undefined;
  /** Called now and then, so whoever started this knows it's still going. */
  progress?: (check: string, n: number, of: number) => void;
}

export function sceneFor(world: World, load: Load, n = 1): Scene {
  const store = new Store(world);
  return {
    world,
    store,
    n,
    env: new Process(world, 'checker').env(),
    start(name = 'you') {
      const proc = new Process(world, name);
      return { proc, code: load(proc.env()), db: store.as(proc) };
    },
  };
}

export async function runSuite(suite: Suite, load: Load, opts: RunOptions = {}): Promise<Result[]> {
  // Defining the functions must work before anything else makes sense.
  try {
    const code = load(new Process(new World(), 'you').env());
    for (const name of suite.needs) {
      ensure(typeof code[name] === 'function', `There's no function called ${name}. Keep the names from the starting code.`);
    }
  } catch (err) {
    return [{ name: 'Your code starts', ok: false, why: explain(err), line: opts.lineOf?.(err) }];
  }

  const results: Result[] = [];
  for (const check of suite.checks) results.push(await runCheck(check, load, opts));
  return results;
}

async function runCheck(check: Check, load: Load, opts: RunOptions): Promise<Result> {
  const tries = check.tries ?? 1;
  let logs: Line[] = [];
  for (let n = 1; n <= tries; n++) {
    if (n % 10 === 1) opts.progress?.(check.name, n, tries);
    const world = new World(n);
    try {
      const scene = sceneFor(world, load, n);
      if (check.raw) await check.run(scene);
      else await world.play(Promise.resolve().then(() => check.run(scene)));
    } catch (err) {
      return { name: check.name, ok: false, why: explain(err), line: opts.lineOf?.(err), lines: world.lines, failedTry: n, tries };
    }
    if (n === 1) logs = world.lines.filter((l) => l.kind === 'log');
  }
  return { name: check.name, ok: true, lines: logs, tries };
}

function explain(err: unknown): string {
  if (err instanceof Wrong || err instanceof Stuck || err instanceof Endless) return err.message;
  if (err instanceof Error) return err.name === 'Error' ? `Your code threw: ${err.message}` : `${err.name}: ${err.message}`;
  return `Your code threw: ${String(err)}`;
}

// ---------- Helpers for the checks ----------

/** Makes sure a factory gave back something with these methods. */
export function made(thing: any, factory: string, methods: string[]): any {
  const missing = methods.filter((m) => typeof thing?.[m] !== 'function');
  ensure(!missing.length, thing ? `What ${factory} returns has no ${missing.join(' or ')}.` : `${factory} should return an object with ${methods.join(', ')}. It returned ${String(thing)}.`);
  return thing;
}

/** Awaits something that ought to fail, and returns the error (or undefined if it didn't). */
export async function failure(work: () => unknown): Promise<unknown> {
  try {
    await work();
  } catch (err) {
    return err ?? new Error('unknown error');
  }
  return undefined;
}

export type Make = (scene: Scene) => unknown;

/**
 * Checks for a test the player wrote: it has to accept what works and turn down what doesn't.
 * Getting stuck on a broken one counts as turning it down. `tools` is the test's second argument.
 */
export function tells(good: Make, broken: Make[], tools?: Make): Check[] {
  const judge = async (scene: Scene, make: Make): Promise<unknown> => {
    const { code } = scene.start();
    return failure(() => scene.world.play(Promise.resolve().then(() => code.test!(make(scene), tools?.(scene)))));
  };
  return [
    {
      name: 'Accepts the one that works',
      raw: true,
      async run(scene) {
        const err = await judge(scene, good);
        if (!err) return;
        if (err instanceof Error && err.name === 'Error' && !(err instanceof Stuck) && !(err instanceof Endless)) throw new Wrong(`Your test turned down the one that works: ${err.message}`);
        throw err;
      },
    },
    ...broken.map((make, i): Check => ({
      name: `Catches broken one ${i + 1}`,
      raw: true,
      async run(scene) {
        ensure(await judge(scene, make), 'Your test let this one through.');
      },
    })),
  ];
}
