import { expect, it } from 'vitest';
import { perform, RATE, VOICES } from './band.ts';
import { pitchOf } from './score.ts';

const loudest = (samples: Float32Array) => samples.reduce((most, x) => Math.max(most, Math.abs(x)), 0);

/** How much of a pitch is in there. */
function amount(samples: Float32Array, pitch: number): number {
  let [re, im] = [0, 0];
  samples.forEach((x, i) => {
    re += x * Math.cos((2 * Math.PI * pitch * i) / RATE);
    im += x * Math.sin((2 * Math.PI * pitch * i) / RATE);
  });
  return Math.hypot(re, im);
}

it('every instrument with a pitch is in tune', () => {
  for (const name of ['guitar', 'koto', 'shamisen', 'bass', 'marimba', 'piano', 'electric', 'organ', 'flute', 'whistle'] as const) {
    const pitch = pitchOf('D4');
    const note = VOICES[name](pitch, 0.6);
    const [flat, right, sharp] = [-0.4, 0, 0.4].map((semitones) => amount(note, pitch * 2 ** (semitones / 12)));
    expect(right, name).toBeGreaterThan(flat!);
    expect(right, name).toBeGreaterThan(sharp!);
  }
});

it('every instrument ends without a click', () => {
  for (const [name, voice] of Object.entries(VOICES)) {
    const note = voice(330, 0.3);
    expect(loudest(note), name).toBeGreaterThan(0.05);
    expect(Math.abs(note.at(-1)!), name).toBeLessThan(0.02);
  }
});

it('stays under the sounds of a game, and comes round without a gap', () => {
  // It ends in the middle of a note.
  const { left, right } = perform({ bpm: 120, bar: 4, parts: [{ voice: 'guitar', volume: 1, step: 1, notes: 'D3 A3 D4 F4 | A4 F4 D4 A3' }] });
  expect(left.length).toBe(4 * RATE);
  expect(right.length).toBe(left.length);
  expect(loudest(left)).toBeLessThan(0.4);
  const steps = left.map((x, i) => Math.abs(x - left[(i + left.length - 1) % left.length]!));
  expect(steps[0]).toBeLessThan(steps.toSorted()[Math.floor(steps.length * 0.99)]!);
  // The last note still rings under the first.
  expect(loudest(left.slice(0, 50))).toBeGreaterThan(0.001);
});
