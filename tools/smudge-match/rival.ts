/**
 * Computer players. They see what everybody sees, guess what the others might draw, try a handful of ideas against
 * those guesses, and draw the best one. Better ones have more ideas and guess more often. They never know more than that. Pure.
 */
import { ticksOf, type Feel } from './feel.ts';
import { fight, type Fighter, type Take, type Thump } from './fight.ts';
import { HALF, keepAnywhere, middle, panelAt, room, type Paper, type Spot } from './paper.ts';
import { trace, type Finger, type Stroke, type Track } from './pen.ts';

export type Roll = () => number;
export const SKILLS = ['easy', 'normal', 'hard'] as const;
export type Skill = (typeof SKILLS)[number];
/** How many ideas, and how many guesses at what everybody else does to try each against. */
const EFFORT: Readonly<Record<Skill, { ideas: number; guesses: number; shake: number }>> = {
  easy: { ideas: 2, guesses: 1, shake: 1.5 },
  normal: { ideas: 9, guesses: 3, shake: 0.7 },
  hard: { ideas: 30, guesses: 7, shake: 0.2 },
};

/** One thing to do: after waiting, run or leap to somewhere. */
export interface Move {
  wait: number;
  /** With the finger on the fighter meanwhile. */
  brace?: boolean;
  how: 'run' | 'leap';
  to: Spot;
}
export type Idea = readonly Move[];

const between = (roll: Roll, lo: number, hi: number) => lo + (hi - lo) * roll();

/** What a finger would do to have them do that. */
export function strokeOf(idea: Idea, start: Spot, feel: Feel): Stroke {
  const stroke: Finger[] = [];
  let at = start;
  for (const { wait, brace, how, to } of idea) {
    const held: Finger = brace ? at : null;
    for (let i = 0; i < wait; i++) stroke.push(held);
    const far = Math.hypot(to.x - at.x, to.y - at.y);
    if (how === 'leap') {
      // Up first, or it would be a drag.
      stroke.push(null, to);
      for (let i = 0; i < (feel.leapTime + far * 0.016 + feel.landing) * 60; i++) stroke.push(to);
    } else {
      const ticks = Math.max(1, Math.ceil((far / feel.speed) * 60));
      for (let i = 1; i <= ticks; i++) stroke.push({ x: at.x + ((to.x - at.x) * i) / ticks, y: at.y + ((to.y - at.y) * i) / ticks });
    }
    at = to;
  }
  return stroke.slice(0, ticksOf(feel));
}

/** Something that somebody might well do. */
export function idea(me: number, fighters: readonly Fighter[], paper: Paper, feel: Feel, roll: Roll): Idea {
  const self = fighters[me]!;
  const others = fighters.filter((f, i) => i !== me && f.on);
  const ticks = ticksOf(feel);
  const moves: Move[] = [];
  const spare = (share: number) => Math.round(roll() < 0.35 ? 0 : roll() * ticks * share);
  let at: Spot = self;
  const go = (wait: number, how: Move['how'], x: number, y: number) => {
    const to = keepAnywhere(paper, x, y, 0.5);
    moves.push({ wait, brace: wait > 8 && roll() < 0.6, how, to });
    at = to;
  };
  const count = roll() < 0.45 ? 1 : roll() < 0.75 ? 2 : 3;
  for (let n = 0; n < count; n++) {
    const target = others[Math.floor(roll() * others.length)];
    const wait = spare(n ? 0.35 : 0.7);
    const kind = roll();
    if (!target || kind < 0.18) {
      // Out of the way, or to the middle, where there is most room.
      const home = middle(paper[panelAt(paper, at.x, at.y)]!);
      const share = roll();
      go(wait, roll() < 0.3 ? 'leap' : 'run', home.x * share + between(roll, -HALF, HALF) * (1 - share), home.y * share + between(roll, -HALF, HALF) * (1 - share));
      continue;
    }
    // At somebody, or at where they may have gone by then, and often on through them.
    const lead = roll() < 0.5 ? 0 : between(roll, 0, 5);
    const a = roll() * Math.PI * 2;
    const [x, y] = [target.x + lead * Math.cos(a), target.y + lead * Math.sin(a)];
    if (kind < 0.45 || panelAt(paper, x, y) !== panelAt(paper, at.x, at.y)) go(wait, 'leap', x, y);
    else {
      const far = Math.hypot(x - at.x, y - at.y) || 1;
      const past = between(roll, 0, 4);
      go(wait, 'run', x + ((x - at.x) / far) * past, y + ((y - at.y) / far) * past);
    }
  }
  return moves;
}

/** How much somebody would like this to happen. */
export function worth(take: Take, me: number, paper: Paper): number {
  const after = take.after[me]!;
  let sum = after.on ? Math.min(3, room(paper, after.x, after.y)) * 0.12 - after.hurt * 0.15 : -2.2;
  // Nobody wants to have drawn something that nobody will remember.
  if (!take.happenings.some((h) => (h.kind === 'hit' || h.kind === 'clash' || h.kind === 'block') && (h.by === me || h.who === me))) sum -= 0.15;
  for (const h of take.happenings) {
    if (h.kind === 'out' && h.by === me) sum += 1;
    if (h.kind === 'hit' && h.by === me && !h.bowled) sum += 0.25;
    if (h.kind === 'slam' && h.by === me) sum += 0.2 * h.on.length;
  }
  return sum;
}

export function plan(me: number, fighters: readonly Fighter[], paper: Paper, feel: Feel, skill: Skill, roll: Roll): { idea: Idea; stroke: Stroke } {
  const { ideas, guesses, shake } = EFFORT[skill];
  const draw = (who: number): { idea: Idea; stroke: Stroke; track: Track } => {
    const what = idea(who, fighters, paper, feel, roll);
    const stroke = strokeOf(what, fighters[who]!, feel);
    return { idea: what, stroke, track: trace(fighters[who]!, stroke, paper, feel) };
  };
  const nobody = fighters.map(() => null);
  const guessed = Array.from({ length: guesses }, () => fighters.map((f, i) => (f.on && i !== me ? draw(i).track : null)));
  let best = draw(me);
  let most = -Infinity;
  for (let n = 0; n < ideas; n++) {
    const mine = n ? draw(me) : best;
    let sum = 0;
    for (const others of guessed) sum += worth(fight(fighters, others.map((t, i) => (i === me ? mine.track : t)), nobody, paper, feel), me, paper);
    const score = sum / guesses + between(roll, -shake, shake);
    if (score > most) [best, most] = [mine, score];
  }
  return { idea: best.idea, stroke: best.stroke };
}

/** Where somebody who is out thumps the page: on somebody near an edge, more or less when they get there. */
export function thump(fighters: readonly Fighter[], paper: Paper, feel: Feel, roll: Roll): Thump | null {
  const on = fighters.filter((f) => f.on);
  if (!on.length) return null;
  const f = on.reduce((a, b) => (room(paper, a.x, a.y) + roll() * 2 < room(paper, b.x, b.y) + roll() * 2 ? a : b));
  return { ...keepAnywhere(paper, f.x + between(roll, -2.5, 2.5), f.y + between(roll, -2.5, 2.5), 0), tick: Math.round(between(roll, 0.05, 0.9) * ticksOf(feel)) };
}
