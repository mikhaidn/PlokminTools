/** A game's own page, inside the lobby. */
import { h } from '../../src/shared/dom.ts';
import { toolHref } from '../../src/tools.ts';
import type { Game } from './games.ts';

/** How long a page may take to say something once it has loaded, and to load at all. */
const QUIET_MS = 2000;
const LOAD_MS = 15_000;

export interface Opening {
  /** Makes it the phone's page. Without it, it is the big screen's. */
  secret?: string;
  /** Whether the page has found the lobby around it. An old one from some cache doesn't know to look. */
  answered(): boolean;
  /** It hasn't, twice. */
  failed(): void;
}

/** Set `window.plokminLobby` first: the game looks for it as it loads. */
export function openGame(into: HTMLElement, game: Game, on: Opening): void {
  function open(version: string, last: boolean): void {
    const frame = h('iframe', {
      title: game.name,
      allow: 'camera; gamepad; accelerometer; gyroscope; magnetometer; autoplay; screen-wake-lock; clipboard-write',
      src: `${toolHref(game.slug)}?v=${version}${on.secret ? `#${game.hash}=${on.secret}` : ''}`,
    });
    const check = () => {
      if (!frame.isConnected || on.answered()) return;
      if (last) on.failed();
      else open(`${__BUILD__}-${Date.now()}`, true);
    };
    let timer = setTimeout(check, LOAD_MS);
    frame.addEventListener('load', () => {
      clearTimeout(timer);
      timer = setTimeout(check, QUIET_MS);
    });
    into.replaceChildren(frame);
  }
  open(__BUILD__, false);
}
