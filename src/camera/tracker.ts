/** What a page and its tracker (tracker-worker.ts) say to each other. */

/** One point of a body, as the tracker gives it: 0 to 1 across the picture and down it. */
export interface Mark {
  x: number;
  y: number;
  /** 0 to 1: how sure it is that this can be seen. */
  visibility: number;
}

export type ToTracker =
  | { t: 'load'; wasm: string; model: string; people: number }
  | { t: 'people'; people: number }
  /** `at` is when the picture was taken, on the page's clock. */
  | { t: 'look'; picture: ImageBitmap; at: number };

export type FromTracker =
  | { t: 'ready' }
  | { t: 'failed'; why: string }
  /** `light` is how bright the picture is, 0 to 1. `took` is in milliseconds, and `by` is what did the work. */
  | { t: 'seen'; at: number; people: Mark[][]; light: number; took: number; by: 'GPU' | 'CPU' };
