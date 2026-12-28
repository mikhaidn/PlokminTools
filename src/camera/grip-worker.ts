/** Finds the fingers in a small picture of one hand. In a worker of its own, so it never holds up the one that follows bodies. */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { stretchOf } from './fingers.ts';
import type { FromGrip, ToGrip } from './grips.ts';

// The library writes everything it has to say as an error.
const complain = console.error;
console.error = (...args: unknown[]) => (/^(INFO|W\d{4}|I\d{4})/.test(String(args[0])) ? console.debug(...args) : complain(...args));

const say = (msg: FromGrip) => postMessage(msg);
/** A blurred hand should rather not be found than be taken for something it isn't. */
const SURE = 0.4;
let finder: HandLandmarker | null = null;

async function load({ wasm, model }: Extract<ToGrip, { t: 'load' }>): Promise<void> {
  // Small pictures are quick enough on the processor, and the graphics card has the body to look for.
  finder = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(wasm, true), {
    baseOptions: { modelAssetPath: model, delegate: 'CPU' }, runningMode: 'IMAGE', numHands: 1, minHandDetectionConfidence: SURE, minHandPresenceConfidence: SURE,
  });
  say({ t: 'ready' });
}

onmessage = ({ data }: MessageEvent<ToGrip>) => {
  if (data.t === 'load') return void load(data).catch((e: unknown) => say({ t: 'failed', why: String(e) }));
  let stretch: number | null = null;
  try {
    stretch = stretchOf(finder!.detect(data.picture).worldLandmarks[0] ?? []);
  } catch (e) {
    console.info('A hand was lost:', e);
  }
  data.picture.close();
  say({ t: 'felt', stretch });
};
