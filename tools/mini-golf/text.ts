/** What the page and the phones say, and the settings it remembers. Pure. */
import { playerName as seatName } from '../../src/motion/names.ts';
import { reachOf } from './ball.ts';
import { HOLES } from './course.ts';
import type { HandsAre } from './hands.ts';
import { finished, holeNumber, holeOf, LENGTHS, mayPutt, MODES, MOST_PUTTS, overPar, PLAYERS, totalOf, type Config, type GameState } from './game.ts';
import { STANDARD_PUTTER, type PutterFeel } from './putter.ts';

/** What putts: phones, or bare hands in front of the camera. */
export type By = 'phones' | 'camera';
/** As many as it can tell apart. */
export const MOST_BY_CAMERA = 2;

export interface Settings {
  by: By;
  config: Config;
}

/** Playing on a phone by itself usually means alone, or passing it around, so that is where `handheld` starts. */
export function readSettings(json: string | null, handheld = false): Settings {
  let raw: { by?: unknown; config?: Partial<Config> } = {};
  try {
    raw = (JSON.parse(json ?? '{}') as typeof raw | null) ?? {};
  } catch {
    // Damaged settings fall back to the defaults.
  }
  const { mode, players, holes, from } = raw.config ?? {};
  return {
    by: raw.by === 'camera' ? 'camera' : 'phones',
    config: {
      mode: MODES.find((m) => m === mode) ?? 'turns',
      players: PLAYERS.find((n) => n === players) ?? (handheld ? 1 : 2),
      holes: LENGTHS.find((n) => n === holes) ?? 3,
      from: Number.isInteger(from) && from! >= 0 && from! < HOLES.length ? from! : 0,
    },
  };
}

export const playerName = (s: GameState, player: number) => (s.config.players === 1 ? 'You' : seatName(player));

/** "E", "+2", "−1": how scores are written next to par. */
export const against = (over: number): string => (over === 0 ? 'E' : over > 0 ? `+${over}` : `−${-over}`);

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

export function scoreName(putts: number, par: number): string {
  if (putts === 1) return 'Hole in one!';
  if (putts > MOST_PUTTS) return 'Picked up';
  return { [-2]: 'Eagle!', [-1]: 'Birdie!', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' }[putts - par] ?? 'In, at last';
}

export interface Call {
  title: string;
  detail: string;
  tone: 'great' | 'plain';
}

/** How somebody's last putt went, while it is being read. */
export function callFor(s: GameState, who: number): Call | null {
  const g = s.golfers[who]!;
  if (s.phase !== 'playing') return null;
  if (g.phase === 'done') return { title: s.cards[who]!.at(-1)! > MOST_PUTTS ? 'Picked up' : `In ${s.cards[who]!.at(-1)}`, detail: 'Waiting for the others', tone: 'plain' };
  if (g.phase !== 'read') return null;
  const hole = holeOf(s);
  switch (g.result) {
    case 'holed':
      return { title: scoreName(g.putts, hole.par), detail: g.putts === 1 ? 'One putt was enough' : many(g.putts, 'putt'), tone: g.putts <= hole.par ? 'great' : 'plain' };
    case 'picked':
      return { title: 'Picked up', detail: `That’s ${MOST_PUTTS + 1} on the card`, tone: 'plain' };
    case 'water':
      return { title: 'Splash!', detail: 'One extra putt, and back to where it was', tone: 'plain' };
    default:
      return { title: `${toGo(s, who).toFixed(1)} m to go`, detail: g.putts === MOST_PUTTS - 1 ? 'Last putt coming up' : '', tone: 'plain' };
  }
}

export const toGo = (s: GameState, who: number): number => {
  const { ball } = s.golfers[who]!;
  const { cup } = holeOf(s);
  return Math.hypot(ball.x - cup[0], ball.z - cup[1]);
};

/** The line that introduces a hole. */
export const introFor = (s: GameState): { title: string; detail: string } => {
  const hole = holeOf(s);
  return { title: hole.name, detail: `Hole ${holeNumber(s) + 1}, par ${hole.par}. ${hole.about}` };
};

/** What somebody does with a phone at the ball: whether the line is locked and the next swing counts, and how hard the last practice swing was, for a while. */
export interface Hand {
  locked: boolean;
  practice: number | null;
}
const EMPTY: Hand = { locked: false, practice: null };
const rolls = (power: number) => `about ${reachOf(power).toFixed(1)} m on the flat`;

/** One line under a ball that is waiting: what to do, for whoever putts it. `words` has what a gamepad's buttons are called. */
export function hintFor(s: GameState, who: number, by: 'phone' | 'pad' | 'touch' | 'keys' | 'later', meter: boolean, hand: Hand = EMPTY, words = (text: string) => text): string {
  if (!mayPutt(s, who)) return '';
  const name = s.config.mode === 'turns' && s.config.players > 1 ? `${playerName(s, who)}: ` : '';
  if (by === 'later') return 'Up next';
  if (by === 'pad') return name + words('Stick to aim, LB RB turn, hold A and let go to putt');
  if (by === 'touch') return `${name}Pull back anywhere and let go`;
  if (by === 'keys') return name + (meter ? 'Space to putt' : '← → aim, Q E turn, Space to swing');
  if (hand.locked) return `${name}Line locked. Swing back and through`;
  if (hand.practice !== null) return `${name}That was practice, ${rolls(hand.practice)}. Tap the phone to lock the line`;
  return `${name}Turn to aim, swing to practise. Tap the phone to lock the line`;
}

/** The same for somebody in front of the camera. `power` is how hard it would be, once they have swung back. */
export function watchedHint(s: GameState, who: number, hands: HandsAre, power: number | null): string {
  if (!mayPutt(s, who)) return '';
  const name = s.config.mode === 'turns' && s.config.players > 1 ? `${playerName(s, who)}: ` : '';
  // Half metres are exact enough, and easier to read while they change.
  if (power !== null) return `${name}${(Math.round(2 * reachOf(power)) / 2).toFixed(1)} m on the flat. Swing through`;
  return name + {
    gone: 'Stand where the camera sees you',
    unseen: 'Step back a little, until it sees your hands',
    apart: 'Put your hands together, as if they held a putter',
    restless: 'Let your hands hang still for a moment',
    slow: 'Too slow to count. Swing through the ball',
    ready: 'Lean to aim. Swing back to one side, then through',
    back: 'Swing through',
  }[hands];
}

export interface Panel {
  title: string;
  text: string;
}

export function panelFor(s: GameState): Panel {
  const { mode, players, holes } = s.config;
  if (finished(s)) return resultPanel(s);
  const first = `${holes} holes, starting with ${holeOf(s).name}.`;
  if (players === 1) return { title: 'Just you', text: first };
  if (mode === 'together') return { title: 'All at once', text: `${first} Everybody plays the hole at the same time. Balls roll through each other.` };
  return { title: 'Taking turns', text: `${first} One putt each and then the next, with a phone each or one to pass around.` };
}

/** Whoever has the fewest putts. More than one when it's a tie. */
export function leaders(s: GameState): number[] {
  const totals = s.cards.map((_, who) => totalOf(s, who));
  return totals.flatMap((n, who) => (n === Math.min(...totals) ? [who] : []));
}

/** Putts under par, so that more is better. */
export const scores = (s: GameState): number[] => s.cards.map((_, who) => -overPar(s, who));

function resultPanel(s: GameState): Panel {
  const scores = s.cards.map((_, who) => ({ who, total: totalOf(s, who) })).sort((a, b) => a.total - b.total);
  const [first, second] = scores;
  const par = (who: number) => {
    const over = overPar(s, who);
    return over === 0 ? 'level par' : `${Math.abs(over)} ${over > 0 ? 'over' : 'under'} par`;
  };
  if (!second) return { title: `Round in ${first!.total}`, text: `That is ${par(0)}. The next round goes on from the next hole.` };
  const list = scores.map((x) => `${playerName(s, x.who)}: ${x.total}`).join(', ');
  if (first!.total === second.total) return { title: `A tie at ${first!.total}`, text: list };
  return { title: `${playerName(s, first!.who)} wins, ${par(first!.who)}`, text: list };
}

/** What the phone in someone's hand says, by its place and whose ball it putts now, if any. */
export function phoneStatus(s: GameState, seat: number, who: number | null, hand: Hand = EMPTY): { playing: boolean; title: string; detail: string } {
  const playing = s.phase !== 'idle';
  if (!playing) return { playing, title: finished(s) ? resultPanel(s).title : 'Ready', detail: finished(s) ? '' : 'Start here or on the screen' };
  if (seat >= s.golfers.length && who === null) return { playing, title: 'Watching', detail: 'You’re in from the next game' };
  if (s.phase === 'intro') return { playing, title: holeOf(s).name, detail: `Par ${holeOf(s).par}. ${holeOf(s).about}` };
  if (s.phase === 'card') return { playing, title: against(overPar(s, seat < s.cards.length ? seat : 0)), detail: 'The scores are on the screen' };
  if (who === null) {
    const g = s.golfers[seat]!;
    return { playing, title: `${playerName(s, s.up)} is up`, detail: g.phase === 'done' ? `You’re done here, in ${s.cards[seat]!.at(-1)}` : g.putts ? `You’ve had ${many(g.putts, 'putt')}` : 'You haven’t teed off yet' };
  }
  const g = s.golfers[who]!;
  if (g.phase === 'ready') {
    if (hand.locked) return { playing, title: 'Swing', detail: 'The line is locked, and this one counts. Tap to unlock it.' };
    if (hand.practice !== null) return { playing, title: 'Practice', detail: `That rolls ${rolls(hand.practice)}. To putt, tap here to lock the line.` };
    return { playing, title: s.config.mode === 'turns' && s.config.players > 1 ? `${seatName(who)}, putt ${g.putts + 1}` : `Putt ${g.putts + 1}`, detail: 'Turn to aim, and swing to practise. To putt, tap here to lock the line.' };
  }
  if (g.phase === 'rolling') return { playing, title: 'Rolling', detail: '' };
  const call = callFor(s, who)!;
  return { playing, title: call.title, detail: call.detail };
}

// ---------- Tuning, on the phone ----------

/** What the game learned from somebody's normal putts. */
export function learned(feel: PutterFeel): string[] {
  const share = feel.full / STANDARD_PUTTER.full;
  return [
    `Your normal putt now rolls about four metres on the flat, most of a hole.`,
    share > 1.15 ? 'You swing harder than most, so the ball listens a little less.' : share < 0.87 ? 'You swing more gently than most, so a small swing goes further.' : 'You swing about as hard as the game expected.',
  ];
}

/** How this phone's own putt went, out of what the screen says. */
export const puttOutcome = (title: string, detail: string): string | null => (/to go$|^Splash|^Picked up|^Hole in one/.test(title) || /^\d+ putts?$/.test(detail) ? title : null);
