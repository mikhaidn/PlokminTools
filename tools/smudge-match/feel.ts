/** Every number that decides how it feels. The page for one has a slider for each in DIALS, so that it can be tuned while playing. Pure. */
export const TICKS = 60;

export interface Feel {
  /** How long everybody draws for, in seconds, and so how long the fight is that comes out. */
  seconds: number;
  /** How far a fighter can go in that time. The page is 20 across. */
  ink: number;
  /** As fast as anybody runs, however fast the finger is. Units a second. */
  speed: number;
  /** How fast the first hit sends somebody off. */
  knock: number;
  /** How much further each later hit in the same round sends them. */
  smear: number;
  /** How quickly somebody who was hit stops again. */
  drag: number;
  /** How far a landing reaches, and how hard it is next to a hit at full speed. */
  slam: number;
  slamForce: number;
  /** How often anybody can leap in one go. With more than one, nothing else is worth drawing. */
  leaps: number;
  /** What a leap costs on top of its length. */
  leapInk: number;
  /** How long a leap takes: this, and a bit more the longer it is. In seconds. */
  leapTime: number;
  /** How long somebody is stuck after landing, in seconds. */
  landing: number;
  /** What a second of bracing costs. */
  braceInk: number;
  /** How hard somebody bounces off whoever is braced. */
  bounce: number;
  /** How slow the slowest moments are shown. 1 is not at all. */
  slow: number;
}

export const USUAL: Feel = {
  seconds: 3, ink: 34, speed: 24, knock: 17, smear: 0.35, drag: 24, slam: 2.7, slamForce: 0.85, leaps: 1, leapInk: 4, leapTime: 0.3, landing: 0.4, braceInk: 8, bounce: 1, slow: 0.22,
};

export interface Dial {
  id: keyof Feel;
  name: string;
  /** What more of it does. */
  more: string;
  from: number;
  to: number;
  step: number;
}

export const DIALS: readonly Dial[] = [
  { id: 'seconds', name: 'Seconds to draw', more: 'Longer plans, more room for waiting', from: 1.5, to: 5, step: 0.5 },
  { id: 'ink', name: 'Ink', more: 'They can run further', from: 12, to: 70, step: 2 },
  { id: 'speed', name: 'Running speed', more: 'They keep up with a faster finger', from: 12, to: 40, step: 1 },
  { id: 'knock', name: 'Knockback', more: 'Hits send people further', from: 6, to: 32, step: 1 },
  { id: 'smear', name: 'Smear', more: 'Every hit makes the next one count for more', from: 0, to: 1, step: 0.05 },
  { id: 'drag', name: 'Grip', more: 'People who were hit stop sooner', from: 8, to: 50, step: 1 },
  { id: 'slam', name: 'Landing size', more: 'A leap hits a wider circle', from: 1.5, to: 5, step: 0.1 },
  { id: 'slamForce', name: 'Landing force', more: 'A leap hits harder', from: 0.3, to: 1.5, step: 0.05 },
  { id: 'leaps', name: 'Leaps each time', more: 'With two, leaping beats everything', from: 0, to: 4, step: 1 },
  { id: 'leapInk', name: 'Cost of a leap', more: 'Fewer leaps', from: 0, to: 16, step: 1 },
  { id: 'leapTime', name: 'Time in the air', more: 'Leaps are slower and safer', from: 0.15, to: 0.8, step: 0.05 },
  { id: 'landing', name: 'Stuck after landing', more: 'Leaps are easier to punish', from: 0, to: 0.8, step: 0.05 },
  { id: 'braceInk', name: 'Cost of bracing', more: 'People can hold still for less long', from: 0, to: 30, step: 1 },
  { id: 'bounce', name: 'Bounce off a brace', more: 'Running into somebody who is braced hurts more', from: 0.3, to: 1.6, step: 0.05 },
  { id: 'slow', name: 'Slow motion', more: 'The big moments are shown faster', from: 0.1, to: 1, step: 0.02 },
];

/** Takes whatever somebody pasted, as `knock=20 ink=30`, and leaves the rest as it was. */
export function readFeel(text: string, from: Feel = USUAL): Feel {
  const feel = { ...from };
  for (const [, id, value] of text.matchAll(/([a-zA-Z]+)\s*[=:]\s*([\d.]+)/g)) {
    const dial = DIALS.find((d) => d.id.toLowerCase() === id!.toLowerCase());
    const n = Number(value);
    if (dial && Number.isFinite(n)) feel[dial.id] = Math.min(dial.to, Math.max(dial.from, n));
  }
  return feel;
}
/** Only what isn't usual, or '' when everything is. */
export const feelText = (feel: Feel): string => DIALS.filter((d) => feel[d.id] !== USUAL[d.id]).map((d) => `${d.id}=${feel[d.id]}`).join(' ');

export const ticksOf = (feel: Feel): number => Math.round(feel.seconds * TICKS);
