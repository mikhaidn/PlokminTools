/**
 * How a game finds out that it is being played inside the lobby. The lobby keeps everybody's
 * connection open and shows each game, on the big screen and on every phone, in a frame. A page in
 * such a frame gets its phones (or its screen) from the lobby around it, instead of pairing.
 */
import type { PadGame, PadSource } from './gamepad.ts';
import type { Link, LinkHandlers } from './link.ts';
import type { Quat } from './quat.ts';
import type { Seat } from './seats.ts';

/** What the host has chosen, by the ids the game has in tools/lobby/games.ts. Ones the host hasn't seen are missing. */
export type GameOptions = Readonly<Record<string, string>>;

/** Another game, put on in the middle of this one for some of its players. */
export interface Aside {
  /** Its folder under tools/. */
  game: string;
  seats: readonly Seat[];
  /** May be ones that the host is never offered, such as a very short round. */
  options: GameOptions;
}
/** How that went, by this game's own seats. */
export interface AsideResult {
  winners: readonly Seat[];
  /** The higher the better. Missing for games that only have a winner. */
  scores: ReadonlyMap<Seat, number>;
}

/** What the lobby gives a game on the big screen. */
export interface LobbyScreen {
  /** The colour of each player, by seat. */
  colours: readonly string[];
  /** Hands over the phones that are playing, and later those of people who come in during the game. */
  host(on: LinkHandlers): void;
  /** Whose seat a phone is in. */
  seatOf(link: Link): Seat;
  /** How to start a game for this many players. The lobby calls it once everybody is ready. */
  onPlay(play: (players: number, options: GameOptions) => void): void;
  /** How to hold the game still, and let it go on. */
  onPause(pause: (on: boolean) => void): void;
  /** Something only this game has, which the host picked from the menu. */
  onAction(act: (id: string) => void): void;
  /** `scores` are by seat, the higher the better, for games that have them. */
  finished(winners: readonly Seat[], scores?: readonly number[]): void;
  /** Puts another game on over this one, which stands still until it is over. Null when it was called off. */
  aside(ask: Aside): Promise<AsideResult | null>;
  /** How loud the host wants the big screen, 0 to 1, and whether with music: now, and whenever that changes. */
  onLoudness(set: (loudness: number, music: boolean) => void): void;
  /** Gamepads at the big screen, and the keyboard as one or two more. None while the lobby itself is listening to them. */
  pads: PadSource;
  /** What their buttons do in this game, and whether the stick aims. */
  padHelp(help: PadGame['help'], gentle: boolean): void;
}

/** What the lobby gives a game on a phone. */
export interface LobbyPhone {
  /** Who this phone is, the same in every game. */
  me: { id: string; name: string };
  colours: readonly string[];
  join(on: LinkHandlers): void;
  /** How the phone was held in the last game, so nobody has to go through that again. Null the first time. */
  held: Held | null;
  /** Picked up and ready to play. */
  ready(held: Held | null): void;
  /** Gamepads paired with this phone. None while the lobby itself is listening to them. */
  pads: PadSource;
}

export interface Held {
  /** False when playing by swiping. */
  motion: boolean;
  /** Turns the phone's own north towards the screen. */
  turn: Quat;
}

declare global {
  interface Window {
    /** Set by the lobby's pages, for the frames inside them. */
    plokminLobby?: { screen?: LobbyScreen; phone?: LobbyPhone };
  }
}

function around(): Window['plokminLobby'] {
  try {
    return window.parent === window ? undefined : (window.parent as Window).plokminLobby;
  } catch {
    return undefined; // framed by another site
  }
}

/** Marks the page for the shared CSS, and gives the players the colours they have in the lobby. */
function dress(colours: readonly string[], page: HTMLElement): void {
  document.documentElement.dataset.lobby = '';
  colours.forEach((c, seat) => page.style.setProperty(`--player-${seat + 1}`, c));
}

export function lobbyScreen(): LobbyScreen | null {
  const lobby = around()?.screen ?? null;
  const stage = document.querySelector<HTMLElement>('.stage');
  if (lobby && stage) dress(lobby.colours, stage);
  return lobby;
}

export function lobbyPhone(page: HTMLElement): LobbyPhone | null {
  const lobby = around()?.phone ?? null;
  if (lobby) dress(lobby.colours, page);
  return lobby;
}
