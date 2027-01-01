import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { music, setMusic } from './music.ts';
import type { Score } from './score.ts';

vi.mock('./synth.ts', () => ({ musicOut: () => ({ context: { currentTime: 0 } }) }));

/** How often a tune was worked out, and how many are playing. */
let made = 0;
let playing = 0;
const node = { connect: (to: unknown) => to, disconnect: () => undefined, gain: { setTargetAtTime: () => undefined } };

beforeEach(() => {
  made = playing = 0;
  vi.useFakeTimers();
  vi.stubGlobal('document', { hidden: false, addEventListener: () => undefined });
  vi.stubGlobal('Worker', class {
    onmessage: (e: unknown) => void = () => undefined;
    postMessage() {
      made++;
      setTimeout(() => this.onmessage({ data: { left: new Float32Array(1), right: new Float32Array(1) } }), 500);
    }
    terminate() {}
  });
  vi.stubGlobal('AudioBuffer', class { copyToChannel() {} });
  vi.stubGlobal('GainNode', function () { return node; });
  vi.stubGlobal('AudioBufferSourceNode', function () {
    return { ...node, start: () => void playing++, stop: () => void playing-- };
  });
});
afterEach(() => {
  setMusic(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const tune = () => music({} as Score);

it('works a tune out before the game, and keeps it however long that takes to start', async () => {
  const play = tune();
  play('off');
  await vi.advanceTimersByTimeAsync(60_000);
  play('on');
  expect([made, playing]).toEqual([1, 1]);
});

it('keeps it for a short break, and lets go of it in a long one', async () => {
  const play = tune();
  play('on');
  await vi.advanceTimersByTimeAsync(1000);
  play('off');
  await vi.advanceTimersByTimeAsync(5000);
  play('on');
  expect([made, playing]).toEqual([1, 1]);
  // Held isn't off.
  play('held');
  await vi.advanceTimersByTimeAsync(60_000);
  play('on');
  expect([made, playing]).toEqual([1, 1]);

  play('off');
  await vi.advanceTimersByTimeAsync(60_000);
  expect([made, playing]).toEqual([1, 0]);
  play('on');
  expect([made, playing]).toEqual([2, 0]);
  await vi.advanceTimersByTimeAsync(500);
  expect([made, playing]).toEqual([2, 1]);
});

it('doesn’t start one that is no longer wanted once it is there, or keep it', async () => {
  const play = tune();
  play('on');
  play('off');
  await vi.advanceTimersByTimeAsync(60_000);
  expect([made, playing]).toEqual([1, 0]);
  play('on');
  expect(made).toBe(2);
});

it('lets go of it where nobody wants music, and has it again when somebody does', async () => {
  const play = tune();
  play('on');
  await vi.advanceTimersByTimeAsync(1000);
  setMusic(false);
  await vi.advanceTimersByTimeAsync(60_000);
  expect([made, playing]).toEqual([1, 0]);
  setMusic(true);
  await vi.advanceTimersByTimeAsync(1000);
  expect([made, playing]).toEqual([2, 1]);
});
