/** What this browser remembers: how it feels, what was chosen last, and how far somebody got. */
import { feelText, readFeel, type Feel } from './feel.ts';
import { SKILLS, type Skill } from './rival.ts';

const KEY = 'plokmin:smudge-match';
export const PAGES = [1, 3, 5] as const;
export const MOST_PEOPLE = 4;
export const MOST_COMPUTERS = 3;

export interface Choices {
  people: number;
  computers: number;
  skill: Skill;
  pages: number;
}
export interface Kept {
  feel: string;
  choices: Choices;
  /** The furthest anybody got in Spoilers, and whether they know what a finger does. */
  best: number;
  taught: boolean;
  /** How many comics were printed here. */
  issue: number;
}

/** Takes whatever was kept, in whatever state. */
export function readKept(text: string | null): Kept {
  let k: Partial<Kept> = {};
  try {
    k = (JSON.parse(text ?? '{}') ?? {}) as Partial<Kept>;
  } catch {
    // Somebody else's, or half of it.
  }
  const count = (v: unknown, least: number, most: number, usual: number) => (Number.isInteger(v) && (v as number) >= least && (v as number) <= most ? (v as number) : usual);
  const c: Partial<Choices> = k.choices ?? {};
  const people = count(c.people, 1, MOST_PEOPLE, 1);
  return {
    feel: typeof k.feel === 'string' ? k.feel : '',
    choices: {
      people,
      computers: count(c.computers, people > 1 ? 0 : 1, MOST_COMPUTERS, 3),
      skill: SKILLS.find((s) => s === c.skill) ?? 'easy',
      pages: PAGES.find((n) => n === c.pages) ?? 3,
    },
    best: count(k.best, 0, 1e6, 0),
    taught: k.taught === true,
    issue: count(k.issue, 0, 1e6, 0),
  };
}

/** A page in a frame may not be allowed to keep anything. Then it forgets. */
export function load(): Kept {
  try {
    return readKept(localStorage.getItem(KEY));
  } catch {
    return readKept(null);
  }
}
export function keep(kept: Kept): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // It still goes for as long as the page is open.
  }
}
export const feelOf = (kept: Kept): Feel => readFeel(kept.feel);
export const withFeel = (kept: Kept, feel: Feel): Kept => ({ ...kept, feel: feelText(feel) });
