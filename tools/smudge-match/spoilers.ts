/**
 * For one: you have read ahead. Everybody else's next three seconds are there in pencil, and one stroke of yours has to
 * ruin all of it. The first three pages are for learning the three things a finger can do. Pure.
 */
import { type Feel } from './feel.ts';
import { fight, type Fighter, type Take } from './fight.ts';
import { LAYOUTS, room, tear, type Paper } from './paper.ts';
import { trace, type Stroke, type Track } from './pen.ts';
import { idea, strokeOf, type Idea, type Roll } from './rival.ts';

/** You. */
export const ME = 0;

export interface Spoiler {
  title: string;
  hint: string;
  paper: Paper;
  fighters: Fighter[];
  /** What the others are going to do. Nobody at yours. */
  tracks: (Track | null)[];
}

export function spoil(s: Spoiler, stroke: Stroke, feel: Feel): { take: Take; cleared: boolean } {
  const take = fight(s.fighters, s.tracks.map((t, i) => (i === ME ? trace(s.fighters[ME]!, stroke, s.paper, feel) : t)), s.fighters.map(() => null), s.paper, feel);
  return { take, cleared: take.after.every((f, i) => f.on === (i === ME)) };
}

const on = (x: number, y: number, hurt = 0): Fighter => ({ x, y, hurt, on: true });
function page(title: string, hint: string, by: number, fighters: Fighter[], ideas: readonly Idea[], feel: Feel): Spoiler {
  const paper = tear(LAYOUTS[0]!.panels, by);
  return { title, hint, paper, fighters, tracks: [null, ...ideas.map((what, i) => trace(fighters[i + 1]!, strokeOf(what, fighters[i + 1]!, feel), paper, feel))] };
}
/** Holds still for this many ticks, and then does nothing much. */
const plant = (x: number, y: number, ticks: number): Idea => [{ wait: ticks, brace: true, how: 'run', to: { x, y } }];

/** Each can only be done one way, more or less. */
export const LESSONS: readonly ((feel: Feel) => Spoiler)[] = [
  (feel) => page('Drag', 'You are the one in colour. Drag them through the other one, and off the page.', 2.5, [on(-4, 0), on(3.5, 0, 1)], [[]], feel),
  (feel) => page('Tap', 'This one digs in, and you would bounce off. Tap on them instead: you leap, and land on their head.', 2.5, [on(-5, 1), on(5, 0, 2)], [plant(5, 0, 180)], feel),
  (feel) => page('Hold', 'Here they come. Put your finger on yourself, hold still, and let them bounce off.', 2.5, [on(0, 0), on(-6, 0, 3)], [[{ wait: 45, how: 'run', to: { x: 6, y: 0 } }]], feel),
];

const TITLES = ['Read ahead', 'Everybody has a plan', 'Poor timing', 'The usual suspects', 'Nobody asked you', 'In medias res', 'Plot armour', 'A tight spot', 'They never learn', 'Domino', 'The long way round', 'Crowd scene', 'Loose ends', 'Cut to the chase'];
const HINTS = ['Their plans are in pencil. Ruin all of them with one stroke.', 'The clock starts when you touch the page. Look for as long as you like.', 'Nobody else knows what is coming. You do.', 'The dots are half a second apart.', 'A dashed ring is where somebody lands.'];

/** How many of the strokes that somebody might try would do it: few enough to be a puzzle, and enough to be fair. */
const SHARE = (level: number) => ({ least: 0.006, most: Math.max(0.035, 0.2 - level * 0.02) });
const TRIES = 240;

/** How many others there are, and how many strokes were tried for it. */
export const rivalsAt = (level: number): number => Math.min(4, 1 + Math.floor((level + 1) / 3));

/** Works one out, a bit at a time: it gives way after every few tries, so that nothing stands still meanwhile. */
export function* invent(level: number, feel: Feel, roll: Roll): Generator<void, Spoiler> {
  const rivals = rivalsAt(level);
  let best: { s: Spoiler; share: number } | null = null;
  for (let n = 0; ; n++) {
    const layout = LAYOUTS[level > 2 && roll() < 0.35 ? 4 : 0]!;
    const paper = tear(layout.panels, 2.1 + roll() * 1.5 - rivals * 0.25);
    const fighters: Fighter[] = [];
    while (fighters.length <= rivals) {
      const f = on(roll() * 20 - 10, roll() * 20 - 10, fighters.length ? 1.5 + Math.floor(roll() * 2) : 0);
      if (room(paper, f.x, f.y) > 1.1 && fighters.every((g) => Math.hypot(g.x - f.x, g.y - f.y) > 4)) fighters.push(f);
    }
    const tracks = fighters.map((f, i) => (i === ME ? null : trace(f, strokeOf(idea(i, fighters, paper, feel, roll), f, feel), paper, feel)));
    const s: Spoiler = { title: TITLES[Math.floor(roll() * TITLES.length)]!, hint: HINTS[(level - 1) % HINTS.length]!, paper, fighters, tracks };
    // Standing by must not be enough.
    if (spoil(s, [], feel).cleared) continue;
    let does = 0;
    for (let i = 0; i < TRIES; i++) {
      if (spoil(s, strokeOf(idea(ME, fighters, paper, feel, roll), fighters[ME]!, feel), feel).cleared) does++;
      if (i % 8 === 7) yield;
    }
    const share = does / TRIES;
    const { least, most } = SHARE(level);
    if (share >= least && share <= most) return s;
    // Rather too easy than never done.
    if (share > 0 && (!best || Math.abs(share - most) < Math.abs(best.share - most))) best = { s, share };
    if (n > 40 && best) return best.s;
  }
}
