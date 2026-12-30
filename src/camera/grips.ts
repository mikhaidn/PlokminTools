/**
 * Looks closely at one hand at a time, to see how far its fingers are stretched. The pictures for bodies
 * are too small for fingers, so this cuts the hand out of the camera's full picture. It only works
 * while the hand is slow: a fast one is a blur in which nobody could count fingers. Games need to be
 * playable without it, because it can fail to load, or not find a hand in a glove.
 */
import type { Point } from './body.ts';
import { cameraFile, WASM, type Eyes } from './eyes.ts';

export type ToGrip = { t: 'load'; wasm: string; model: string } | { t: 'look'; picture: ImageBitmap };
export type FromGrip = { t: 'ready' } | { t: 'failed'; why: string } | { t: 'felt'; stretch: number | null };

export interface Grips {
  /** `hand` as in a `Body`, and how long the upper body is, in heights of the picture. Calls back unless it is busy with another one. */
  look(hand: Point, size: number, felt: (stretch: number | null) => void): void;
  readonly busy: boolean;
  close(): void;
}

const MODEL = cameraFile('src/camera/hand_landmarker.task', 'hand_landmarker.task');
/** The part of the picture that is cut out, in upper bodies: a hand with stretched fingers, and some room for one that has moved on. */
const AROUND = 0.95;
const PIXELS = 224;

export async function openGrips(eyes: Eyes): Promise<Grips> {
  if (eyes.grips) return eyes.grips();
  const worker = new Worker(new URL('./grip-worker.ts', import.meta.url), { type: 'module' });
  let felt: ((stretch: number | null) => void) | null = null;
  await new Promise<void>((resolve, reject) => {
    worker.onerror = (e) => reject(new Error(e.message));
    worker.onmessage = ({ data }: MessageEvent<FromGrip>) => (data.t === 'ready' ? resolve() : data.t === 'failed' && reject(new Error(data.why)));
    worker.postMessage({ t: 'load', wasm: WASM, model: MODEL } satisfies ToGrip);
  }).catch((e: unknown) => {
    worker.terminate();
    throw e;
  });
  const done = (stretch: number | null) => {
    const tell = felt;
    felt = null;
    tell?.(stretch);
  };
  worker.onmessage = ({ data }: MessageEvent<FromGrip>) => data.t === 'felt' && done(data.stretch);
  return {
    get busy() {
      return felt !== null;
    },
    look: (hand, size, tell) => {
      if (felt) return;
      felt = tell;
      const { picture, width } = eyes;
      const high = picture.videoHeight;
      const side = Math.max(24, Math.round(AROUND * size * high));
      // Bodies are mirrored, and the camera's own picture isn't.
      const [x, y] = [(width - hand.x) * high - side / 2, hand.y * high - side / 2];
      createImageBitmap(picture, Math.round(x), Math.round(y), side, side, { resizeWidth: PIXELS, resizeHeight: PIXELS, resizeQuality: 'medium' }).then(
        (cut) => worker.postMessage({ t: 'look', picture: cut } satisfies ToGrip, [cut]),
        () => done(null),
      );
    },
    close: () => {
      worker.terminate();
      felt = null;
    },
  };
}
