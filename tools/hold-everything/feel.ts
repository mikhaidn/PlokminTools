/** Every number that decides how it feels. The page has a slider for each in DIALS, so that it can be tuned while playing. Pure. */
export interface Feel {
  /** How long everybody draws for, in seconds. */
  seconds: number;
  /** How much ink there is, next to what each job usually gets. 1 is that. */
  ink: number;
  /** How much more ink there is in all with every further person, because nobody draws exactly where it was needed. */
  more: number;
  /** What a line weighs, for each unit of its length. The egg weighs 1. */
  weight: number;
  /** How well lines hold on to things. */
  grip: number;
  gravity: number;
  /** How rough everything gets: wind, hail, shaking. 1 is usual. */
  trouble: number;
  /** How close two ends have to be to stick together, in units. A line is 0.3 thick. */
  glue: number;
  /** What is counted down from before it falls. */
  count: number;
  /** How slow the slowest moment is shown. 1 is not at all. */
  slow: number;
}

export const USUAL: Feel = { seconds: 14, ink: 1, more: 0.12, weight: 0.12, grip: 0.7, gravity: 14, trouble: 1, glue: 0.5, slow: 0.25, count: 3 };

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
  { id: 'seconds', name: 'Seconds to draw', more: 'More time to agree on something', from: 5, to: 30, step: 1 },
  { id: 'count', name: 'Countdown', more: 'Longer to hold your breath, once everybody has drawn', from: 0, to: 5, step: 1 },
  { id: 'ink', name: 'Ink', more: 'Everybody’s line is longer', from: 0.5, to: 2, step: 0.05 },
  { id: 'more', name: 'Ink for company', more: 'Many people get more ink in all than one', from: 0, to: 0.5, step: 0.02 },
  { id: 'trouble', name: 'Trouble', more: 'More wind, more hail, more shaking', from: 0.4, to: 2, step: 0.05 },
  { id: 'glue', name: 'Glue', more: 'Lines stick together from further apart', from: 0.3, to: 1.5, step: 0.1 },
  { id: 'weight', name: 'Weight of a line', more: 'What is drawn stands firmer, and falls faster', from: 0.04, to: 0.4, step: 0.02 },
  { id: 'grip', name: 'Grip', more: 'Things slide less', from: 0.1, to: 1.2, step: 0.05 },
  { id: 'gravity', name: 'Gravity', more: 'Everything happens faster', from: 6, to: 24, step: 1 },
  { id: 'slow', name: 'Slow motion', more: 'The big moment is shown faster', from: 0.1, to: 1, step: 0.05 },
];

/** Takes whatever somebody pasted, as `ink=1.2 glue=0.8`, and leaves the rest as it was. */
export function readFeel(text: string, from: Feel = USUAL): Feel {
  const feel = { ...from };
  for (const [, id, value] of text.matchAll(/([a-zA-Z]+)\s*[=:]\s*([\d.]+)/g)) {
    const dial = DIALS.find((d) => d.id === id!.toLowerCase());
    const n = Number(value);
    if (dial && Number.isFinite(n)) feel[dial.id] = Math.min(dial.to, Math.max(dial.from, n));
  }
  return feel;
}
/** Only what isn't usual, or '' when everything is. */
export const feelText = (feel: Feel): string => DIALS.filter((d) => feel[d.id] !== USUAL[d.id]).map((d) => `${d.id}=${feel[d.id]}`).join(' ');
