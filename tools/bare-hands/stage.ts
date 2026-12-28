/** Puts a game on, as the Game Lobby does, for people without phones. The game's own page runs in a frame. */
import type { Link, LinkHandlers } from '../../src/motion/link.ts';
import type { GameOptions, LobbyScreen } from '../../src/motion/lobby.ts';
import { openGame } from '../lobby/frame.ts';
import type { Game } from '../lobby/games.ts';

export interface Staged {
  readonly game: Game;
  /** Whether it can be started yet. */
  readonly loaded: boolean;
  /** One name for each player, from left to right. */
  play(names: readonly string[], options: GameOptions): void;
  pause(on: boolean): void;
  act(id: string): void;
  setSound(loudness: number, music: boolean): void;
  close(): void;
}

export interface StageOptions {
  colours: readonly string[];
  loudness: number;
  music: boolean;
  finished(winners: readonly number[], scores: readonly number[]): void;
  /** Its page doesn't open. */
  failed(): void;
}

export function putOn(into: HTMLElement, game: Game, on: StageOptions): Staged {
  let handlers: LinkHandlers | null = null;
  let play: ((players: number, options: GameOptions) => void) | null = null;
  let hold: ((on: boolean) => void) | null = null;
  let act: ((id: string) => void) | null = null;
  let loud: ((to: number, music: boolean) => void) | null = null;
  let over = false;
  /** To the game, everybody has a phone that never says anything after its name. */
  const links: Link[] = on.colours.map(() => ({ send: () => undefined, close: () => undefined }));
  let sound = [on.loudness, on.music] as const;

  const screen: LobbyScreen = {
    colours: on.colours,
    // After the game's page has finished setting up.
    host: (h) => queueMicrotask(() => !over && (handlers = h)),
    seatOf: (link) => links.indexOf(link),
    onPlay: (run) => (play = run),
    onPause: (run) => (hold = run),
    onAction: (run) => (act = run),
    onLoudness: (set) => {
      loud = set;
      set(...sound);
    },
    finished: (winners, scores = []) => {
      if (!over) on.finished([...winners], [...scores]);
    },
    aside: () => Promise.resolve(null),
    pads: () => [],
    padHelp: () => undefined,
  };
  window.plokminLobby = { screen };
  openGame(into, game, { answered: () => handlers !== null, failed: () => !over && on.failed() });

  return {
    game,
    get loaded() {
      return handlers !== null && play !== null;
    },
    play(names, options) {
      if (!handlers || !play) return;
      links.forEach((link, seat) => {
        if (seat >= names.length) return handlers!.close(link);
        handlers!.open(link);
        handlers!.message(JSON.stringify({ t: 'hello', id: `bare-hands-${seat}`, name: names[seat] }), link);
      });
      play(names.length, options);
    },
    pause: (still) => hold?.(still),
    act: (id) => act?.(id),
    setSound: (...to) => {
      sound = to;
      loud?.(...to);
    },
    close: () => {
      over = true;
      handlers = null;
      delete window.plokminLobby;
      into.replaceChildren();
    },
  };
}
