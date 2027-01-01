/**
 * The rules. The spirits answer a question one letter at a time. Everybody honest was shown some of
 * the letters, and a fake knows the whole word and wants another. All of them have a finger on the
 * same planchette. Afterwards everybody says who was pushing. Pure: (state, event, now) -> state.
 * It knows seats, not phones.
 */
import { random } from '../../src/motion/random.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { FEEL, glide, nearest, pull, START, strain, type Finger, type Glide } from './board.ts';
import { QUESTIONS } from './words.ts';

export const ROUNDS = ['3', '5', '7'] as const;
export const PACES = ['quick', 'normal', 'off'] as const;
export type Rounds = (typeof ROUNDS)[number];
export type Pace = (typeof PACES)[number];
/** `touch` waits for every finger, `slide` is one letter being looked for, `stamp` is it being put down. */
export type Phase = 'idle' | 'touch' | 'slide' | 'stamp' | 'accuse' | 'reveal' | 'end';

/** One fake, and at least two who aren't. */
export const FEWEST = 3;
/** From here on there are two fakes. */
export const CROWD = 7;
/** How often nobody is a fake, and everybody suspects each other for nothing. Never in the first round. */
const NOBODY = 1 / 7;
/** Letters on the board. With more, a small nudge is enough to miss. */
export const LETTERS = 12;
/** How many times somebody can make another let go, for each word, and how long that lasts. */
export const CALLS = 1;
/** Alone there is nobody to say it to, so there are more. */
export const CALLS_ALONE = 3;
export const OFF_MS = 3000;

/** A word begins once everybody has held on for this long, or after the longer one anyway. */
const TOUCH_MS = 900;
const SOON_MS = 2500;
const PATIENCE_MS = 25_000;
/** After this long the nearest letter will have to do. */
export const LETTER_MS = 15_000;
export const STAMP_MS = 1700;
const LAST_STAMP_MS = 2600;
const ACCUSE_MS: Record<Exclude<Pace, 'off'>, number> = { quick: 25_000, normal: 50_000 };
/** When the reveal comes to who it was, and to what everybody's finger did. */
export const REVEAL = { who: 3200, tape: 5200, over: 14_500 } as const;
/** A finger that hasn't been heard of for this long isn't there. */
const STALE_MS = 1500;
const STEP_MS = 1000 / 60;
const TAPE_MS = 100;
/** A longer gap between ticks means the screen itself was asleep. */
const ASLEEP_MS = 1500;
/** Out of the game, a phone gone this long gives up its seat. */
const LEFT_MS = 25_000;
/** Nobody waits longer than this for the vote of a phone that has gone. */
const AWAY_MS = 8000;

export interface Config {
  rounds: Rounds;
  pace: Pace;
}
export interface Person {
  name: string;
  /** Since when their phone has been gone, or null while it's here. */
  gone: number | null;
  points: number;
  /** How often they have been a fake tonight, so that it goes round. */
  faked: number;
}
/** What a player says about a letter afterwards. Only computers need it: people have voices. */
export interface Claim {
  /** Which letter they say they had been shown, or null for none that matter. */
  slot: number | null;
  right: boolean;
}
export interface Frame {
  at: Glide['at'];
  /** In the order of `circle`. */
  fingers: readonly Finger[];
}
export interface Word {
  ask: string;
  truth: string;
  lie: string;
  /** Which letter the two differ in. */
  weak: number;
  /** What is round the edge of the board. */
  letters: string;
  /** Everybody with a finger in it, by seat, from the beginning of the word. */
  circle: readonly Seat[];
  fakes: readonly Seat[];
  /** Which letters each of the circle was shown. Fakes were shown all of them. */
  shown: readonly (readonly boolean[])[];
  got: string;
  /** Every letter as it was played, for afterwards. */
  tape: readonly (readonly Frame[])[];
}
/** `null` votes for nobody: that it was only the board. */
export type Vote = Seat | null;
/** What everybody got for a word, by seat. */
export type Points = Readonly<Record<Seat, number>>;

export interface State {
  config: Config;
  phase: Phase;
  people: readonly (Person | null)[];
  /** Which word of the evening, from 0. */
  round: number;
  word: Word | null;
  glide: Glide;
  fingers: readonly ({ at: Finger; seen: number } | null)[];
  /** Since when everybody has been holding on. */
  held: number | null;
  /** Who was made to let go, until when and by whom. */
  off: { seat: Seat; by: Seat; until: number } | null;
  calls: Readonly<Record<Seat, number>>;
  votes: Readonly<Record<Seat, Vote>>;
  claims: Readonly<Record<Seat, Claim>>;
  gains: Points;
  /** Only one of them is a person, who can't talk to the others. */
  alone: boolean;
  /** Goes up with every step, so a late message can't land in the wrong one. */
  turn: number;
  since: number;
  ends: number | null;
  asked: readonly number[];
  seed: number;
  now: number;
}

export type Event =
  | { k: 'join'; seat: Seat; name: string }
  | { k: 'leave'; seat: Seat }
  | { k: 'free'; seat: Seat }
  | { k: 'config'; change: Partial<Config> }
  | { k: 'start'; seed: number; alone?: boolean }
  | { k: 'finger'; seat: Seat; at: Finger }
  | { k: 'call'; seat: Seat; on: Seat }
  | { k: 'vote'; seat: Seat; turn: number; on: Vote }
  | { k: 'claim'; seat: Seat; claim: Claim }
  /** Ends this step with whatever there is. */
  | { k: 'hurry' }
  | { k: 'stop' }
  | { k: 'tick' };

const nobody = <T>(value: T): T[] => Array.from({ length: MOST_SEATS }, () => value);

export function initial(config: Config, now: number): State {
  return { config, phase: 'idle', people: nobody(null), round: 0, word: null, glide: START, fingers: nobody(null), held: null, off: null, calls: {}, votes: {}, claims: {}, gains: {}, alone: false, turn: 0, since: now, ends: null, asked: [], seed: 0, now };
}

// ---------- Looking at it ----------

export const here = (s: State): Seat[] => s.people.flatMap((p, seat) => (p && p.gone === null ? [seat] : []));
export const resting = (s: State): boolean => s.phase === 'idle' || s.phase === 'end';
export const canStart = (s: State): boolean => resting(s) && here(s).length >= FEWEST;
export const roundsOf = (s: State): number => Number(s.config.rounds);
export const nameOf = (s: State, seat: Seat): string => s.people[seat]?.name ?? `Player ${seat + 1}`;
export const isFake = (s: State, seat: Seat): boolean => !!s.word?.fakes.includes(seat);
export const spelling = (s: State): boolean => s.phase === 'touch' || s.phase === 'slide' || s.phase === 'stamp';
export const isRight = (w: Word): boolean => w.got === w.truth;

/** Where this player's finger is, as far as the planchette is concerned. */
export function fingerOf(s: State, seat: Seat): Finger {
  const finger = s.fingers[seat];
  if (!finger?.at || s.now - finger.seen > STALE_MS || (s.off?.seat === seat && s.now < s.off.until)) return null;
  return finger.at;
}
/** Where the planchette is to be seen: between two letters it goes back to the middle by itself. */
export function shownAt(s: State): Glide['at'] {
  if (s.phase !== 'stamp' || s.word!.got.length === s.word!.truth.length) return s.glide.at;
  const t = Math.min(1, Math.max(0, (s.now - s.since - 600) / (STAMP_MS - 800)));
  const left = 1 - t * t * (3 - 2 * t);
  return { x: s.glide.at.x * left, y: s.glide.at.y * left };
}
/** Those of the circle who are still connected. */
export const around = (s: State): Seat[] => (s.word?.circle ?? []).filter((seat) => s.people[seat]?.gone === null);
/** How much they are working against each other right now, 0 to 1. */
export function unrest(s: State): number {
  if (s.phase !== 'slide') return 0;
  return Math.min(1, strain(around(s).map((seat) => fingerOf(s, seat)), s.glide.at) * 5);
}
/** Seats that this step is waiting for. */
export function waitingFor(s: State): Seat[] {
  if (s.phase === 'touch') return around(s).filter((seat) => !fingerOf(s, seat));
  return s.phase === 'accuse' ? s.word!.circle.filter((seat) => s.votes[seat] === undefined) : [];
}
/** Seats to give up, between games. */
export const abandoned = (s: State): Seat[] => s.people.flatMap((p, seat) => (p?.gone != null && s.now - p.gone > LEFT_MS && resting(s) ? [seat] : []));

/** How many named this one. */
export const votesFor = (s: State, on: Vote): number => Object.values(s.votes).filter((v) => v === on).length;
/** Whoever was named more often than anybody else, if there is one. */
export function accused(s: State): Vote | undefined {
  const all = [null, ...(s.word?.circle ?? [])].map((on) => ({ on, n: votesFor(s, on) })).toSorted((a, b) => b.n - a.n);
  return all[0]!.n > all[1]!.n ? all[0]!.on : undefined;
}
/** Best first, and everybody who shares the first place. */
export const ranking = (s: State): Seat[] => s.people.flatMap((p, seat) => (p ? [seat] : [])).toSorted((a, b) => s.people[b]!.points - s.people[a]!.points);
export function winners(s: State): Seat[] {
  const all = ranking(s);
  const best = s.people[all[0]!]?.points ?? 0;
  return best ? all.filter((seat) => s.people[seat]!.points === best) : [];
}

/**
 * For the reveal: the letter that went wrong, or else the one where a fake tried hardest. Without a
 * fake it is the one they fought over most. A letter that was skipped at once has nothing to show.
 * Null if nobody was ever in anybody's way.
 */
export function telling(w: Word): number | null {
  const wrong = [...w.got].findIndex((c, i) => c !== w.truth[i] && w.tape[i]!.length > 0);
  if (wrong >= 0) return wrong;
  const efforts = w.tape.map((frames) => frames.reduce((sum, f) => sum + strain(f.fingers, f.at), 0));
  const most = efforts.indexOf(Math.max(...efforts));
  return most >= 0 && efforts[most]! > 0 ? most : null;
}
/** How hard one of the circle pulled in a frame, 0 to 1. */
export const effort = (f: Frame, i: number): number => {
  const p = pull(f.fingers[i] ?? null, f.at);
  return Math.hypot(p.x, p.y);
};

// ---------- Dealing ----------

class Dice {
  seed: number;
  constructor(seed: number) {
    this.seed = seed;
  }
  roll(): number {
    const { value, next } = random(this.seed);
    this.seed = next;
    return value;
  }
  below(n: number): number {
    return Math.min(n - 1, Math.floor(this.roll() * n));
  }
  shuffle<T>(list: readonly T[]): T[] {
    const all = [...list];
    for (let i = all.length - 1; i > 0; i--) {
      const j = this.below(i + 1);
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    return all;
  }
}

/** The true letter and the other one lie side by side: then it can only end up on one of them, and a push is hard to see. */
function layOut(dice: Dice, truth: string, lie: string, weak: number): string {
  const pair = dice.shuffle([truth[weak]!, lie[weak]!]);
  const needed = [...new Set(truth)].filter((c) => !pair.includes(c));
  const spare = dice.shuffle([...'ABCDEFGHIKLMNOPRSTUVWY'].filter((c) => !needed.includes(c) && !pair.includes(c)));
  const others = dice.shuffle([...needed, ...spare.slice(0, LETTERS - 2 - needed.length)]);
  const all = [...pair, ...others];
  const turn = dice.below(LETTERS);
  return [...all.slice(turn), ...all.slice(0, turn)].join('');
}

/** Few know the weak letter, and a bit more than half know each of the others, as evenly as it goes. */
function show(dice: Dice, circle: readonly Seat[], fakes: readonly Seat[], length: number, weak: number): boolean[][] {
  const shown = circle.map((seat) => Array.from({ length }, () => fakes.includes(seat)));
  const honest = circle.flatMap((seat, i) => (fakes.includes(seat) ? [] : [i]));
  const count = (i: number) => shown[i]!.filter(Boolean).length;
  const usual = Math.max(1, Math.round(honest.length * 0.55));
  for (const slot of [weak, ...dice.shuffle(Array.from({ length }, (_, n) => n).filter((n) => n !== weak))]) {
    const few = slot === weak ? Math.max(1, fakes.length) : usual;
    const next = dice.shuffle(honest).toSorted((a, b) => count(a) - count(b));
    for (const i of next.slice(0, few)) shown[i]![slot] = true;
  }
  return shown;
}

function deal(s: State, round: number): State {
  const dice = new Dice(s.seed);
  const circle = here(s);
  const asked = s.asked.length > QUESTIONS.length * 0.8 ? [] : s.asked;
  const left = QUESTIONS.flatMap((_, i) => (asked.includes(i) ? [] : [i]));
  const q = left[dice.below(left.length)]!;
  const { ask, answers } = QUESTIONS[q]!;
  const [truth, lie] = dice.roll() < 0.5 ? answers : [answers[1], answers[0]];
  const weak = [...truth].findIndex((c, i) => c !== lie[i]);

  const many = circle.length >= CROWD ? 2 : 1;
  const none = round > 0 && circle.length > FEWEST && dice.roll() < NOBODY;
  const fakes: Seat[] = [];
  while (!none && fakes.length < many) {
    // Whoever has been one already is less likely to be one again.
    const from = circle.filter((seat) => !fakes.includes(seat)).map((seat) => ({ seat, chance: 1 / (1 + 2 * s.people[seat]!.faked) }));
    let at = dice.roll() * from.reduce((sum, f) => sum + f.chance, 0);
    fakes.push((from.find((f) => (at -= f.chance) < 0) ?? from.at(-1)!).seat);
  }
  const word: Word = { ask, truth, lie, weak, letters: layOut(dice, truth, lie, weak), circle, fakes, shown: show(dice, circle, fakes, truth.length, weak), got: '', tape: [] };
  return step({
    ...s, phase: 'touch', round, word, asked: [...asked, q], seed: dice.seed, glide: START, held: null, off: null, votes: {}, claims: {}, gains: {}, fingers: nobody(null),
    calls: Object.fromEntries(circle.map((seat) => [seat, s.alone ? CALLS_ALONE : CALLS])),
    people: s.people.map((p, seat) => (p && fakes.includes(seat) ? { ...p, faked: p.faked + 1 } : p)),
  }, PATIENCE_MS);
}

// ---------- Turning over ----------

function step(s: State, ms: number | null): State {
  return { ...s, turn: s.turn + 1, since: s.now, ends: ms === null ? null : s.now + ms };
}

const look = (s: State): State => step({ ...s, phase: 'slide', glide: START, off: null, held: null, fingers: nobody(null), word: { ...s.word!, tape: [...s.word!.tape, []] } }, LETTER_MS);

function stamp(s: State, letter: number): State {
  const word = { ...s.word!, got: s.word!.got + s.word!.letters[letter]! };
  return step({ ...s, phase: 'stamp', word, off: null }, word.got.length < word.truth.length ? STAMP_MS : LAST_STAMP_MS);
}

/** One for a true word and two for naming a fake, or for saying there was none. A fake gets one for a wrong word, and two more for getting away with it. */
export function score(s: State): Points {
  const w = s.word!;
  const right = isRight(w);
  const named = accused(s);
  return Object.fromEntries(w.circle.map((seat) => {
    if (w.fakes.includes(seat)) return [seat, right ? 0 : named === seat ? 1 : 3];
    const vote = s.votes[seat];
    const caught = vote === undefined ? false : vote === null ? !w.fakes.length : w.fakes.includes(vote);
    return [seat, Number(right) + (caught ? 2 : 0)];
  }));
}

function turnOver(s: State): State {
  switch (s.phase) {
    case 'touch':
      return look(s);
    case 'slide':
      return stamp(s, nearest(s.glide.at, LETTERS));
    case 'stamp':
      if (s.word!.got.length < s.word!.truth.length) return look(s);
      return step({ ...s, phase: 'accuse', fingers: nobody(null) }, s.config.pace === 'off' ? null : ACCUSE_MS[s.config.pace]);
    case 'accuse': {
      const gains = score(s);
      return step({ ...s, phase: 'reveal', gains, people: s.people.map((p, seat) => p && { ...p, points: p.points + (gains[seat] ?? 0) }) }, REVEAL.over);
    }
    case 'reveal':
      if (s.round + 1 < roundsOf(s) && here(s).length >= FEWEST) return deal(s, s.round + 1);
      return step({ ...s, phase: 'end' }, null);
    default:
      return s;
  }
}

/** Lets the planchette slide from where it was until now. */
function slide(s: State, from: number): State {
  const seats = around(s);
  const fingers = seats.map((seat) => fingerOf(s, seat));
  const grips = seats.map((seat) => (isFake(s, seat) ? FEEL.grip : 1));
  let g = s.glide;
  const steps = Math.max(1, Math.round((s.now - from) / STEP_MS));
  for (let i = 0; i < steps && g.rest < FEEL.rest; i++) g = glide(g, fingers, LETTERS, (s.now - from) / steps / 1000, FEEL, grips);
  let word = s.word!;
  const tape = word.tape.at(-1)!;
  if (s.now - s.since >= tape.length * TAPE_MS) {
    const frame: Frame = { at: g.at, fingers: word.circle.map((seat) => (s.people[seat]?.gone === null ? fingerOf(s, seat) : null)) };
    word = { ...word, tape: [...word.tape.slice(0, -1), [...tape, frame]] };
  }
  const next = { ...s, glide: g, word };
  return g.rest >= FEEL.rest ? stamp(next, g.over!) : next;
}

function settle(s: State, from: number): State {
  if (s.phase === 'slide' && s.now > from) {
    const next = slide(s, from);
    if (next.phase !== 'slide') return next;
    s = next;
  }
  if (s.phase === 'touch') {
    const all = around(s).length > 0 && !waitingFor(s).length;
    const held = all ? (s.held ?? s.now) : null;
    s = { ...s, held };
    // Everybody gets to read what they were shown, however quick the fingers are.
    if (held !== null && s.now - held >= TOUCH_MS && s.now - s.since >= SOON_MS) return turnOver(s);
  }
  if (s.phase === 'accuse') {
    const lost = (seat: Seat) => {
      const gone = s.people[seat]?.gone;
      return gone === undefined || (gone !== null && s.now - gone > AWAY_MS);
    };
    if (here(s).length && waitingFor(s).every(lost)) return turnOver(s);
  }
  return s.ends !== null && s.now >= s.ends ? turnOver(s) : s;
}

const put = <T>(list: readonly T[], i: number, value: T): T[] => list.map((v, n) => (n === i ? value : v));

/** Time only goes by with a tick. Whatever else happens does so at the last one, a few milliseconds ago. */
export function reduce(before: State, event: Event, now: number): State {
  const s = event.k === 'tick' ? { ...before, now } : before;
  switch (event.k) {
    case 'join': {
      const old = s.people[event.seat];
      return { ...s, people: put(s.people, event.seat, { points: 0, faked: 0, ...old, name: event.name, gone: null }) };
    }
    case 'leave': {
      const person = s.people[event.seat];
      return person ? { ...s, people: put(s.people, event.seat, { ...person, gone: s.now }), fingers: put(s.fingers, event.seat, null) } : s;
    }
    case 'free':
      return { ...s, people: put(s.people, event.seat, null) };
    case 'config':
      return resting(s) ? { ...s, phase: 'idle', config: { ...s.config, ...event.change } } : s;
    case 'start': {
      if (!canStart(s)) return s;
      return deal({ ...s, seed: event.seed, alone: event.alone ?? false, people: s.people.map((p) => p && { ...p, points: 0, faked: 0 }) }, 0);
    }
    case 'finger':
      if ((s.phase !== 'slide' && s.phase !== 'touch') || !s.word!.circle.includes(event.seat)) return s;
      return { ...s, fingers: put(s.fingers, event.seat, { at: event.at, seen: s.now }) };
    case 'call': {
      const circle = s.word?.circle ?? [];
      if (s.phase !== 'slide' || !s.calls[event.seat] || event.on === event.seat || !circle.includes(event.on) || (s.off && s.now < s.off.until)) return s;
      return { ...s, off: { seat: event.on, by: event.seat, until: s.now + OFF_MS }, calls: { ...s.calls, [event.seat]: s.calls[event.seat]! - 1 } };
    }
    case 'vote': {
      const circle = s.word?.circle ?? [];
      if (s.phase !== 'accuse' || event.turn !== s.turn || !circle.includes(event.seat) || event.on === event.seat || (event.on !== null && !circle.includes(event.on))) return s;
      return settle({ ...s, votes: { ...s.votes, [event.seat]: event.on } }, s.now);
    }
    case 'claim':
      return s.phase === 'accuse' && s.word!.circle.includes(event.seat) ? { ...s, claims: { ...s.claims, [event.seat]: event.claim } } : s;
    case 'hurry':
      return turnOver(s);
    case 'stop':
      return { ...s, phase: 'idle', word: null, ends: null };
    case 'tick': {
      // Everything waits while the screen sleeps or every phone has dropped out.
      const gap = now - before.now;
      if (gap <= ASLEEP_MS && (resting(s) || here(s).length)) return settle(s, before.now);
      const off = s.off && { ...s.off, until: s.off.until + gap };
      return { ...s, off, since: s.since + gap, ends: s.ends && s.ends + gap, held: s.held && s.held + gap };
    }
  }
}
