/**
 * Music as text. A part is a row of steps with a space between them: `C4` a note, `C4+E4` several
 * at once, `x` a knock on something without a pitch, `-` holds what sounds, `.` is silence, `!`
 * after a note makes it louder and `?` softer. `|` ends a bar and is checked. Pure.
 */
import type { VoiceName } from './band.ts';

export interface Part {
  voice: VoiceName;
  /** Next to the other parts, 0 to 1. */
  volume: number;
  /** -1 is left, 1 is right. */
  pan?: number;
  /** How many beats one step lasts. */
  step: number;
  notes: string;
}

export interface Score {
  /** Beats a minute. */
  bpm: number;
  /** Beats in a bar. */
  bar: number;
  /** Where in the beat its second half starts: 0.5 is straight, 0.66 a shuffle. */
  swing?: number;
  /** How loud all of it is. 1 unless the game is a quiet one. */
  level?: number;
  parts: readonly Part[];
}

export interface Note {
  /** Both in seconds. */
  at: number;
  seconds: number;
  /** In hertz. 0 for something without a pitch. */
  pitch: number;
  force: number;
}

const SEMITONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "A4" is 440. */
export function pitchOf(name: string): number {
  const m = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!m) throw new Error(`No such note: ${name}`);
  const midi = 12 * (Number(m[3]) + 1) + SEMITONES[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * 2 ** ((midi - 69) / 12);
}

const barsOf = (part: Part) => part.notes.split('|').map((bar) => bar.trim().split(/\s+/));

/** How long it takes before it starts again, in seconds. Every part has to last that long. */
export function secondsOf(score: Score): number {
  const lengths = new Set(score.parts.map((part) => barsOf(part).length));
  if (lengths.size !== 1) throw new Error(`Parts last ${[...lengths].join(', ')} bars`);
  return ([...lengths][0]! * score.bar * 60) / score.bpm;
}

/** Everything one part plays, in order. */
export function notesOf(score: Score, part: Part): Note[] {
  const { bpm, bar, swing = 0.5 } = score;
  const seconds = (beats: number) => {
    const whole = Math.floor(beats);
    const half = beats - whole;
    return ((whole + (half < 0.5 ? half * 2 * swing : swing + (half - 0.5) * 2 * (1 - swing))) * 60) / bpm;
  };
  const notes: Note[] = [];
  let sounding: Note[] = [];
  let step = 0;
  barsOf(part).forEach((steps, i) => {
    if (steps.length !== bar / part.step) throw new Error(`Bar ${i + 1} of the ${part.voice} has ${steps.length} steps, not ${bar / part.step}: ${steps.join(' ')}`);
    for (const token of steps) {
      const at = seconds(step * part.step);
      const end = seconds(++step * part.step);
      if (token === '-') for (const note of sounding) note.seconds = end - note.at;
      else {
        const force = token.endsWith('!') ? 1.3 : token.endsWith('?') ? 0.6 : 1;
        const names = token === '.' ? [] : token.replace(/[!?]$/, '').split('+');
        sounding = names.map((name) => ({ at, seconds: end - at, pitch: name === 'x' ? 0 : pitchOf(name), force }));
        notes.push(...sounding);
      }
    }
  });
  return notes;
}

/** Bars, one after the other. */
export const bars = (...list: readonly string[]): string => list.join(' | ');
/** The same again. */
export const times = (n: number, ...list: readonly string[]): string => bars(...Array.from({ length: n }, () => list).flat());
/** A bar for every chord: `strum('. x . x', 'C4+E4', 'D4+F4')`. */
export const strum = (pattern: string, ...chords: readonly string[]): string => bars(...chords.map((chord) => pattern.replaceAll('x', chord)));
/** A bar for every pair of root and fifth: `R` and `F` in the pattern. */
export const bass = (pattern: string, ...roots: readonly string[]): string => bars(...roots.map((pair) => {
  const [root = '', fifth = root] = pair.split(' ');
  return pattern.replace(/[RF]/g, (which) => (which === 'R' ? root : fifth));
}));
