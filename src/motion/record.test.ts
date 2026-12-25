import { describe, expect, it } from 'vitest';
import type { MotionSample } from './peak.ts';
import { axisAngle } from './quat.ts';
import { readRecording, Recorder, writeRecording, type Recording } from './record.ts';

/** A second and a half at 60 Hz, turning steadily to the left with one burst. */
const take = (from: number): MotionSample[] =>
  Array.from({ length: 90 }, (_, i) => ({ t: from + i * 16.7, rate: 900 * Math.exp(-(((i - 45) / 6) ** 2)), q: axisAngle([0, 0, 1], -i / 60) }));
const recording = (n: number): Recording => ({
  game: 'racket',
  feel: { peak: 300 },
  browser: 'Phone “9”',
  moves: Array.from({ length: n }, (_, i) => ({ take: take(1000 * i + 5000), made: [`swing ${i}`] })),
});

describe('a recording', () => {
  it('comes back as it went, near enough', () => {
    const { moves, ...about } = readRecording(writeRecording(recording(2)));
    expect(about).toEqual({ game: 'racket', feel: { peak: 300 }, browser: 'Phone “9”' });
    expect(moves.map((m) => m.made)).toEqual([['swing 0'], ['swing 1']]);
    const top = moves[0]!.take.reduce((a, b) => (b.rate > a.rate ? b : a));
    expect(top.rate).toBeCloseTo(900, -1);
    expect(top.t).toBeCloseTo(45 * 16.7, -1);
    expect(top.q[3]).toBeCloseTo(take(0)[45]!.q[3], 1);
  });

  it('survives a chat that breaks its lines', () => {
    const code = writeRecording(recording(1));
    expect(readRecording(`  ${code.replace(/(.{60})/g, '$1\n')}\n`)).toEqual(readRecording(code));
  });

  it('keeps the newest movements when there are too many', () => {
    const code = writeRecording(recording(30));
    expect(code.length).toBeLessThan(6000);
    const { moves } = readRecording(code);
    expect(moves.length).toBeGreaterThan(3);
    expect(moves.at(-1)!.made).toEqual(['swing 29']);
  });

  it('says so when it is something else, or cut short', () => {
    expect(() => readRecording('hello')).toThrow('isn’t a swing recording');
    expect(() => readRecording(writeRecording(recording(2)).slice(0, -400))).toThrow();
  });
});

describe('Recorder', () => {
  it('puts what came of a swing with that swing, whether or not it was over yet', () => {
    const r = new Recorder();
    r.note('swing power 0.5');
    r.add(take(0));
    r.result('20 ms late', 2000);
    r.result('20 ms late', 2100); // the screen repeats itself
    r.note('swing power 0.9');
    r.result('60 ms early', 2900);
    r.add(take(2000));
    r.add(take(4000));
    expect(r.all.map((m) => m.made)).toEqual([['swing power 0.5', '20 ms late'], ['swing power 0.9', '60 ms early'], []]);
  });
});
