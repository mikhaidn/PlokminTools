/**
 * Runs inside the sealed box. frame.ts puts the player's code above this script in the same
 * file, as `self.player`, so line numbers in errors point into the player's own code.
 */
import { suites } from '../checks/index.ts';
import { runSuite, type Load, type Result } from './kit.ts';

export type FromWorker =
  | { type: 'started' }
  | { type: 'progress'; check: string; n: number; of: number }
  | { type: 'done'; results: Result[] };

export interface Job {
  id: string;
  /** How many lines the player's code has. */
  lines: number;
}

const box = self as unknown as { player: Load; postMessage(msg: FromWorker): void; onmessage: ((e: MessageEvent<Job>) => void) | null };
const tell = (msg: FromWorker) => box.postMessage(msg);

// The checks need no network and no storage, so the player's code doesn't get any either.
for (const name of ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebTransport', 'EventSource', 'BroadcastChannel', 'indexedDB', 'caches', 'importScripts', 'Worker']) {
  try {
    Object.defineProperty(self, name, { value: undefined });
  } catch {
    // Not there, or already out of reach.
  }
}

// A rejected promise nobody looks at isn't an error of the checks.
self.addEventListener('unhandledrejection', (e) => e.preventDefault());

box.onmessage = async ({ data: { id, lines } }) => {
  /** The player's code is on lines 2 to lines + 1 of this file. */
  const lineOf = (err: unknown) => {
    const stack = err instanceof Error ? (err.stack ?? '') : '';
    for (const [, line] of stack.matchAll(/:(\d+):\d+/g)) {
      const n = Number(line) - 1;
      if (n >= 1 && n <= lines) return n;
    }
    return undefined;
  };
  const results = await runSuite(suites[id]!, box.player, { lineOf, progress: (check, n, of) => tell({ type: 'progress', check, n, of }) });
  tell({ type: 'done', results });
};

tell({ type: 'started' });
