/** What the big screen and the phones say. Pure. */
import type { Facts, Progress } from '../../src/motion/link.ts';
import { ANY_GAME, gameBy, handsFree, MUSIC, posterBy, posterSlug, settingsFor, SOUND, type Game, type Option, type Poster } from './games.ts';
import { able, ahead, comsFor, leading, names, nextUp, person, people, playersFor, present, running, votes, watchers, type Room } from './room.ts';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const winsText = (n: number) => (n ? plural(n, 'win') : '');
const hostName = (r: Room) => person(r, r.host)?.name ?? 'The host';
const wins = (r: Room) => `${names(r, r.winners)} ${!r.winners.length ? '' : (gameBy(r.pick).together ?? (r.winners.length > 1 ? 'tie' : 'wins'))}`.trim();

/** "Needs 2 more people", or nothing when there are enough. */
export function shortOf(r: Room, game: Game, people = playersFor(r, game)): string {
  const more = Math.max(0, game.fewest - people);
  if (more && game.phoneOnly && present(r).some((p) => p.pad)) return `Needs ${plural(more, 'more phone')}`;
  return more ? `Needs ${more} more ${more === 1 ? 'person' : 'people'}` : '';
}

// ---------- The big screen ----------

/** The line under a poster's name. */
export function worldText(r: Room, poster: Poster): string {
  if (!present(r).length) return poster.about;
  if (r.voting) return plural(votes(r).get(poster.slug) ?? 0, 'vote');
  if (posterSlug(r.pick) !== poster.slug) return poster.about;
  const game = gameBy(r.pick);
  const coms = comsFor(r, game);
  return `${poster.which ? `${game.name}. ` : ''}${shortOf(r, game) || `${hostName(r)} can press Start${coms ? `. ${plural(coms, 'computer')} will play too` : ''}`}`;
}

/** A poster for several games shows the one that would start. */
export function pictureOf(r: Room, poster: Poster): Pick<Poster, 'art' | 'focus'> {
  const next = present(r).length ? ahead(r) : null;
  return (poster.which && poster.games.find((g) => g.slug === next)) || poster;
}

export function floorText(r: Room): string {
  const here = present(r).length;
  if (!here) return 'Whoever joins first is the host. Got a gamepad? Press any button.';
  if (!r.voting) return '';
  const cast = present(r).filter((p) => p.vote).length;
  if (cast < here) return `${present(r).some((p) => p.pad) ? `Pick a game on your phone, or with ${present(r).every((p) => !p.pad || p.keys) ? 'your keys' : 'the stick'}` : 'Pick a game on your phone'}. ${cast} of ${here} have voted.`;
  const slug = ahead(r);
  const game = slug && gameBy(slug);
  return game ? `${game.name} it is. ${shortOf(r, game) || `${hostName(r)} can press Start`}.` : `It’s a tie. ${hostName(r)}’s vote decides.`;
}

/** While everybody presses in the order they want to play. `keys` is what those at the big screen press. */
export function lineupText(r: Room, keys: readonly string[]): { title: string; detail: string } {
  const phones = people(r).some((p) => !p.pad);
  const how = [...(phones ? ['the button on your phone'] : []), ...keys];
  return { title: 'Press in the order you want to play', detail: `Press ${how.length > 1 ? `${how.slice(0, -1).join(', ')}, or ${how.at(-1)}` : how.join('')}. First is player 1. Whoever doesn’t press sits out.` };
}

export interface Card {
  title: string;
  detail: string;
}

/** Over the game: while phones get ready, and when it has ended. */
export function cardFor(r: Room): Card | null {
  const game = gameBy(r.pick);
  if (r.phase === 'over' && r.outer) return { title: wins(r) || 'Good game', detail: `Back to ${gameBy(r.outer.pick).name}` };
  if (r.phase === 'ready' && !r.paused && handsFree(game, r.seats.length, r.options[r.pick])) return { title: 'Put your phones away', detail: 'The camera will watch your hands' };
  if (r.phase === 'ready') return { title: `Pick up your ${game.thing}${r.seats.length > 1 && !game.thing.endsWith('s') ? 's' : ''}`, detail: r.paused ? `${hostName(r)} has the menu open` : 'It starts when everyone is ready' };
  if (r.paused) return { title: 'Paused', detail: `${hostName(r)} has the menu open` };
  if (r.phase !== 'over') return null;
  const next = nextUp(r, game.seats);
  return { title: wins(r) || 'Good game', detail: next.length ? `Next up: ${names(r, next)}` : `${hostName(r)} picks what’s next` };
}

export function waitingText(r: Room): string {
  const next = nextUp(r, gameBy(r.pick).seats);
  return next.length ? `Next up: ${names(r, next)}` : '';
}

/** The buttons for the mouse at the big screen, which can do what the host can without being anybody in the room. */
export interface MouseKeys {
  start: { text: string; enabled: boolean } | null;
  vote: 'open' | 'close' | null;
  back: boolean;
}

export function mouseKeys(r: Room): MouseKeys {
  if (running(r) || r.outer) return { start: null, vote: null, back: false };
  const slug = ahead(r);
  const over = r.phase === 'over';
  const short = slug ? shortOf(r, gameBy(slug)) : leading(r).length ? 'It’s a tie' : 'Waiting for votes';
  const does = !over ? `Start ${slug && gameBy(slug).name}` : nextUp(r, gameBy(r.pick).seats).length ? 'Start the next game' : 'Play again';
  return { start: { text: short || does, enabled: !short }, vote: over || !present(r).length ? null : r.voting ? 'close' : 'open', back: over };
}

// ---------- A phone ----------

/** Over everything else on a phone while people line up. */
export interface PhoneLineup {
  title: string;
  detail: string;
  /** They haven't pressed yet. */
  press: boolean;
  /** The host can end it, once somebody has. */
  done: boolean;
}
export function phoneLineup(r: Room, me: number): PhoneLineup | null {
  if (!r.lineup) return null;
  const at = r.lineup.indexOf(me);
  const done = r.host === me && r.lineup.length > 0;
  if (at < 0) return { title: `Who is player ${r.lineup.length + 1}?`, detail: 'Press when it’s your turn, or don’t to sit out.', press: true, done };
  return { title: `You’re player ${at + 1}`, detail: 'Waiting for the others.', press: false, done };
}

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
  /** Can open the menu, which every game has. */
  menu: boolean;
  /** Said over the game while somebody else has the menu open. */
  held: string;
}

export interface Menu {
  title: string;
  /** Closes the menu. */
  close: string;
  /** Starts a game that is still waiting for somebody. */
  start: string;
  /** Starts the game over, or says why that can't be done. */
  again: { text: string; enabled: boolean } | null;
  /** Ends the game and goes back to the lobby. */
  back: string;
  /** What only this game has. */
  actions: readonly { id: string; name: string }[];
  /** About the options, once the game has started. */
  note: string;
}

/** Among a game's actions while it is a part of another one: back to that one. */
export const SKIP = 'skip-game';

/** The host's menu, the same in every game. Null while it is closed. With nobody left there is no host, and the big screen still has it. */
export function menuFor(r: Room, me: number | null): Menu | null {
  if (r.host !== me || !r.paused || !running(r)) return null;
  const game = gameBy(r.pick);
  const back = r.outer ? `End ${gameBy(r.outer.pick).name}` : 'Pick another game';
  const skip = r.outer ? [{ id: SKIP, name: `Skip ${game.name}` }] : [];
  if (r.phase === 'ready') return { title: `${game.name} is about to start`, close: 'Done', start: 'Start without waiting', again: null, back, actions: skip, note: '' };
  const short = shortOf(r, game);
  return { title: 'Paused', close: 'Carry on', start: '', again: { text: short || 'Start over', enabled: !short }, back, actions: [...skip, ...(game.actions ?? [])], note: game.options.length && !r.outer ? 'Start over to play with a new setting.' : '' };
}

/** Something the host can choose, and what it is now. `of` is the game, or the poster that has several. */
export interface Setting {
  of: string;
  option: Option;
  value: string;
}

function forAnyGame(r: Room, option: Option): Setting {
  const value = r.options[ANY_GAME]?.[option.id];
  return { of: ANY_GAME, option, value: option.values.find((v) => v.value === value)?.value ?? option.usual };
}
/** How loud the big screen is. */
export const soundNow = (r: Room): Setting => forAnyGame(r, SOUND);
export const musicNow = (r: Room): Setting => forAnyGame(r, MUSIC);
/** What goes for every game. The host can change it at any time. */
export const alwaysNow = (r: Room): Setting[] => [soundNow(r), musicNow(r)];

/** What the host can choose now, for the game that is on or the one that would start. */
export function optionsNow(r: Room): Setting[] | null {
  const slug = r.phase === 'choose' ? ahead(r) : r.pick;
  if (!slug) return null;
  const poster = r.phase === 'choose' ? posterBy(slug) : undefined;
  const which = poster?.which ? [{ of: poster.slug, option: poster.which, value: slug }] : [];
  // During a vote the rest can wait: people are still changing their minds.
  if (r.phase === 'choose' && r.voting) return which;
  const game = gameBy(slug);
  // The game around it decides how this one is played.
  if (r.outer) return [];
  const players = running(r) ? r.seats.length : Math.min(game.seats, able(r, game).length);
  return [...which, ...settingsFor(game, players, r.options[slug]).map((o) => ({ of: slug, ...o }))];
}

export function phoneScreen(r: Room, me: number): PhoneScreen {
  const host = r.host === me;
  const game = gameBy(r.pick);
  const seated = r.seats.includes(me);
  const next = nextUp(r, game.seats);
  const inGame = running(r);
  const goodBye = { back: host && !inGame, vote: null, menu: host && inGame, held: !host && r.paused && r.phase === 'play' ? `${hostName(r)} has the menu open` : '' };

  if (r.phase === 'choose') {
    const slug = ahead(r);
    const mine = person(r, me)?.vote;
    const short = slug ? shortOf(r, gameBy(slug)) : leading(r).length ? 'It’s a tie, so your vote decides' : 'Waiting for votes';
    const start = host ? { text: short || `Start ${gameBy(slug!).name}`, enabled: !short } : null;
    if (host || r.voting) {
      const title = r.voting ? (mine ? `You’re for ${posterBy(mine)?.name ?? 'something else'}` : 'What should we play?') : 'Pick a game';
      return { view: 'choose', title, detail: '', start, back: false, vote: host ? (r.voting ? 'close' : 'open') : null, menu: false, held: '' };
    }
    return { view: 'wait', title: person(r, me)?.out ? 'You’re sitting out' : `${hostName(r)} picks the game`, detail: `Up now: ${game.name}. Watch the big screen.`, start, ...goodBye };
  }

  if (r.phase === 'over' && r.outer) {
    const title = r.winners.includes(me) ? (r.winners.length > 1 ? 'It’s a tie' : 'You win!') : wins(r) || 'Good game';
    return { view: 'wait', title, detail: `Back to ${gameBy(r.outer.pick).name} in a moment`, start: null, ...goodBye, back: false };
  }
  if (r.phase === 'over') {
    const won = r.winners.includes(me);
    const title = won ? (game.together ? `You ${game.together}!` : r.winners.length > 1 ? 'It’s a tie' : 'You win!') : next.includes(me) && !seated ? 'You’re up next' : wins(r) || 'Good game';
    const detail = next.length ? `Next up: ${names(r, next)}` : host ? '' : `${hostName(r)} picks what’s next`;
    return { view: 'wait', title, detail, start: host ? { text: shortOf(r, game) || (next.length ? 'Start the next game' : 'Play again'), enabled: !shortOf(r, game) } : null, ...goodBye };
  }

  if (seated) return { view: 'game', title: game.name, detail: '', start: r.phase === 'ready' && host && r.ready.includes(me) ? { text: 'Start now', enabled: true } : null, ...goodBye };
  if (watchers(r).some((p) => p.n === me)) return { view: 'game', title: game.name, detail: '', start: null, ...goodBye };
  if (r.outer) return { view: 'wait', title: `Watch ${names(r, r.seats)}`, detail: `They’re playing ${game.name}. Then ${gameBy(r.outer.pick).name} goes on.`, start: null, ...goodBye };
  return { view: 'wait', title: person(r, me)?.out ? 'You’re sitting out' : next.includes(me) ? 'You’re up next' : next.length ? 'You’re in line' : 'You’re in the next one', detail: `${names(r, r.seats)} ${r.seats.length > 1 ? 'are' : 'is'} playing ${game.name}.`, start: null, ...goodBye };
}

/** After typing the four letters, when that led nowhere. */
export function notFoundText(why: 'offline' | 'silent', code: string): string {
  if (why === 'offline') return 'This phone can’t reach the service that finds rooms. Check its internet, turn off any VPN, or try mobile data instead of Wi-Fi.';
  return `No screen answers to ${code}. Check the letters, and that the lobby is open there and doesn’t say it is offline.`;
}

/** On a phone that has been trying to reach the big screen for a while. */
export function troubleText(why: Progress | 'unheard'): { title: string; detail: string } {
  if (why === 'unheard') return { title: 'Connected, but the room didn’t open', detail: 'The big screen has this phone, and its reply is missing. This phone keeps asking. If nothing changes, refresh the page on the big screen.' };
  if (why === 'offline') return { title: 'This phone seems offline', detail: 'It can’t reach the service that finds the big screen. Check its internet, and turn off any VPN. It keeps trying by itself.' };
  if (why === 'silent') return { title: 'No answer from the big screen', detail: 'Is the lobby still open there? If it was opened again it has a new code, so scan that one or type its letters.' };
  return { title: 'The big screen can’t connect to this phone', detail: 'It did answer, so the code is right. Some networks keep devices apart: turn this phone’s Wi-Fi off, or on if it was off. It keeps trying by itself.' };
}

/** For a screenshot: how far joining got, and which deploy this is. */
export function factsText(f: Facts, heard: number, problem: string): string {
  const screen = f.answers ? `screen ${f.theirs ?? '?'} of 3` : 'no answer yet';
  return [`Services: phone ${f.services} of 3, ${screen}`, `addresses ${f.myWays} / ${f.theirWays}`, `answers ${f.answers}, connected ${f.opened}, messages ${heard}`, problem, __BUILD__].filter(Boolean).join(' · ');
}
