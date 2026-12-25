/** Every word the screen and the phones say, apart from the fixed ones in index.html. Pure. */
import { drawSeconds, FEWEST, here, isWalkover, PACES, ROUNDS, tally, TITLES, winnerOf, type Bout, type Config, type Pace, type Player, type State } from './game.ts';
import type { Lobby, Ring } from './wire.ts';

export function list(names: readonly string[]): string {
  if (names.length < 3) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What the screen says while everyone is busy on their own phone. */
export function workText(s: State): { step: string; title: string; text: string } {
  if (s.phase === 'write') return { step: 'Before the fight', title: 'Make up a title', text: 'World champion of what? Two of the others will draw somebody who deserves it.' };
  const which = ['first', 'second'][s.round] ?? 'next';
  return { step: `Fighter ${s.round + 1} of ${ROUNDS}`, title: `Draw your ${which} fighter`, text: 'Your phone has the title. Somebody else is drawing for the same one.' };
}

export interface ResultText {
  title: string;
  detail: string;
}
/** What the screen says once a bout is over. This is also when everybody hears who drew what. */
export function resultText(bout: Bout, players: readonly Player[]): ResultText {
  const winner = winnerOf(bout);
  const by = (corner: number) => players[bout.corners[corner]!.by]!.name;
  const drawn = () => `${bout.corners[0]!.name} by ${by(0)}, ${bout.corners[1]!.name} by ${by(1)}`;
  const votes = tally(bout);
  if (winner === null) return { title: bout.final ? 'They share the belt!' : votes[0] ? 'Both still standing!' : 'Nobody voted', detail: drawn() };
  const { name } = bout.corners[winner]!;
  if (isWalkover(bout)) return { title: `${name} wins!`, detail: `Drawn by ${by(winner)}. Nobody turned up to fight it.` };
  const loser = 1 - winner;
  const against = `Drawn by ${by(winner)}, against ${by(loser)}’s ${bout.corners[loser]!.name}`;
  if (votes[0] === votes[1]) return { title: `${name} takes the belt!`, detail: `Level on votes, so the better record wins. ${against}` };
  const verb = bout.final ? 'takes the belt!' : !votes[loser] && votes[winner]! > 1 ? 'by knockout!' : 'wins!';
  return { title: `${name} ${verb}`, detail: against };
}

/** What a phone says during a bout, when there is nothing to choose. */
export function ringText(v: Ring): { title: string; text: string } {
  const mine = v.corner === null ? null : v.names[v.corner];
  if (v.beat === 'result') {
    if (v.corner === null) return { title: v.winner === null ? 'Both still standing' : `${v.names[v.winner]} wins`, text: 'The screen says who drew what.' };
    if (v.winner === null) return { title: 'Still standing', text: `Nothing between ${v.names.filter(Boolean).join(' and ')}.` };
    return v.winner === v.corner ? { title: `${mine} wins!`, text: v.final ? 'The belt is yours.' : 'Take a bow.' } : { title: 'Crumpled', text: `${mine} put up a fight.` };
  }
  if (v.corner !== null && v.beat !== 'title') return { title: `${mine} is in the ring`, text: v.beat === 'vote' ? 'The others are voting. Give nothing away.' : 'That one is yours. Give nothing away.' };
  if (v.beat === 'fight') return { title: 'Watch the screen', text: 'Every vote lands as a punch.' };
  return { title: v.final ? 'The final' : 'Next bout', text: 'Watch the screen.' };
}

export function lobbyText(v: Lobby): { title: string; text: string } {
  const are = `${list(v.names)} ${v.names.length === 1 ? 'is' : 'are'} in.`;
  if (!v.ready) return { title: 'You’re in', text: `${are} It takes ${FEWEST}: two to draw, and one to judge.` };
  return v.again ? { title: 'That’s the evening’s fighting', text: 'New titles, new fighters?' } : { title: 'You’re in', text: `${are} Start when everyone is.` };
}

/** What the setup panel says about the game you're about to start. */
export function plan(s: State): { title: string; text: string } {
  const people = here(s);
  const short = FEWEST - people.length;
  if (short > 0) {
    const title = people.length ? `${['One', 'Two'][short - 1]} more to go` : 'Everyone needs a phone';
    return { title, text: `${people.length ? `${list(people.map((n) => s.people[n]!.name))} ${people.length > 1 ? 'are' : 'is'} in. ` : ''}It takes three, two to draw and one to judge, and up to eight can play.` };
  }
  const first = s.config.titles === 'write' ? 'Everyone makes up a title or takes one from the box, then' : 'Everyone';
  return { title: `${people.length} are in`, text: `${first} draws two fighters for other people’s titles. Whoever drew neither votes for the one who deserves it, and every vote is a punch. The two best meet for the belt.` };
}

export const PACE_TEXT: Record<Pace, string> = {
  quick: `Quick, ${drawSeconds('quick')} s to draw`,
  normal: `Normal, ${drawSeconds('normal')} s to draw`,
  slow: `Slow, ${drawSeconds('slow')! / 60} min to draw`,
  off: 'No clock',
};

export function readSettings(stored: string | null): Config {
  let c: Partial<Record<keyof Config, unknown>> = {};
  try {
    c = (JSON.parse(stored ?? '{}') as typeof c | null) ?? {};
  } catch {
    // Damaged; start afresh.
  }
  const pick = <T>(options: readonly T[], v: unknown, otherwise: T) => (options.includes(v as T) ? (v as T) : otherwise);
  return { titles: pick(TITLES, c.titles, 'write'), pace: pick(PACES, c.pace, 'normal') };
}

export function endTitle(champions: readonly string[]): string {
  if (!champions.length) return 'Nobody drew anybody';
  return `${list(champions)} ${champions.length > 1 ? 'share' : 'takes'} the belt`;
}

/** Votes for and against, as people write down a fight. */
export function recordText({ votes, of }: { votes: number; of: number }): string {
  return of ? `${votes}–${of - votes}` : 'no votes';
}
