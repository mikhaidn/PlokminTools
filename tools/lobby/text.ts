/** What the big screen and the phones say. Pure. */
import { gameBy, type Game } from './games.ts';
import { ahead, leading, missing, names, nextUp, person, present, votes, type Room } from './room.ts';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const winsText = (n: number) => (n ? plural(n, 'win') : '');
const hostName = (r: Room) => person(r, r.host)?.name ?? 'The host';
const wins = (r: Room) => `${names(r, r.winners)} ${r.winners.length > 1 ? 'tie' : r.winners.length ? 'wins' : ''}`.trim();

/** "Needs 2 more people", or nothing when there are enough. */
export function shortOf(r: Room, game: Game): string {
  const more = missing(r, game.fewest);
  return more ? `Needs ${more} more ${more === 1 ? 'person' : 'people'}` : '';
}

// ---------- The big screen ----------

/** The line under a game's name. */
export function worldText(r: Room, game: Game): string {
  if (!present(r).length) return game.about;
  if (r.voting) return plural(votes(r).get(game.slug) ?? 0, 'vote');
  return r.pick === game.slug ? shortOf(r, game) || `${hostName(r)} can press Start` : game.about;
}

export function floorText(r: Room): string {
  const here = present(r).length;
  if (!here) return 'Whoever joins first is the host';
  if (!r.voting) return '';
  const cast = present(r).filter((p) => p.vote).length;
  if (cast < here) return `Pick a game on your phone. ${cast} of ${here} have voted.`;
  const slug = ahead(r);
  const game = slug && gameBy(slug);
  return game ? `${game.name} it is. ${shortOf(r, game) || `${hostName(r)} can press Start`}.` : `It’s a tie. ${hostName(r)}’s vote decides.`;
}

export interface Card {
  title: string;
  detail: string;
}

/** Over the game: while phones get ready, and when it has ended. */
export function cardFor(r: Room): Card | null {
  const game = gameBy(r.pick);
  if (r.phase === 'ready') return { title: `Pick up your ${game.thing}${r.seats.length > 1 ? 's' : ''}`, detail: 'It starts when everyone is ready' };
  if (r.phase !== 'over') return null;
  const next = nextUp(r, game.seats);
  return { title: wins(r) || 'Good game', detail: next.length ? `Next up: ${names(r, next)}` : `${hostName(r)} picks what’s next` };
}

export function waitingText(r: Room): string {
  const next = nextUp(r, gameBy(r.pick).seats);
  return next.length ? `Next up: ${names(r, next)}` : '';
}

// ---------- A phone ----------

export type View = 'choose' | 'wait' | 'game';

export interface PhoneScreen {
  view: View;
  title: string;
  detail: string;
  /** The big button, for the host. Null when there is nothing for this phone to start. */
  start: { text: string; enabled: boolean } | null;
  /** Can go back to the lobby. */
  back: boolean;
  /** Can open or close a vote, or neither. */
  vote: 'open' | 'close' | null;
}

export function phoneScreen(r: Room, me: number): PhoneScreen {
  const host = r.host === me;
  const game = gameBy(r.pick);
  const seated = r.seats.includes(me);
  const next = nextUp(r, game.seats);
  const goodBye = { back: host, vote: null } as const;

  if (r.phase === 'choose') {
    const slug = ahead(r);
    const mine = person(r, me)?.vote;
    const short = slug ? shortOf(r, gameBy(slug)) : leading(r).length ? 'It’s a tie, so your vote decides' : 'Waiting for votes';
    const start = host ? { text: short || `Start ${gameBy(slug!).name}`, enabled: !short } : null;
    if (host || r.voting) {
      const title = r.voting ? (mine ? `You’re for ${gameBy(mine).name}` : 'What should we play?') : 'You’re the host. Pick a game.';
      return { view: 'choose', title, detail: '', start, back: false, vote: host ? (r.voting ? 'close' : 'open') : null };
    }
    return { view: 'wait', title: `${hostName(r)} picks the game`, detail: `Up now: ${game.name}. Watch the big screen.`, start, ...goodBye };
  }

  if (r.phase === 'over') {
    const won = r.winners.includes(me);
    const title = won ? (r.winners.length > 1 ? 'It’s a tie' : 'You win!') : next.includes(me) && !seated ? 'You’re up next' : wins(r) || 'Good game';
    const detail = next.length ? `Next up: ${names(r, next)}` : host ? '' : `${hostName(r)} picks what’s next`;
    return { view: 'wait', title, detail, start: host ? { text: shortOf(r, game) || (next.length ? 'Start the next game' : 'Play again'), enabled: !shortOf(r, game) } : null, ...goodBye };
  }

  if (seated) return { view: 'game', title: game.name, detail: '', start: r.phase === 'ready' && host && r.ready.includes(me) ? { text: 'Start without waiting', enabled: true } : null, ...goodBye };
  return { view: 'wait', title: next.includes(me) ? 'You’re up next' : next.length ? 'You’re in line' : 'You’re in the next one', detail: `${names(r, r.seats)} ${r.seats.length > 1 ? 'are' : 'is'} playing ${game.name}.`, start: null, ...goodBye };
}
