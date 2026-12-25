/** Which of the lobby's games are played between turns, and how short. Pure. */
export interface Mini {
  /** Its folder under tools/. */
  slug: string;
  name: string;
  /** What it is about this time, in a few words. */
  how: string;
  options: Readonly<Record<string, string>>;
}

/** Everybody at once. */
export const TOGETHER: readonly Mini[] = [
  { slug: 'bowling', name: 'Bowling', how: 'Three frames, all at the same time. Highest score wins.', options: { frames: '3' } },
  { slug: 'shuriken', name: 'Shuriken', how: 'Thirty seconds. Most points wins.', options: { seconds: '30' } },
  { slug: 'fishing', name: 'Fishing', how: 'One minute. Most kilos wins.', options: { minutes: '1' } },
  { slug: 'topping-out', name: 'Topping Out', how: 'One stock each. The last one standing wins.', options: { stage: 'any', stocks: '1' } },
];
/** For two. */
export const DUELS: readonly Mini[] = [
  { slug: 'kendo', name: 'Kendo', how: 'First to two clean cuts.', options: {} },
  { slug: 'exit-pursued', name: 'Exit, Pursued', how: 'First to run out through their own exit.', options: { length: '3' } },
  { slug: 'return-machine', name: 'Tennis', how: 'Against the wall, first to seven.', options: { level: 'club' } },
];

export const miniBy = (slug: string): Mini | undefined => [...TOGETHER, ...DUELS].find((m) => m.slug === slug);
/** What can be played between turns by this many. */
export const minisFor = (players: number): readonly Mini[] => (players === 2 ? [...TOGETHER, ...DUELS] : TOGETHER);
