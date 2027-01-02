/** The games the lobby offers. A game appears here once it can be played in a frame (src/motion/lobby.ts). */
import bare from './art/bare-hands.webp';
import bowling from './art/bowling.webp';
import cards from './art/cards.webp';
import chess from './art/chess.webp';
import crossed from './art/crossed-lines.webp';
import deadLetter from './art/dead-letter.webp';
import drawing from './art/drawing.webp';
import exit from './art/exit-pursued.webp';
import fetch from './art/fetch.webp';
import fishing from './art/fishing.webp';
import freecell from './art/freecell.webp';
import holdEverything from './art/hold-everything.webp';
import holdem from './art/holdem.webp';
import jigsaw from './art/jigsaw.webp';
import kendo from './art/kendo.webp';
import lamplighters from './art/lamplighters.webp';
import longGone from './art/long-gone.webp';
import meltdown from './art/meltdown.webp';
import golf from './art/mini-golf.webp';
import nightFreight from './art/night-freight.webp';
import paperweight from './art/paperweight.webp';
import tennis from './art/return-machine.webp';
import monty from './art/six-ball-monty.webp';
import shuriken from './art/shuriken.webp';
import smudge from './art/smudge-match.webp';
import topping from './art/topping-out.webp';
import windfall from './art/windfall.webp';

/** What a figure waiting for this game holds. */
export type Prop = 'racket' | 'sword' | 'ball' | 'cards' | 'pencil' | 'star' | 'rod' | 'putter' | 'spanner' | 'piece' | 'foil' | 'lamp' | 'rack' | 'apple' | 'bat' | 'disc' | 'hands' | 'hammer' | 'knight' | 'letter' | 'whistle';

/** Something the host can choose about a game. The game gets it in `play`. */
export interface Option {
  id: string;
  name: string;
  values: readonly { value: string; name: string }[];
  /** What it is until somebody chooses. */
  usual: string;
  /** Only matters to somebody playing alone. */
  alone?: true;
  /** Only matters with somebody to play with. */
  company?: true;
  /** Can't be chosen with more people than this. */
  most?: number;
}

/** For a game that is better with more people: how many the computer plays for, and how well. */
export const COMS: Option = {
  id: 'coms', name: 'Computer players',
  // On its own it is for somebody alone, and otherwise there are none. There are never more than there is room for, so the last one fills every place.
  values: [{ value: 'auto', name: 'Auto' }, ...[0, 1, 2, 3, 4].map((n) => ({ value: String(n), name: String(n) })), { value: '7', name: 'Fill' }],
  usual: 'auto',
};
/** As many keep somebody company who is alone. */
export const COMPANY = 3;
export const SKILL: Option = { id: 'skill', name: 'They play', values: [{ value: 'easy', name: 'Easy' }, { value: 'normal', name: 'Normal' }, { value: 'hard', name: 'Hard' }], usual: 'normal' };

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
  /** Somebody who comes in during the game can play at once. Of the others, only the ones that haven't started yet take them. */
  latecomers?: true;
  /** Whoever isn't playing has it on their own phone too, in a seat after the players'. The game tells them apart by what `play` said, and gets no moves from them that count. */
  watchable?: true;
  /** Everybody wins or nobody does. This is what they did: "solved it". */
  together?: string;
  /** Can't be played with a gamepad at the big screen: there is something to hide, or to draw. */
  phoneOnly?: true;
  /** Set like this, nobody holds anything, so it doesn't wait for people to pick up their phones. */
  handsFree?: Readonly<Record<string, string>>;
  /** For a game that can be played like that: what people do, in a sentence. */
  moves?: string;
  /** What it is then, if `about` is about phones. */
  aboutHands?: string;
  /** Says a score as it is reported to the lobby: "12 points". */
  scoreText?(score: number): string;
  /** Shares a poster with the others of its kind (KINDS). One that is played hands-free unless somebody changes that is of the kind "camera" by itself. */
  kind?: string;
  /** Not offered for now, here or in Bare Hands. Say so in src/tools.ts too. */
  retired?: true;
  options: readonly Option[];
  /** Anything else the host can do while it is played. The game gets the id in `action`. */
  actions?: readonly { id: string; name: string }[];
}

/** What hangs in the lobby: one game, or several of a kind. People vote for a poster, and the host chooses the game on it. */
export interface Poster extends Pick<Game, 'slug' | 'name' | 'about' | 'prop' | 'art' | 'focus'> {
  games: readonly Game[];
  /** Which of its games, when there are several. */
  which?: Option;
}

/** One poster for all games with this slug as their `kind`. */
const KINDS: readonly Pick<Game, 'slug' | 'name' | 'prop' | 'art' | 'focus'>[] = [
  { slug: 'drawing', name: 'Drawing', prop: 'pencil', art: drawing, focus: '50%' },
  { slug: 'cards', name: 'Cards', prop: 'cards', art: cards, focus: '50%' },
  { slug: 'camera', name: 'Bare Hands', prop: 'hands', art: bare, focus: '42%' },
];
const kindOf = (game: Game): string | undefined => game.kind ?? (handsFree(game, 1) ? 'camera' : undefined);

const underPar = (n: number): string => (n ? `${Math.abs(n)} ${n > 0 ? 'under' : 'over'} par` : 'On par');
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** For games where people answer what they see. The game's page runs its `check-delay`. */
const DELAY = { id: 'delay', name: 'Check the TV’s delay' };

const ALL: readonly Game[] = [
  {
    slug: 'return-machine', name: 'Tennis', about: 'Your phone is a racket', fewest: 1, seats: 2, hash: 'racket', thing: 'racket', prop: 'racket', art: tennis, focus: '46%',
    options: [
      { id: 'mode', name: 'On your own', values: [{ value: 'return', name: 'Serves' }, { value: 'practice', name: 'Wall practice' }, { value: 'wall', name: 'Three lives' }], usual: 'return', alone: true },
      { id: 'level', name: 'Speed', values: [{ value: 'rally', name: 'Rally' }, { value: 'club', name: 'Club' }, { value: 'tour', name: 'Tour' }], usual: 'rally' },
    ],
    actions: [DELAY],
  },
  {
    slug: 'kendo', name: 'Kendo', about: 'Your phone is a sword', fewest: 1, seats: 2, hash: 'sword', thing: 'sword', prop: 'sword', art: kendo, focus: '40%',
    options: [
      { id: 'mode', name: 'On your own', values: [{ value: 'practice', name: 'Sparring' }, { value: 'slice', name: 'Quick cuts' }], usual: 'practice', alone: true },
      { id: 'level', name: 'Level', values: [{ value: 'calm', name: 'Calm' }, { value: 'keen', name: 'Keen' }, { value: 'fierce', name: 'Fierce' }], usual: 'calm', alone: true },
    ],
    actions: [DELAY],
  },
  {
    slug: 'bowling', name: 'Bowling', about: 'Your phone is the ball', fewest: 1, seats: 8, hash: 'ball', thing: 'bowling ball', prop: 'ball', art: bowling, focus: '64%',
    options: [
      { id: 'frames', name: 'Frames', values: [{ value: '3', name: '3' }, { value: '5', name: '5' }, { value: '10', name: '10' }], usual: '3' },
      { id: 'style', name: 'Style', values: [{ value: 'normal', name: 'Normal' }, { value: 'anime', name: 'Anime (has flashes)' }], usual: 'normal' },
    ],
  },
  {
    slug: 'mini-golf', name: 'Mini Golf', about: 'Your phone is a putter', fewest: 1, seats: 8, hash: 'putter', thing: 'putter', prop: 'putter', art: golf, focus: '36%',
    options: [
      { id: 'by', name: 'Putters', values: [{ value: 'phones', name: 'Phones' }, { value: 'camera', name: 'Bare hands, by camera' }], usual: 'phones', most: 2 },
      { id: 'holes', name: 'Holes', values: [{ value: '3', name: '3' }, { value: '6', name: '6' }, { value: '9', name: '9' }], usual: '3' },
      { id: 'mode', name: 'Play', values: [{ value: 'turns', name: 'In turns' }, { value: 'together', name: 'All at once' }], usual: 'turns', company: true },
    ],
    handsFree: { by: 'camera' }, moves: 'Put your hands together like on a putter. Lean to aim, and swing back and through.', aboutHands: 'Putt without a putter',
    // It counts putts under par, so that more is better.
    scoreText: underPar,
    actions: [{ id: 'skip', name: 'Pick up for a slow player' }, DELAY],
  },
  {
    slug: 'shuriken', name: 'Shuriken', about: 'Your phone throws stars', fewest: 1, seats: 8, latecomers: true, hash: 'star', thing: 'throwing star', prop: 'star', art: shuriken, focus: '40%',
    options: [{ id: 'seconds', name: 'Seconds', values: [{ value: '30', name: '30' }, { value: '60', name: '60' }, { value: '90', name: '90' }], usual: '60' }],
    actions: [DELAY],
  },
  {
    slug: 'fishing', name: 'Fishing', about: 'Your phone is a rod', fewest: 1, seats: 8, latecomers: true, hash: 'rod', thing: 'fishing rod', prop: 'rod', art: fishing, focus: '70%',
    options: [{ id: 'minutes', name: 'Minutes', values: [{ value: '1', name: '1' }, { value: '2', name: '2' }, { value: '3', name: '3' }], usual: '2' }],
  },
  {
    slug: 'windfall', phoneOnly: true, name: 'Windfall', about: 'Your hands are blades, by camera', fewest: 1, seats: 2, hash: 'blade', thing: 'blades', prop: 'apple', art: windfall, focus: '40%',
    options: [
      { id: 'by', name: 'Blades', values: [{ value: 'camera', name: 'Hands, by camera' }, { value: 'fingers', name: 'Swipe on phones' }], usual: 'camera' },
      { id: 'seconds', name: 'Seconds', values: [{ value: '30', name: '30' }, { value: '60', name: '60' }, { value: '90', name: '90' }], usual: '60' },
    ],
    handsFree: { by: 'camera' }, moves: 'Swipe your hands through the fruit. Leave the wasps alone.', scoreText: (n) => plural(n, 'point'),
    actions: [{ id: 'camera', name: 'Check the camera' }],
  },
  {
    slug: 'long-gone', name: 'Long Gone', about: 'Hit it into the corn, by camera', fewest: 1, seats: 2, hash: 'bat', thing: 'bat', prop: 'bat', art: longGone, focus: '45%',
    options: [
      { id: 'by', name: 'Bats', values: [{ value: 'camera', name: 'Bare hands, by camera' }, { value: 'phones', name: 'Phones' }], usual: 'camera' },
      { id: 'versus', name: 'With two', values: [{ value: 'side', name: 'Side by side' }, { value: 'duel', name: 'Pitch to each other' }], usual: 'side', company: true },
      { id: 'level', name: 'Pitching', values: [{ value: 'rookie', name: 'Rookie' }, { value: 'regular', name: 'Regular' }, { value: 'star', name: 'Star' }], usual: 'rookie' },
      { id: 'pitches', name: 'Pitches', values: [{ value: '10', name: '10' }, { value: '15', name: '15' }, { value: '20', name: '20' }], usual: '10' },
    ],
    // A tie goes to whoever hit it furthest, which is in the score as a fraction.
    handsFree: { by: 'camera' }, moves: 'Hold a bat that isn’t there, and swing when the ball arrives.', scoreText: (n) => plural(Math.floor(n), 'run'),
    actions: [{ id: 'camera', name: 'Check the camera' }],
  },
  {
    slug: 'fetch', retired: true, name: 'Fetch', about: 'Frisbee golf with a dog, by camera', fewest: 1, seats: 2, hash: 'disc', thing: 'disc', prop: 'disc', art: fetch, focus: '60%',
    options: [
      { id: 'by', name: 'Discs', values: [{ value: 'camera', name: 'Bare hands, by camera' }, { value: 'phones', name: 'Phones' }], usual: 'camera' },
      { id: 'holes', name: 'Holes', values: [{ value: '3', name: '3' }, { value: '6', name: '6' }, { value: '9', name: '9' }, { value: 'practice', name: 'Practice' }], usual: '3' },
    ],
    handsFree: { by: 'camera' }, moves: 'Close your hand on a disc. Lean to aim, draw your arm back, and whip it across.',
    // It counts throws under par, so that more is better.
    scoreText: underPar,
    actions: [{ id: 'skip', name: 'Go on to the next hole' }, { id: 'camera', name: 'Check the camera' }],
  },
  {
    slug: 'topping-out', name: 'Topping Out', about: 'Knock them off the slab', fewest: 1, seats: 8, hash: 'pad', thing: 'controller', prop: 'spanner', art: topping, focus: '54%',
    options: [
      { id: 'mode', name: 'On your own', values: [{ value: 'practice', name: 'Sandbag' }, { value: 'targets', name: 'Target test' }], usual: 'practice', alone: true },
      { id: 'stage', name: 'Stage', values: [{ value: 'slab', name: 'Slab' }, { value: 'span', name: 'Span' }, { value: 'lifts', name: 'Lifts' }, { value: 'any', name: 'Random' }], usual: 'slab' },
      { id: 'stocks', name: 'Stocks', values: [{ value: '1', name: '1' }, { value: '3', name: '3' }], usual: '3' },
    ], actions: [DELAY],
  },
  {
    slug: 'exit-pursued', name: 'Exit, Pursued', about: 'Fence your way to the exit', fewest: 1, seats: 2, hash: 'foil', thing: 'sword', prop: 'foil', art: exit, focus: '62%',
    options: [
      { id: 'length', name: 'Sets', values: [{ value: '3', name: '3' }, { value: '5', name: '5' }, { value: '7', name: '7' }], usual: '5' },
      { id: 'level', name: 'Understudy', values: [{ value: 'calm', name: 'Calm' }, { value: 'keen', name: 'Keen' }, { value: 'fierce', name: 'Fierce' }], usual: 'calm', alone: true },
    ],
    actions: [DELAY],
  },
  {
    slug: 'paperweight', phoneOnly: true, kind: 'drawing', name: 'Paperweight', about: 'Draw a fighter, judge the rest', fewest: 3, seats: 8, latecomers: true, hash: 'draw', thing: 'pencil', prop: 'pencil', art: paperweight, focus: '58%',
    options: [
      { id: 'titles', name: 'Titles', values: [{ value: 'write', name: 'Your own' }, { value: 'deal', name: 'Dealt' }], usual: 'write' },
      { id: 'pace', name: 'Clock', values: [{ value: 'quick', name: 'Quick' }, { value: 'normal', name: 'Normal' }, { value: 'slow', name: 'Slow' }, { value: 'off', name: 'Off' }], usual: 'normal' },
    ],
    actions: [{ id: 'hurry', name: 'Don’t wait any longer' }],
  },
  {
    slug: 'crossed-lines', phoneOnly: true, kind: 'drawing', name: 'Crossed Lines', about: 'Draw it, guess it, pass it on', fewest: 2, seats: 8, hash: 'play', thing: 'pencil', prop: 'pencil', art: crossed, focus: '50%',
    options: [
      { id: 'first', name: 'First words', values: [{ value: 'write', name: 'Your own' }, { value: 'deal', name: 'Dealt' }], usual: 'write' },
      { id: 'pace', name: 'Clock', values: [{ value: 'quick', name: 'Quick' }, { value: 'normal', name: 'Normal' }, { value: 'slow', name: 'Slow' }, { value: 'off', name: 'Off' }], usual: 'normal' },
    ],
    actions: [{ id: 'hurry', name: 'Don’t wait any longer' }],
  },
  {
    slug: 'six-ball-monty', name: '6 Ball Monty', about: 'Six in a shape, and it’s their problem', fewest: 1, seats: 8, hash: 'table', thing: 'table', prop: 'rack', art: monty, focus: '52%',
    options: [
      { id: 'mode', name: 'On your own', values: [{ value: 'monty', name: 'Against Monty' }, { value: 'practice', name: 'Practice' }], usual: 'monty', alone: true },
      { id: 'level', name: 'Monty', values: [{ value: 'calm', name: 'Calm' }, { value: 'keen', name: 'Keen' }, { value: 'fierce', name: 'Fierce' }], usual: 'calm', alone: true },
      { id: 'pace', name: 'Speed', values: [{ value: 'easy', name: 'Easy' }, { value: 'normal', name: 'Normal' }, { value: 'quick', name: 'Quick' }], usual: 'normal' },
    ],
  },
  {
    slug: 'jigsaw', name: 'Jigsaw', about: 'One puzzle, all of you', fewest: 1, seats: 8, latecomers: true, hash: 'piece', thing: 'pieces', prop: 'piece', art: jigsaw, focus: '20%',
    together: 'solved it',
    options: [
      { id: 'pieces', name: 'Pieces', values: [{ value: '24', name: '24' }, { value: '48', name: '48' }, { value: '96', name: '96' }], usual: '48' },
      { id: 'picture', name: 'Picture', values: [{ value: 'any', name: 'Any' }, { value: 'harbour', name: 'Harbour' }, { value: 'reef', name: 'Reef' }, { value: 'balloons', name: 'Sky' }], usual: 'any' },
      { id: 'guide', name: 'On the board', values: [{ value: 'on', name: 'Faint picture' }, { value: 'off', name: 'Nothing' }], usual: 'on' },
    ],
    actions: [{ id: 'tidy', name: 'Lay loose pieces side by side' }],
  },
  {
    slug: 'meltdown', name: 'Meltdown', about: 'Hammer your snowman up to the cold', fewest: 1, seats: 8, latecomers: true, hash: 'hammer', thing: 'hammer', prop: 'hammer', art: meltdown, focus: '50%',
    options: [
      { id: 'mountain', name: 'Mountain', values: [{ value: 'nursery', name: 'Nursery (easy)' }, { value: 'timber', name: 'Timber (medium)' }, { value: 'peak', name: 'Peak (hard)' }], usual: 'nursery' },
      { id: 'minutes', name: 'Minutes', values: [{ value: '3', name: '3' }, { value: '5', name: '5' }, { value: '10', name: '10' }, { value: '20', name: '20' }], usual: '5' },
    ],
  },
  {
    slug: 'night-freight', name: 'Night Freight', about: 'Fly the last train through the night', fewest: 1, seats: 4, latecomers: true, hash: 'engine', thing: 'engine', prop: 'whistle', art: nightFreight, focus: '45%',
    together: 'delivered everything',
    options: [
      { id: 'level', name: 'Timetable', values: [{ value: 'milk', name: 'Milk run (easy)' }, { value: 'mail', name: 'Night mail (medium)' }, { value: 'redeye', name: 'Red-eye (hard)' }], usual: 'milk' },
      { id: 'from', name: 'From', values: [{ value: '1', name: 'Yard' }, { value: '2', name: 'Orchard' }, { value: '3', name: 'Tidewater' }, { value: '4', name: 'Main Line' }], usual: '1' },
    ],
  },
  {
    slug: 'smudge-match', phoneOnly: true, name: 'Smudge Match', about: 'Everybody draws, then all of it happens', fewest: 2, seats: 8, latecomers: true, hash: 'thumb', thing: 'pencil', prop: 'pencil', art: smudge, focus: '56%',
    options: [{ id: 'pages', name: 'Pages', values: [{ value: '1', name: '1' }, { value: '3', name: '3' }, { value: '5', name: '5' }, { value: '7', name: '7' }], usual: '3' }, COMS, SKILL],
  },
  {
    slug: 'chess', name: 'Chess', about: 'Two play, everybody watches', fewest: 2, seats: 2, watchable: true, hash: 'chess', thing: 'pieces', prop: 'knight', art: chess, focus: '42%',
    options: [
      { id: 'minutes', name: 'Minutes each', values: [{ value: 'off', name: 'No clock' }, { value: '3', name: '3' }, { value: '5', name: '5' }, { value: '10', name: '10' }, { value: '20', name: '20' }], usual: 'off' },
      { id: 'white', name: 'White', values: [{ value: 'any', name: 'Random' }, { value: 'first', name: 'Player 1' }, { value: 'second', name: 'Player 2' }], usual: 'any' },
    ],
  },
  {
    slug: 'holdem', phoneOnly: true, kind: 'cards', name: 'Hold’em', about: 'Your phone hides your cards', fewest: 2, seats: 8, latecomers: true, hash: 'hand', thing: 'cards', prop: 'cards', art: holdem, focus: '62%',
    options: [{ id: 'stack', name: 'Chips each', values: [{ value: '500', name: '500' }, { value: '1000', name: '1,000' }, { value: '2000', name: '2,000' }], usual: '500' }],
    actions: [{ id: 'skip', name: 'Skip a slow player' }],
  },
  {
    slug: 'freecell', phoneOnly: true, kind: 'cards', name: 'FreeCell', about: 'One table, solved together', fewest: 1, seats: 8, latecomers: true, hash: 'cards', thing: 'cards', prop: 'cards', art: freecell, focus: '66%',
    together: 'solved it', options: [],
  },
  {
    slug: 'lamplighters', name: 'Lamplighters', about: 'A board game around the others', fewest: 2, seats: 8, latecomers: true, hash: 'lamp', thing: 'matches', prop: 'lamp', art: lamplighters, focus: '40%',
    options: [{ id: 'rounds', name: 'Rounds', values: [{ value: '4', name: '4' }, { value: '6', name: '6' }, { value: '8', name: '8' }], usual: '6' }, COMS, SKILL],
  },
  {
    slug: 'dead-letter', phoneOnly: true, name: 'Dead Letter', about: 'Everybody has a finger on it. Who’s pushing?', fewest: 3, seats: 8, latecomers: true, hash: 'sitter', thing: 'letters', prop: 'letter', art: deadLetter, focus: '42%',
    options: [
      { id: 'rounds', name: 'Words', values: [{ value: '3', name: '3' }, { value: '5', name: '5' }, { value: '7', name: '7' }], usual: '5' },
      { id: 'pace', name: 'To argue', values: [{ value: 'quick', name: '25 seconds' }, { value: 'normal', name: '50 seconds' }, { value: 'off', name: 'No clock' }], usual: 'normal' },
      COMS, SKILL,
    ],
    actions: [{ id: 'hurry', name: 'Don’t wait any longer' }],
  },
  {
    slug: 'hold-everything', phoneOnly: true, name: 'Hold Everything', about: 'One line each, and it has to hold', fewest: 1, seats: 8, latecomers: true, hash: 'line', thing: 'pen', prop: 'pencil', art: holdEverything, focus: '50%',
    together: 'held everything',
    options: [{ id: 'trouble', name: 'Trouble', values: [{ value: 'gentle', name: 'Gentle' }, { value: 'usual', name: 'Usual' }, { value: 'rough', name: 'Rough' }], usual: 'usual' }],
    actions: [{ id: 'hurry', name: 'Don’t wait any longer' }],
  },
];

export const GAMES: readonly Game[] = ALL.filter((g) => !g.retired);

/** In the order of the games. A kind hangs where its first game is. */
export const POSTERS: readonly Poster[] = GAMES.flatMap((game, i): Poster[] => {
  const kind = KINDS.find((k) => k.slug === kindOf(game));
  if (!kind) return [{ ...game, games: [game] }];
  if (GAMES.findIndex((g) => kindOf(g) === kind.slug) < i) return [];
  const games = GAMES.filter((g) => kindOf(g) === kind.slug);
  return [{ ...kind, about: games.map((g) => g.name).join(', '), games, which: { id: 'game', name: 'Game', values: games.map((g) => ({ value: g.slug, name: g.name })), usual: game.slug } }];
});

/** By its own slug, or by a game that is on it. */
export const posterBy = (slug: string): Poster | undefined => POSTERS.find((p) => p.slug === slug || p.games.some((g) => g.slug === slug));
export const posterSlug = (slug: string): string => posterBy(slug)?.slug ?? slug;

/** What goes for every game is kept under this, where a game's own options are under its slug. */
export const ANY_GAME = 'any-game';
export const SOUND: Option = { id: 'sound', name: 'TV sound', values: [{ value: 'off', name: 'Off' }, { value: 'quiet', name: 'Quiet' }, { value: 'medium', name: 'Medium' }, { value: 'loud', name: 'Loud' }], usual: 'loud' };
export const MUSIC: Option = { id: 'music', name: 'Music', values: [{ value: 'on', name: 'On' }, { value: 'off', name: 'Off' }], usual: 'on' };
/** Ears hear steps like these as even. */
export const LOUDNESS: Readonly<Record<string, number>> = { off: 0, quiet: 0.2, medium: 0.5, loud: 1 };

/** An option of a game, or which game of a poster, or one that goes for every game. */
export function optionOf(slug: string, id: string): Option | undefined {
  if (slug === ANY_GAME) return [SOUND, MUSIC].find((o) => o.id === id);
  const which = POSTERS.find((p) => p.slug === slug)?.which;
  return which?.id === id ? which : GAMES.find((g) => g.slug === slug)?.options.find((o) => o.id === id);
}

export const gameBy = (slug: string): Game => GAMES.find((g) => g.slug === slug) ?? GAMES[0]!;

/** What the host can choose for a game with this many players, and what it is set to. */
export function settingsFor(game: Game, players: number, chosen: Readonly<Record<string, string>> = {}): { option: Option; value: string }[] {
  return game.options.filter((o) => (players < 2 ? !o.company : !o.alone) && players <= (o.most ?? Infinity)).map((option) => ({ option, value: option.values.some((v) => v.value === chosen[option.id]) ? chosen[option.id]! : option.usual }));
}

/** Whether this many people play it without holding anything, as it is set. */
export function handsFree(game: Game, players: number, chosen?: Readonly<Record<string, string>>): boolean {
  const settings = settingsFor(game, players, chosen);
  return !!game.handsFree && Object.entries(game.handsFree).every(([id, value]) => settings.some((s) => s.option.id === id && s.value === value));
}
