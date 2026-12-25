/** The games the lobby offers. A game appears here once it can be played in a frame (src/motion/lobby.ts). */
import bowling from './art/bowling.webp';
import crossed from './art/crossed-lines.webp';
import fishing from './art/fishing.webp';
import holdem from './art/holdem.webp';
import kendo from './art/kendo.webp';
import tennis from './art/return-machine.webp';
import shuriken from './art/shuriken.webp';

/** What a figure waiting for this game holds. */
export type Prop = 'racket' | 'sword' | 'ball' | 'cards' | 'pencil' | 'star' | 'rod';

export interface Game {
  /** Its folder under tools/. */
  slug: string;
  name: string;
  about: string;
  /** The fewest people it can be played with. */
  fewest: number;
  /** The most people who can play at once. */
  seats: number;
  /** What its link calls a phone, as in its `Phones` options. */
  hash: string;
  /** What the phone becomes: "pick up your racket". */
  thing: string;
  prop: Prop;
  art: string;
  /** Which part of the picture to keep when there is little room, from the top. */
  focus: string;
}

export const GAMES: readonly Game[] = [
  { slug: 'return-machine', name: 'Tennis', about: 'Your phone is a racket', fewest: 1, seats: 2, hash: 'racket', thing: 'racket', prop: 'racket', art: tennis, focus: '46%' },
  { slug: 'kendo', name: 'Kendo', about: 'Your phone is a sword', fewest: 1, seats: 2, hash: 'sword', thing: 'sword', prop: 'sword', art: kendo, focus: '40%' },
  { slug: 'bowling', name: 'Bowling', about: 'Your phone is the ball', fewest: 1, seats: 8, hash: 'ball', thing: 'bowling ball', prop: 'ball', art: bowling, focus: '64%' },
  { slug: 'shuriken', name: 'Shuriken', about: 'Your phone throws stars', fewest: 1, seats: 8, hash: 'star', thing: 'throwing star', prop: 'star', art: shuriken, focus: '40%' },
  { slug: 'fishing', name: 'Fishing', about: 'Your phone is a rod', fewest: 1, seats: 8, hash: 'rod', thing: 'fishing rod', prop: 'rod', art: fishing, focus: '70%' },
  { slug: 'crossed-lines', name: 'Crossed Lines', about: 'Draw it, guess it, pass it on', fewest: 2, seats: 8, hash: 'play', thing: 'pencil', prop: 'pencil', art: crossed, focus: '50%' },
  { slug: 'holdem', name: 'Hold’em', about: 'Your phone hides your cards', fewest: 2, seats: 8, hash: 'hand', thing: 'cards', prop: 'cards', art: holdem, focus: '62%' },
];

export const gameBy = (slug: string): Game => GAMES.find((g) => g.slug === slug) ?? GAMES[0]!;
