/**
 * This device's camera, and who can be seen in it. The pictures never leave the page: they go to a
 * worker on this device, which answers with points. A game only gets those, as `Sight`s, so they
 * can just as well come from a phone: see far-eyes.ts.
 */
import { bodyOf, type Sight } from './body.ts';
import type { Grips } from './grips.ts';
import type { FromTracker, ToTracker } from './tracker.ts';

export interface Eyes {
  /** What it sees, to show it. Not mirrored yet. Empty when the camera is a phone's, because its pictures stay there. */
  readonly picture: HTMLVideoElement;
  /** Width of the picture, in its own heights. */
  readonly width: number;
  /** Its name, to remember things about it. */
  readonly name: string;
  /** Calls back with every picture that has been looked at. The result stops that. */
  watch(see: (sight: Sight) => void): () => void;
  /** How many people to look for. Fewer is faster. */
  expect(people: number): void;
  /** Called when the camera stops by itself, such as when it is unplugged. */
  ended: () => void;
  /** Set when hands have to be looked at where the pictures are. Use `openGrips`. */
  grips?(): Grips;
  /** Whether nothing has come from it for a moment. It may come back. */
  readonly lost?: boolean;
  /** Numbers for whoever is curious. */
  readonly stats: string;
  /** Turns the camera off. */
  close(): void;
}

/** Where a file is that the workers need. */
export const cameraFile = (inDev: string, built: string) => new URL(import.meta.env.DEV ? `/${inDev}` : `${import.meta.env.BASE_URL}${__POSE__}/${built}`, location.origin).href;
export const WASM = cameraFile('node_modules/@mediapipe/tasks-vision/wasm', 'wasm');
const MODEL = cameraFile('src/camera/pose_landmarker_lite.task', 'pose_landmarker_lite.task');
/** The tracker makes pictures smaller than this anyway. */
const HEIGHT = 360;
/** Many pictures a second matter more than sharp ones, and a wide one has room for two. */
const WANTED: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } };

export const hasCamera = (): boolean => !!navigator.mediaDevices?.getUserMedia;

/** Why there is no picture, for the person in front of it. */
function reason(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError') return 'The camera isn’t allowed. Allow it for this page in the browser, then try again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'There is no camera here. Plug one in, or play by swiping.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'Another app is using the camera. Close it, then try again.';
  return 'The camera didn’t start. Try again, or play by swiping.';
}

async function startTracker(people: number): Promise<Worker> {
  const worker = new Worker(new URL('./tracker-worker.ts', import.meta.url), { type: 'module' });
  await new Promise<void>((resolve, reject) => {
    const fail = (why: string) => {
      worker.terminate();
      reject(new Error(why));
    };
    worker.onmessage = ({ data }: MessageEvent<FromTracker>) => (data.t === 'ready' ? resolve() : data.t === 'failed' && fail(data.why));
    worker.onerror = (e) => fail(e.message);
    worker.postMessage({ t: 'load', wasm: WASM, model: MODEL, people } satisfies ToTracker);
  }).catch((e: unknown) => {
    console.info('No body tracking:', e);
    throw new Error('Body tracking didn’t load. Check the connection, then try again. It is only needed the first time.');
  });
  return worker;
}

/** The camera on the side of the screen, or the one on the back of a phone. */
export type Facing = 'user' | 'environment';

/** Asks for the camera. Rejects with something to tell people. */
export async function openEyes(people: number, facingMode: Facing = 'user'): Promise<Eyes> {
  if (!hasCamera()) throw new Error('This browser can’t use a camera here. Play by swiping instead.');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { ...WANTED, facingMode } }).catch((e: unknown) => {
    throw new Error(reason(e));
  });
  const picture = Object.assign(document.createElement('video'), { className: 'camera-eye', muted: true, playsInline: true, srcObject: stream });
  // Browsers only keep a video going that is somewhere in the page, and stop it whenever it moves.
  const keepGoing = () => {
    if (closed) return;
    if (!picture.isConnected) document.body.append(picture);
    void picture.play().catch(() => undefined);
  };
  let closed = false;
  document.body.append(picture);
  const stop = () => {
    closed = true;
    stream.getTracks().forEach((t) => t.stop());
    picture.remove();
  };
  let worker: Worker;
  try {
    [worker] = await Promise.all([startTracker(people), picture.play()]);
  } catch (e) {
    stop();
    throw e;
  }

  picture.addEventListener('pause', keepGoing);

  const track = stream.getVideoTracks()[0]!;
  const watchers = new Set<(sight: Sight) => void>();
  let busy = false;
  /** When the picture was taken that nobody has looked at yet. */
  let waiting: number | null = null;
  let stats = '';
  const width = () => picture.videoWidth / picture.videoHeight || 16 / 9;

  worker.onmessage = ({ data }: MessageEvent<FromTracker>) => {
    if (data.t === 'ready') return;
    busy = false;
    look();
    if (data.t === 'failed') return console.info('A picture was lost:', data.why);
    const sight: Sight = { at: data.at, light: data.light, people: data.people.flatMap((marks) => bodyOf(marks, width()) ?? []) };
    stats = `${data.by} ${Math.round(data.took)} ms a picture, ${Math.round(performance.now() - data.at)} ms old when it is known`;
    for (const see of watchers) see(sight);
  };

  /** Only ever at the newest picture. The ones that came while it was busy are skipped, so it never falls behind. */
  function look(): void {
    if (busy || closed || waiting === null || !watchers.size) return;
    busy = true;
    const at = waiting;
    waiting = null;
    createImageBitmap(picture, { resizeHeight: HEIGHT, resizeWidth: Math.round(HEIGHT * width()) }).then(
      (bitmap) => worker.postMessage({ t: 'look', picture: bitmap, at } satisfies ToTracker, [bitmap]),
      () => (busy = false),
    );
  }
  const next = (now: number, meta: VideoFrameCallbackMetadata) => {
    if (closed) return;
    picture.requestVideoFrameCallback(next);
    waiting = meta.captureTime ?? now;
    look();
  };
  picture.requestVideoFrameCallback(next);

  const eyes: Eyes = {
    picture,
    get width() {
      return width();
    },
    name: track.label,
    watch: (see) => {
      watchers.add(see);
      return () => watchers.delete(see);
    },
    expect: (n) => worker.postMessage({ t: 'people', people: n } satisfies ToTracker),
    ended: () => undefined,
    get stats() {
      return stats;
    },
    close: () => {
      watchers.clear();
      worker.terminate();
      stop();
    },
  };
  track.addEventListener('ended', () => !closed && eyes.ended());
  return eyes;
}
