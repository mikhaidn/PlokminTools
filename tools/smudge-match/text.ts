/** Everything there is to read that isn't shouted. Pure. */
import type { Happening } from './fight.ts';
import type { Match, Player } from './match.ts';

/** What the narrator says in the box at the top, while people look at the page. */
const OPENERS = ['Somebody had a plan.', 'It was quiet. Too quiet.', 'Everybody thinks the same thing.', 'Three seconds. No take-backs.', 'Nobody reads the small print.', 'They had been friends until now.'];
const LATER = ['Meanwhile…', 'The page was getting smaller.', 'Nobody learned anything.', 'And yet.', 'It got personal.', 'Less paper. Same grudge.', 'Surely this time.', 'The margins were closing in.'];
const LATE = ['There was hardly any page left.', 'This can’t go on.', 'Last stand, or close to it.'];
const LEVEL = 'One more page, because nobody can count.';

export function narrator(m: Pick<Match, 'beat' | 'round' | 'settings'>, seed: number): string {
  if (m.round > m.settings.rounds && !m.beat) return LEVEL;
  const from = m.beat === 0 ? OPENERS : m.beat < 4 ? LATER : LATE;
  return from[Math.abs(seed) % from.length]!;
}
export const pageText = (m: Pick<Match, 'round' | 'double' | 'settings' | 'layout'>): string =>
  `${m.round > m.settings.rounds ? 'Extra page' : m.settings.rounds > 1 ? `Page ${m.round} of ${m.settings.rounds}` : 'Page 1'} · ${m.layout.name}${m.double ? ' · counts double' : ''}`;

/** The line under a printed panel. */
export function caption(what: Happening, name: (seat: number) => string): string {
  switch (what.kind) {
    case 'hit':
      return `${name(what.by)} had a point.`;
    case 'block':
      return `${name(what.who)} did not move. ${name(what.by)} did.`;
    case 'clash':
      return `${name(what.by)} and ${name(what.who)} had the same idea.`;
    case 'slam':
      if (what.ghost) return `${name(what.by)}, from beyond the margin.`;
      return what.on.length > 1 ? `${name(what.by)} dropped in on ${what.on.length} people.` : what.on.length ? `${name(what.by)} dropped in on ${name(what.on[0]!)}.` : `${name(what.by)} landed. Nobody came.`;
    case 'close':
      return `${name(what.by)} nearly met ${name(what.who)}.`;
    case 'out':
      return what.walked ? `${name(what.who)} stuck to the plan.` : `${name(what.who)} left the page.`;
  }
}

export interface Award {
  seat: number;
  title: string;
  why: string;
}
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** In the order that they are handed out: each goes to whoever did it most, and everybody gets one at most. */
const AWARDS: readonly { title: string; of: (p: Player) => number; least: number; why: (n: number) => string }[] = [
  { title: 'Poltergeist', of: (p) => p.haunts, least: 1, why: (n) => `knocked somebody off ${times(n)}, while out` },
  { title: 'Eraser', of: (p) => p.kos, least: 2, why: (n) => `sent ${n} off the page` },
  { title: 'Stuck to the plan', of: (p) => p.walks, least: 1, why: (n) => `walked off the page ${times(n)}` },
  { title: 'Brick wall', of: (p) => p.blocks, least: 2, why: (n) => `stood firm ${times(n)}` },
  { title: 'Hard to read', of: (p) => p.close, least: 2, why: (n) => `was nearly hit ${times(n)}` },
  { title: 'Great minds', of: (p) => p.clashes, least: 2, why: (n) => `had somebody else’s idea ${times(n)}` },
  { title: 'Mostly smears', of: (p) => p.taken, least: 3, why: (n) => `was hit ${times(n)}` },
  { title: 'Heavy hand', of: (p) => p.hits, least: 2, why: (n) => `ran into ${n} people on purpose` },
  { title: 'Untouched', of: (p) => (p.taken ? 0 : 1), least: 1, why: () => 'was never hit' },
];
export function awards(players: readonly (Player | null)[], seats: readonly number[], winners: readonly number[] = []): Award[] {
  const given: Award[] = [];
  for (const { title, of, least, why } of AWARDS) {
    const open = seats.filter((s) => players[s] && !given.some((a) => a.seat === s));
    const best = open.reduce<number | null>((a, s) => (a === null || of(players[s]!) > of(players[a]!) ? s : a), null);
    if (best !== null && of(players[best]!) >= least) given.push({ seat: best, title, why: why(of(players[best]!)) });
  }
  for (const seat of seats) if (players[seat] && !given.some((a) => a.seat === seat)) given.push(winners.includes(seat) ? { seat, title: 'The last word', why: 'was still on the page' } : { seat, title: 'Was also there', why: 'every comic needs one' });
  return given.sort((a, b) => a.seat - b.seat);
}

export function listText(all: readonly string[]): string {
  return all.length < 2 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}
export const points = (n: number): string => `${n} ${n === 1 ? 'point' : 'points'}`;

/** What everybody is called who has no name of their own, by what they have on their head. */
export const CAST = ['Bandit', 'Topknot', 'Sprout', 'Bow', 'Majesty', 'Imp', 'Cap', 'Ace'] as const;
