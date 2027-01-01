/** Every word the screen and the phones say, apart from the fixed ones in index.html. Pure. */
import { FEWEST, drawsOwn, here, howMany, kindOf, roundsFor, startFor, stepsFor, type Config, type Kind, type Page, type Pace, type Stamp, type Start, type State, type Way, PACES, STARTS, WAYS } from './game.ts';

export const STAMP_TEXT: Record<Stamp, string> = { ha: 'Ha!', love: 'Love it', what: 'What?' };

/** What a player has to do, on their own phone. */
export const TASKS: Record<Kind, { title: string; send: string; hint: string }> = {
  write: { title: 'Write something to draw', send: 'Pass it on', hint: 'Your own words' },
  draw: { title: 'Draw this', send: 'Pass it on', hint: '' },
  guess: { title: 'What is this?', send: 'Pass it on', hint: 'It looks like…' },
};
const EVERYONE: Record<Kind, string> = { write: 'Write something to draw', draw: 'Draw what it says', guess: 'Say what you see' };

export function list(names: readonly string[]): string {
  if (names.length < 3) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The heading while everyone works. After an empty page, lines can want different things; most of them win. */
export function stepTitle(s: State): string {
  const kinds = s.lines.map(kindOf);
  const most = kinds.toSorted((a, b) => kinds.filter((k) => k === b).length - kinds.filter((k) => k === a).length)[0]!;
  return EVERYONE[most];
}

/** Which round this is, in front of how far it has got. A game of one round doesn't mention it. */
export function progress(s: State, what: 'Page' | 'Line', at: number, of: number): string {
  const count = of > 1 ? `${at + 1} of ${of}` : '';
  if (s.rounds === 1) return count;
  return [`Round ${s.past.length + 1} of ${s.rounds}`, count && `${what} ${count}`].filter(Boolean).join(' · ');
}
/** What turning the page leads to. */
export const turnText = (at: { lineOver: boolean; roundOver: boolean; gameOver: boolean }): string => (!at.lineOver ? 'Next page' : at.gameOver ? 'Finish' : at.roundOver ? 'Next round' : 'Next line');

export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function caption(page: Page, at: number, names: readonly string[]): string {
  if (page.by === null) return 'From the box';
  return `${names[page.by] ?? 'Someone'} ${'ink' in page ? 'drew' : at === 0 ? 'wrote' : 'guessed'}`;
}

/** What the setup panel says about the game you're about to start. */
export function plan(s: State): { title: string; text: string } {
  const n = howMany(s);
  if (s.config.way === 'each' && n < FEWEST) return { title: n ? 'One more to go' : 'Everyone needs a phone', text: n ? `${s.people[here(s)[0]!]!.name} is in. Two can play, and it gets better with more, up to 8.` : 'Scan the code with each phone. Two can play, and it gets better with more, up to 8.' };
  const drawings = Math.floor(stepsFor(s.config, n) / 2);
  const own = drawsOwn(s.config, n);
  const rounds = roundsFor(n);
  const who = s.config.way === 'around' ? 'The first player' : 'Everyone';
  const first = startFor(s.config) === 'deal' ? 'Everyone is dealt some words.' : `${who} writes something or takes words from the box${own ? ', then draws it' : ''}.`;
  return {
    title: s.config.way === 'around' ? 'Pass it around' : `${n} are in`,
    text: `${first} The next player ${own ? 'says' : 'draws it, the next says'} what they see, and so on: ${drawings} ${drawings === 1 ? 'drawing' : 'drawings'} on ${s.config.way === 'around' ? 'the line' : 'each line'}. Then you see where it went wrong${rounds > 1 ? `, and go again: ${rounds} rounds` : ''}.`,
  };
}

export const PACE_TEXT: Record<Pace, string> = { quick: 'Quick, 50 s to draw', normal: 'Normal, 90 s to draw', slow: 'Slow, 3 min to draw', off: 'No clock' };

export interface Settings {
  config: Config;
}
/** `handheld`: a phone that opens the page can't scan itself, so it starts with going around. */
export function readSettings(stored: string | null, handheld: boolean): Settings {
  let c: Partial<Record<keyof Config, unknown>> = {};
  try {
    c = (JSON.parse(stored ?? '{}') as { config?: typeof c } | null)?.config ?? {};
  } catch {
    // Damaged; start afresh.
  }
  const pick = <T>(options: readonly T[], v: unknown, otherwise: T) => (options.includes(v as T) ? (v as T) : otherwise);
  return {
    config: {
      way: pick<Way>(WAYS, c.way, handheld ? 'around' : 'each'),
      start: pick<Start>(STARTS, c.start, 'write'),
      pace: pick<Pace>(PACES, c.pace, 'normal'),
      people: pick([2, 3, 4, 5, 6, 7, 8], c.people, 4),
    },
  };
}
