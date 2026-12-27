/** Finds people in pictures, away from the page's own thread, so that a slow look never holds up a frame. */
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { FromTracker, ToTracker } from './tracker.ts';

// The library writes everything it has to say as an error.
const complain = console.error;
console.error = (...args: unknown[]) => (/^(INFO|W\d{4}|I\d{4})/.test(String(args[0])) ? console.debug(...args) : complain(...args));

const say = (msg: FromTracker) => postMessage(msg);
let finder: PoseLandmarker | null = null;
/** The finder wants every picture to be later than the one before. */
let last = 0;
/** This few pixels are enough to tell how light it is. */
const SAMPLE = 16;
const sample = new OffscreenCanvas(SAMPLE, SAMPLE).getContext('2d', { willReadFrequently: true })!;

/** A picture has to be looked at this fast for thirty a second, with a little to spare. */
const FAST_ENOUGH_MS = 28;
/** The first few looks are slow anywhere, and after that this many say how fast it is. */
const [WARM_UP, TRIAL] = [4, 8];

type By = 'GPU' | 'CPU';
let make: (by: By) => Promise<PoseLandmarker>;
let people = 1;
/** How fast each way turned out to be, once that is known. */
const speed: Partial<Record<By, number>> = {};
let by: By = 'GPU';
let times: number[] = [];

const middle = (list: readonly number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;

async function load(ask: Extract<ToTracker, { t: 'load' }>): Promise<void> {
  people = ask.people;
  const [files, res] = await Promise.all([FilesetResolver.forVisionTasks(ask.wasm, true), fetch(ask.model)]);
  if (!res.ok) throw new Error(`The body model didn’t load (${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const blank = new OffscreenCanvas(SAMPLE, SAMPLE);
  blank.getContext('2d');
  const { default: factory } = (await import(/* @vite-ignore */ files.wasmLoaderPath)) as { default: unknown };
  make = async (delegate) => {
    // The library takes this away when it is used, and only the first import of the file puts it there.
    Object.assign(globalThis, { ModuleFactory: factory });
    const made = await PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: bytes.slice(), delegate }, runningMode: 'VIDEO', numPoses: people, minTrackingConfidence: 0.4 });
    // Some machines only find out that they can't once they try.
    made.detectForVideo(blank, 1);
    return made;
  };
  finder = await make('GPU').catch(() => make((by = 'CPU')));
  say({ t: 'ready' });
}

/** A graphics card is usually much faster, but a weak one, or one that is only pretended, is slower than the processor. */
function compare(took: number): void {
  if (speed[by] !== undefined) return;
  times.push(took);
  if (times.length < WARM_UP + TRIAL) return;
  speed[by] = middle(times.slice(WARM_UP));
  times = [];
  const other: By = by === 'GPU' ? 'CPU' : 'GPU';
  const switchTo = speed[other] === undefined ? speed[by]! > FAST_ENOUGH_MS && by === 'GPU' : speed[other]! < speed[by]!;
  if (!switchTo) return;
  make(other).then(
    (made) => {
      finder?.close();
      finder = made;
      by = other;
      void made.setOptions({ numPoses: people });
    },
    () => undefined, // then the slow one will have to do
  );
}

function look(picture: ImageBitmap, at: number): void {
  const start = performance.now();
  last = Math.max(last + 1, at);
  const { landmarks } = finder!.detectForVideo(picture, last);
  const took = performance.now() - start;
  sample.drawImage(picture, 0, 0, SAMPLE, SAMPLE);
  picture.close();
  const { data } = sample.getImageData(0, 0, SAMPLE, SAMPLE);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!;
  say({ t: 'seen', at, people: landmarks.map((body) => body.map(({ x, y, visibility }) => ({ x, y, visibility }))), light: sum / SAMPLE ** 2 / 255, took, by });
  if (landmarks.length) compare(took);
}

onmessage = ({ data }: MessageEvent<ToTracker>) => {
  const failed = (e: unknown) => say({ t: 'failed', why: e instanceof Error ? e.message : String(e) });
  try {
    if (data.t === 'load') load(data).catch(failed);
    else if (data.t === 'people') void finder?.setOptions({ numPoses: (people = data.people) }).catch(failed);
    else look(data.picture, data.at);
  } catch (e) {
    failed(e);
  }
};
