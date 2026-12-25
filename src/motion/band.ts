/**
 * The instruments, and playing a score on them into plain samples. Nothing is downloaded, and
 * nothing is recorded from anybody: every sound is worked out here. Pure, and run in a worker,
 * because a minute of music takes a moment.
 */
import { notesOf, secondsOf, type Score } from './score.ts';

/** Enough for what these instruments have to say, at two thirds of the memory. */
export const RATE = 32_000;
/** What a tune comes to when nothing else is asked for: well under the sounds of a game. */
const LOUDNESS = 0.05;
/** No single moment gets louder than this. */
const PEAK = 0.4;
const TAU = 2 * Math.PI;

type Samples = Float32Array;
/** Makes one note. Whatever is plucked or struck rings on by itself, the rest stops after `seconds`. */
type Voice = (pitch: number, seconds: number) => Samples;

/** The same noise every time, so a tune always sounds the same. */
function hiss(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1_103_515_245) + 12_345) & 0x7fffffff;
    return s / 0x3fffffff - 1;
  };
}

function samples(seconds: number, at: (t: number, i: number) => number): Samples {
  const out = new Float32Array(Math.ceil(seconds * RATE));
  for (let i = 0; i < out.length; i++) out[i] = at(i / RATE, i);
  return out;
}

/** From 0 to 1 and back, without a click at either end. */
const envelope = (t: number, seconds: number, attack: number, release: number) => Math.max(0, Math.min(1, t / attack, (seconds + release - t) / release));

/** What is left of noise between two frequencies. */
function band(low: number, high: number, seed = 7): () => number {
  const noise = hiss(seed);
  const [a, b] = [1 - Math.exp((-TAU * high) / RATE), 1 - Math.exp((-TAU * low) / RATE)];
  let [x, y] = [0, 0];
  return () => {
    x += a * (noise() - x);
    y += b * (x - y);
    return x - y;
  };
}

interface String {
  /** How many seconds a low note rings. Higher ones are shorter. */
  ring: number;
  /** How much of the pluck is bright, in hertz. */
  bright: number;
  /** How quickly the brightness goes, 0 to 0.5. */
  dull: number;
  /** Where it is plucked, as a part of its length. */
  where: number;
  /** Stops with the note, as under a hand. */
  damped?: true;
}

/** Karplus and Strong's string: a burst of noise going round and round, and losing its edge. */
const string = ({ ring, bright, dull, where, damped }: String): Voice => (pitch, seconds) => {
  const period = RATE / pitch;
  // The loop's own filter and the tuning below both take up a part of the period.
  const whole = Math.floor(period - dull - 0.2);
  const rest = period - dull - whole;
  const tune = (1 - rest) / (1 + rest);
  const time = ring * Math.min(1.6, (220 / pitch) ** 0.45);
  const loss = 10 ** ((-3 * period) / (RATE * time));
  const noise = hiss(Math.round(pitch * 10) + 1);
  const soft = 1 - Math.exp((-TAU * bright) / RATE);
  const burst = new Float32Array(whole);
  let held = 0;
  for (let i = 0; i < whole; i++) burst[i] = held += soft * (noise() - held);
  const line = new Float32Array(whole);
  const gap = Math.max(1, Math.round(whole * where));
  let energy = 0;
  for (let i = 0; i < whole; i++) {
    line[i] = burst[i]! - burst[(i + whole - gap) % whole]!;
    energy += line[i]! ** 2;
  }
  const level = 0.3 / Math.sqrt(energy / whole || 1);
  const stop = damped ? seconds : time;
  let [last, before, tuned, at] = [0, 0, 0, 0];
  return samples(Math.min(time, stop) + 0.05, (t) => {
    const out = line[at]!;
    const dim = loss * ((1 - dull) * out + dull * last);
    last = out;
    tuned = tune * (dim - tuned) + before;
    before = dim;
    line[at] = tuned;
    at = (at + 1) % whole;
    return level * out * envelope(t, Math.min(time, stop), 0.001, 0.05);
  });
};

/** Something struck: tones that each die in their own time. `[times the pitch, how loud, seconds]` */
const struck = (tones: readonly (readonly [number, number, number])[], { knock = 0, tremble = 0 } = {}): Voice => (pitch) => {
  const short = Math.min(1.5, (440 / pitch) ** 0.5);
  const heard = tones.filter(([times]) => times * pitch < RATE * 0.45);
  const noise = band(300, 2500);
  return samples(Math.max(...tones.map(([, , s]) => s)) * short, (t) => {
    let out = knock * noise() * Math.exp(-t * 220);
    for (const [times, loud, s] of heard) out += loud * Math.sin(TAU * pitch * times * t) * Math.exp((-6 * t) / (s * short));
    return 0.6 * out * Math.min(1, t / 0.0015) * (1 - tremble * (0.5 - 0.5 * Math.cos(TAU * 5.2 * t)));
  });
};

/** Strings under felt. */
const piano: Voice = (pitch, seconds) => {
  const time = 2.6 * Math.min(1.5, (262 / pitch) ** 0.5);
  const tones = Array.from({ length: 9 }, (_, i) => i + 1).filter((k) => k * pitch < 9000).map((k) => ({ f: pitch * k * Math.sqrt(1 + 0.0004 * k * k), loud: Math.exp(-0.62 * (k - 1)) * (k === 7 ? 0.3 : 1), die: (4.5 / time) * (1 + 0.45 * (k - 1)) }));
  const noise = band(150, 900);
  const length = Math.min(time, seconds + 0.25);
  return samples(length, (t) => {
    let out = 0.5 * noise() * Math.exp(-t * 90);
    for (const { f, loud, die } of tones) out += loud * (Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 1.0009 * t)) * Math.exp(-die * t);
    return 0.33 * out * envelope(t, length - 0.2, 0.003, 0.2);
  });
};

/** An electric piano: one tone bending another, less as it dies. */
const electric: Voice = (pitch, seconds) => {
  const length = Math.min(2.4, seconds + 0.18);
  return samples(length, (t) => {
    const bend = 1.1 * Math.exp(-3.2 * t) * Math.sin(TAU * pitch * t) + 0.22 * Math.exp(-22 * t) * Math.sin(TAU * pitch * 14 * t);
    return 0.6 * Math.sin(TAU * pitch * t + bend) * Math.exp(-1.7 * t) * envelope(t, length - 0.15, 0.003, 0.15) * (1 - 0.22 * (0.5 - 0.5 * Math.cos(TAU * 4.6 * t)));
  });
};

/** Drawbars through a turning speaker. */
const organ: Voice = (pitch, seconds) => {
  const bars = [[0.5, 0.5], [1, 0.8], [1.5, 0.3], [2, 0.42], [3, 0.16], [4, 0.14]] as const;
  const click = band(1000, 5000);
  return samples(seconds + 0.04, (t) => {
    const turn = Math.sin(TAU * 6.4 * t);
    let out = 0.5 * click() * Math.exp(-t * 300);
    for (const [times, loud] of bars) out += loud * Math.sin(TAU * pitch * times * t + 0.05 * times * turn);
    return 0.3 * out * (1 + 0.14 * turn) * envelope(t, seconds, 0.006, 0.04);
  });
};

interface Pipe {
  tones: readonly number[];
  breath: number;
  attack: number;
  /** How far it wavers, as a part of the pitch, once it has been held for a moment. */
  waver: number;
  /** How far below the note it starts. */
  scoop: number;
}
/** Anything somebody blows. */
const pipe = ({ tones, breath, attack, waver, scoop }: Pipe): Voice => (pitch, seconds) => {
  const air = band(pitch * 0.8, pitch * 3);
  let phase = 0;
  return samples(seconds + 0.09, (t) => {
    const held = Math.min(1, Math.max(0, (t - 0.18) / 0.3));
    phase += (TAU * pitch * (1 - scoop * Math.exp(-t * 28) + waver * held * Math.sin(TAU * 5 * t))) / RATE;
    let out = breath * air() * (1 + 2.5 * Math.exp(-t * 35));
    tones.forEach((loud, k) => (out += loud * Math.sin((k + 1) * phase)));
    return 0.55 * out * envelope(t, seconds - 0.02, attack, 0.1) * (1 + 0.12 * held * Math.sin(TAU * 5 * t));
  });
};

/** Something soft underneath. */
const pad: Voice = (pitch, seconds) =>
  samples(seconds + 0.7, (t) => {
    let out = 0;
    for (const off of [0.9965, 1, 1.0038]) for (let k = 1; k <= 5; k++) out += Math.sin(TAU * pitch * off * k * t + k * off * 9) / k ** 2.1;
    return 0.2 * out * envelope(t, seconds, 0.35, 0.7);
  });

/** A skin: a tone that falls as it slackens. */
const drum = (from: number, to: number, seconds: number, slap: number, body = 0.9): Voice => () => {
  const noise = band(200, 2200);
  let phase = 0;
  return samples(seconds, (t) => {
    phase += (TAU * (to + (from - to) * Math.exp(-t * 28))) / RATE;
    return (body * Math.sin(phase) * Math.exp((-5 * t) / seconds) + slap * noise() * Math.exp(-t * 60)) * envelope(t, seconds - 0.01, 0.001, 0.01);
  });
};

/** Something that only hisses. `swell` is how long it takes to be loudest. */
const brushed = (low: number, high: number, seconds: number, swell: number): Voice => () => {
  const noise = band(low, high);
  return samples(seconds, (t) => 1.6 * noise() * Math.min(1, t / swell) * Math.exp((-5 * Math.max(0, t - swell)) / (seconds - swell)));
};

/** Metal, or wood: tones that have nothing to do with each other. */
const block = (tones: readonly (readonly [number, number])[], seconds: number, sizzle = 0): Voice => () => {
  const noise = band(4500, 11_000);
  return samples(seconds, (t) => {
    let out = sizzle * noise();
    for (const [f, loud] of tones) out += loud * Math.sin(TAU * f * t);
    return 0.5 * out * Math.min(1, t / 0.0008) * Math.exp((-6 * t) / seconds);
  });
};

export const VOICES = {
  guitar: string({ ring: 2.4, bright: 2600, dull: 0.42, where: 0.22 }),
  ukulele: string({ ring: 0.9, bright: 3600, dull: 0.4, where: 0.3 }),
  muted: string({ ring: 0.28, bright: 4200, dull: 0.3, where: 0.14, damped: true }),
  twang: string({ ring: 1.6, bright: 5200, dull: 0.25, where: 0.12, damped: true }),
  koto: string({ ring: 2.2, bright: 6000, dull: 0.3, where: 0.09 }),
  shamisen: string({ ring: 0.7, bright: 7500, dull: 0.28, where: 0.06 }),
  lute: string({ ring: 1.3, bright: 4600, dull: 0.32, where: 0.16 }),
  bass: string({ ring: 1.9, bright: 750, dull: 0.45, where: 0.3, damped: true }),
  pizzicato: string({ ring: 0.55, bright: 1300, dull: 0.45, where: 0.25 }),
  marimba: struck([[1, 1, 0.9], [3.93, 0.28, 0.22], [9.5, 0.08, 0.08]], { knock: 0.5 }),
  vibes: struck([[1, 1, 2.6], [4, 0.16, 0.7], [10, 0.04, 0.12]], { tremble: 0.35 }),
  musicbox: struck([[1, 0.9, 1.7], [2.01, 0.12, 0.9], [5.4, 0.14, 0.35], [8.9, 0.05, 0.12]]),
  piano,
  electric,
  organ,
  flute: pipe({ tones: [1, 0.22, 0.09, 0.03], breath: 0.22, attack: 0.05, waver: 0.005, scoop: 0.01 }),
  shakuhachi: pipe({ tones: [1, 0.12, 0.16, 0.03], breath: 0.7, attack: 0.09, waver: 0.011, scoop: 0.05 }),
  recorder: pipe({ tones: [1, 0.08, 0.2, 0.02, 0.05], breath: 0.16, attack: 0.02, waver: 0.002, scoop: 0.012 }),
  whistle: pipe({ tones: [1, 0.03], breath: 0.2, attack: 0.035, waver: 0.009, scoop: 0.035 }),
  pad,
  kick: drum(130, 48, 0.24, 0.25),
  taiko: drum(118, 62, 0.75, 0.6),
  tabor: drum(230, 165, 0.2, 0.7, 0.55),
  snare: brushed(900, 7000, 0.15, 0.001),
  brush: brushed(1400, 7500, 0.22, 0.03),
  shaker: brushed(4000, 11_000, 0.085, 0.02),
  hat: brushed(6500, 13_000, 0.06, 0.001),
  jingle: block([[5210, 0.2], [6730, 0.2], [8120, 0.15]], 0.18, 0.7),
  ride: block([[3170, 0.12], [4410, 0.12], [5630, 0.1], [7310, 0.08]], 0.5, 0.35),
  rim: block([[1720, 0.7], [520, 0.5]], 0.05),
  woodblock: block([[1050, 0.9], [2310, 0.25]], 0.09),
  templeblock: block([[640, 0.95], [1490, 0.2]], 0.13),
  anvil: block([[1310, 0.5], [2890, 0.4], [4270, 0.3], [5960, 0.2]], 0.55),
  cowbell: block([[562, 0.55], [845, 0.5], [1690, 0.15]], 0.2),
} satisfies Record<string, Voice>;

export type VoiceName = keyof typeof VOICES;

export interface Sound {
  left: Float32Array<ArrayBuffer>;
  right: Float32Array<ArrayBuffer>;
}

/** Adds a small room. The tune goes round, so what rang at its end is still there at its start. */
function room(dry: Samples, wet: number, sizes: readonly number[]): Samples {
  const lines = sizes.map((ms) => ({ line: new Float32Array(Math.round((ms * RATE) / 1000)), at: 0, dim: 0 }));
  const out = new Float32Array(dry);
  const early = Math.min(dry.length, 2 * RATE);
  for (let i = -early; i < dry.length; i++) {
    const x = dry[i < 0 ? i + dry.length : i]!;
    let sum = 0;
    for (const l of lines) {
      const y = l.line[l.at]!;
      l.dim += 0.55 * (y - l.dim);
      l.line[l.at] = x + 0.74 * l.dim;
      l.at = (l.at + 1) % l.line.length;
      sum += y;
    }
    if (i >= 0) out[i]! += (wet * sum) / lines.length;
  }
  return out;
}

/** How loud it seems, roughly: low notes count for less. */
function seems({ left, right }: Sound): number {
  const a = 1 - Math.exp((-TAU * 250) / RATE);
  let [low, sum] = [0, 0];
  for (let i = 0; i < left.length; i++) {
    const x = (left[i]! + right[i]!) / 2;
    low += a * (x - low);
    sum += (x - 0.75 * low) ** 2;
  }
  return Math.sqrt(sum / left.length);
}

/** Plays it once through, so that the end runs into the start. */
export function perform(score: Score): Sound {
  const length = Math.round(secondsOf(score) * RATE);
  const [left, right] = [new Float32Array(length), new Float32Array(length)];
  const human = hiss(11);
  for (const part of score.parts) {
    const pan = ((part.pan ?? 0) + 1) * (Math.PI / 4);
    // Most notes come more than once.
    const made = new Map<string, Samples>();
    for (const { at, seconds, pitch, force } of notesOf(score, part)) {
      const key = `${pitch} ${seconds.toFixed(3)}`;
      if (!made.has(key)) made.set(key, VOICES[part.voice](pitch, seconds));
      const note = made.get(key)!;
      // Nobody is ever quite on time, or hits twice as hard.
      const start = Math.round((at + 0.004 * (1 + human())) * RATE);
      const loud = part.volume * force * (1 + 0.08 * human());
      const [l, r] = [loud * Math.cos(pan), loud * Math.sin(pan)];
      for (let i = 0; i < note.length; i++) {
        const to = (start + i) % length;
        left[to]! += l * note[i]!;
        right[to]! += r * note[i]!;
      }
    }
  }
  const sound = { left: room(left, 0.28, [31.3, 37.9, 43.1, 47.7]), right: room(right, 0.28, [32.9, 36.7, 41.9, 49.3]) } as Sound;
  const gain = (LOUDNESS * (score.level ?? 1)) / (seems(sound) || 1);
  for (const side of [sound.left, sound.right]) for (let i = 0; i < length; i++) side[i] = PEAK * Math.tanh((gain * side[i]!) / PEAK);
  return sound;
}
