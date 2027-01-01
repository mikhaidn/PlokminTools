/** The words on the big screen and the phones. Pure. */
import type { Seat } from '../../src/motion/seats.ts';
import { accused, canStart, CROWD, FEWEST, here, isRight, nameOf, type Claim, type Pace, type State } from './game.ts';
import type { Table } from './wire.ts';

export const PACE_TEXT: Record<Pace, string> = { quick: '25 seconds', normal: '50 seconds', off: 'As long as you like' };
const NUMBERS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
export const nth = (i: number): string => NUMBERS[i] ?? `${i + 1}th`;

export const list = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
export const clock = (ms: number): string => {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const points = (n: number): string => `${n} point${n === 1 ? '' : 's'}`;

export function claimText(c: Claim): string {
  if (c.slot === null) return 'I only went along.';
  return c.right ? `I had the ${nth(c.slot)} letter. It’s right.` : `The ${nth(c.slot)} letter is wrong!`;
}

/** Before a game. */
export function plan(s: State): { title: string; text: string } {
  const n = here(s).length;
  if (canStart(s)) return { title: 'The spirits will see you now', text: n < CROWD ? 'One of you might be a fake.' : 'With this many, there are two fakes.' };
  return { title: 'Scan to take a seat', text: `For three to eight, each with a phone. ${n ? `${FEWEST - n} more to go.` : ''}` };
}

export interface Notice {
  title: string;
  text: string;
}
/** What the big screen says under the word. `ms` is how long the step has lasted. */
export function notice(s: State, who: number): Notice {
  const w = s.word;
  if (!w) return { title: '', text: '' };
  switch (s.phase) {
    case 'touch':
      return { title: 'Fingers on', text: 'Read your letters. Then touch the planchette, and don’t say what you know.' };
    case 'slide':
    case 'stamp':
      if (s.off && s.now < s.off.until) return { title: `Hands off, ${nameOf(s, s.off.seat)}!`, text: `${nameOf(s, s.off.by)} wants to see something.` };
      return w.got.length === w.truth.length ? { title: 'The spirits have spoken', text: '' } : { title: `The ${nth(s.phase === 'stamp' ? Math.min(w.got.length, w.truth.length - 1) : w.got.length)} letter`, text: 'Something feels wrong? Make somebody let go.' };
    case 'accuse':
      return { title: 'Who was pushing?', text: 'Talk it over, then vote on your phone.' };
    case 'reveal': {
      const right = isRight(w);
      if (s.now - s.since < who) return right ? { title: 'Delivered', text: 'Every letter is right.' } : { title: 'Returned to sender', text: `The spirits said ${w.truth}.` };
      return { title: culprits(w.fakes.map((f) => nameOf(s, f))), text: verdict(s) };
    }
    default:
      return { title: '', text: '' };
  }
}
export function culprits(names: readonly string[]): string {
  if (!names.length) return 'Nobody. It was all of you.';
  return names.length > 1 ? `${list(names)} were the fakes` : `${names[0]} was the fake`;
}
function verdict(s: State): string {
  const w = s.word!;
  const named = accused(s);
  if (!w.fakes.length) return named === null ? 'And most of you knew it.' : typeof named === 'number' ? `Somebody should apologise to ${nameOf(s, named)}.` : 'The board was only a board.';
  if (named != null && w.fakes.includes(named)) return isRight(w) ? 'Caught, and it didn’t even work.' : 'Too late, but caught.';
  const blamed = typeof named === 'number' ? `You blamed ${nameOf(s, named)}.` : 'Nobody was sure.';
  return isRight(w) ? `${blamed} The word got through all the same.` : blamed;
}

// ---------- On a phone ----------

export function orders(t: Table): Notice {
  if (t.lie !== null) return { title: 'You’re a fake', text: `Make it say ${t.lie}, and don’t get caught.${t.others.length + 1 >= CROWD ? ' Somebody else here wants that too.' : ''}` };
  const some = [...t.secret].some((c) => c !== '·');
  return { title: 'Your letters', text: some ? 'Pull towards yours. Go along with the rest.' : 'None this time. Go along, and watch the others.' };
}
export function boardHint(t: Table, held: boolean): string {
  if (t.phase === 'touch') return held ? 'Good. Waiting for the others.' : 'Put a finger on the planchette';
  if (t.phase === 'stamp') return t.got.length === t.secret.length ? 'That’s the whole word' : 'Let go, it’s going back to the middle';
  if (t.phase === 'reveal') return 'This is what you all did';
  return held ? '' : 'Take hold of the planchette';
}
export function revealText(t: Table, name: (seat: Seat) => string): Notice {
  const r = t.reveal!;
  const mine = t.got === r.truth ? 'Your lie didn’t take' : r.gain > 1 ? 'You got away with it' : 'Caught';
  const title = t.lie !== null ? mine : culprits(r.fakes.map(name));
  return { title, text: t.got === r.truth ? `${r.truth} is right.` : `The spirits said ${r.truth}.` };
}
