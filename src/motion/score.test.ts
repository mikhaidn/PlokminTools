import { expect, it } from 'vitest';
import { bars, bass, notesOf, pitchOf, secondsOf, strum, times, type Part, type Score } from './score.ts';

const part = (notes: string, step = 1): Part => ({ voice: 'piano', volume: 1, step, notes });
const score = (...parts: Part[]): Score => ({ bpm: 60, bar: 4, parts });
const played = (notes: string, step = 1, more: Partial<Score> = {}) => {
  const s = { ...score(part(notes, step)), ...more };
  return notesOf(s, s.parts[0]!);
};

it('knows the names of notes', () => {
  expect(pitchOf('A4')).toBe(440);
  expect(pitchOf('C4')).toBeCloseTo(261.63, 1);
  expect(pitchOf('Bb3')).toBeCloseTo(pitchOf('A#3'));
  expect(() => pitchOf('H4')).toThrow('No such note: H4');
});

it('holds a note through every dash, and plays chords together', () => {
  expect(played('A4 - . A3+A5')).toEqual([
    { at: 0, seconds: 2, pitch: 440, force: 1 },
    { at: 3, seconds: 1, pitch: 220, force: 1 },
    { at: 3, seconds: 1, pitch: 880, force: 1 },
  ]);
  // Over a bar line too, and a dash after silence is silence.
  expect(played('. - - A4 | - . . .').map((n) => n.seconds)).toEqual([2]);
  expect(played('x! x? x .').map((n) => [n.pitch, n.force])).toEqual([[0, 1.3], [0, 0.6], [0, 1]]);
});

it('swings the second half of a beat, and nothing else', () => {
  expect(played('A4 A4 A4 A4 . . . .', 0.5, { swing: 0.75 }).map((n) => n.at)).toEqual([0, 0.75, 1, 1.75]);
});

it('says which bar is wrong, and when parts don’t end together', () => {
  expect(() => played('A4 A4 A4 A4 | A4 A4 A4')).toThrow('Bar 2 of the piano has 3 steps, not 4');
  expect(secondsOf(score(part('. . . . | . . . .')))).toBe(8);
  expect(() => secondsOf(score(part('. . . .'), part('. . . . | . . . .')))).toThrow('Parts last 1, 2 bars');
});

it('writes bars that look alike', () => {
  expect(times(2, bars('a', 'b'))).toBe('a | b | a | b');
  expect(strum('x . x', 'C4+E4', 'D4')).toBe('C4+E4 . C4+E4 | D4 . D4');
  // F is a note as well.
  expect(bass('R - F', 'F2 C3', 'G2')).toBe('F2 - C3 | G2 - G2');
});
