/** Plays a score away from the page, so that the game doesn't stop for it. */
import { perform } from './band.ts';
import type { Score } from './score.ts';

self.onmessage = ({ data }: MessageEvent<Score>) => {
  const { left, right } = perform(data);
  self.postMessage({ left, right }, { transfer: [left.buffer, right.buffer] });
};
