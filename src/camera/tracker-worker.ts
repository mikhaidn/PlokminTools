/** Finds people in pictures, away from the page's own thread, so that a slow look never holds up a frame. */
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { Lookouts, type Lookout, type Strip } from './lookouts.ts';
import type { FromTracker, ToTracker } from './tracker.ts';

// The library writes everything it has to say as an error.
const complain = console.error;
console.error = (...args: unknown[]) => (/^(INFO|W\d{4}|I\d{4})/.test(String(args[0])) ? console.debug(...args) : complain(...args));

const say = (msg: FromTracker) => postMessage(msg);
/** This few pixels are enough to tell how light it is. */
const SAMPLE = 16;
const sample = new OffscreenCanvas(SAMPLE, SAMPLE).getContext('2d', { willReadFrequently: true })!;

/** What is there instead of somebody who has been found already. */
const PAINT = '#888';
const painted = new OffscreenCanvas(1, 1).getContext('2d')!;

/** For each person, a picture has to be looked at this fast for thirty a second, with a little to spare. */
const FAST_ENOUGH_MS = 28;
/** The first few looks are slow anywhere, and after that this many say how fast it is. */
const [WARM_UP, TRIAL] = [4, 8];

type By = 'GPU' | 'CPU';
interface Finder extends Lookout {
  readonly by: By;
  close(): void;
}
let make: (by: By) => Promise<Finder>;
/** One for each person. */
let finders: Finder[] = [];
const lookouts = new Lookouts();
let people = 1;
let picture: ImageBitmap | null = null;
/** How many looks this picture has taken so far. */
let looks = 0;
/** How fast each way turned out to be, once that is known. */
const speed: Partial<Record<By, number>> = {};
let by: By = 'GPU';
let times: number[] = [];

const middle = (list: readonly number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;

function finderOf(tracker: PoseLandmarker, by: By, blank: OffscreenCanvas): Finder {
  // It wants every picture to be later than the one before.
  let at = 1;
  const next = () => (at = Math.max(at + 1, performance.now()));
  return {
    by,
    look(hidden) {
      looks++;
      return tracker.detectForVideo(hidden.length ? paint(hidden) : picture!, next()).landmarks[0] ?? null;
    },
    // Whoever isn't in a picture is given up.
    forget: () => void tracker.detectForVideo(blank, next()),
    close: () => tracker.close(),
  };
}

function paint(hidden: readonly Strip[]): OffscreenCanvas {
  const { canvas } = painted;
  const { width, height } = picture!;
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  painted.drawImage(picture!, 0, 0);
  painted.fillStyle = PAINT;
  for (const [from, to] of hidden) painted.fillRect(from * width, 0, (to - from) * width, height);
  return canvas;
}

function use(next: Finder[]): void {
  finders = next;
  lookouts.use(finders);
}

/** One at a time, because the library can't start two at once. */
let making: Promise<unknown> = Promise.resolve();
function add(count: number, by: By): Promise<Finder[]> {
  const made = making.then(async () => {
    const list: Finder[] = [];
    while (list.length < count) list.push(await make(by));
    return list;
  });
  making = made.catch(() => undefined);
  return made;
}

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
    const made = await PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: bytes.slice(), delegate }, runningMode: 'VIDEO', numPoses: 1, minTrackingConfidence: 0.4 });
    // Some machines only find out that they can't once they try.
    made.detectForVideo(blank, 1);
    return finderOf(made, delegate, blank);
  };
  use(await add(people, 'GPU').catch(() => add(people, (by = 'CPU'))));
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
  add(finders.length, other).then(
    (made) => {
      finders.forEach((f) => f.close());
      by = other;
      use(made);
      void enough();
    },
    () => undefined, // then the slow one will have to do
  );
}

/** Makes sure there is a finder for everybody. */
async function enough(): Promise<void> {
  const missing = people - finders.length;
  if (missing <= 0) return;
  const made = await add(missing, by);
  // Meanwhile somebody else may have made them, or changed to the other way.
  if (made[0]!.by !== by || finders.length >= people) made.forEach((f) => f.close());
  else use([...finders, ...made]);
}

function look(newest: ImageBitmap, at: number): void {
  picture = newest;
  looks = 0;
  const start = performance.now();
  const found = lookouts.see(people, picture.width / picture.height);
  const took = performance.now() - start;
  sample.drawImage(picture, 0, 0, SAMPLE, SAMPLE);
  picture.close();
  picture = null;
  const { data } = sample.getImageData(0, 0, SAMPLE, SAMPLE);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!;
  say({ t: 'seen', at, people: found.map((body) => body.map(({ x, y, visibility }) => ({ x, y, visibility }))), light: sum / SAMPLE ** 2 / 255, took, by });
  if (found.length) compare(took / looks);
}

onmessage = ({ data }: MessageEvent<ToTracker>) => {
  const failed = (e: unknown) => say({ t: 'failed', why: e instanceof Error ? e.message : String(e) });
  try {
    if (data.t === 'load') load(data).catch(failed);
    else if (data.t === 'people') {
      people = data.people;
      enough().catch(failed);
    } else look(data.picture, data.at);
  } catch (e) {
    failed(e);
  }
};
