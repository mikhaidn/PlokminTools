/** A game's own page, inside the lobby. */
import { h } from '../../src/shared/dom.ts';
import { toolHref } from '../../src/tools.ts';
import type { Game } from './games.ts';

/** `secret` makes it the phone's page, without it is the big screen's. Set `window.plokminLobby` first: the game looks for it as it loads. */
export function openGame(into: HTMLElement, game: Game, secret?: string): HTMLIFrameElement {
  const frame = h('iframe', {
    title: game.name,
    allow: 'accelerometer; gyroscope; magnetometer; autoplay; screen-wake-lock; clipboard-write',
    src: `${toolHref(game.slug)}${secret ? `#${game.hash}=${secret}` : ''}`,
  });
  into.replaceChildren(frame);
  return frame;
}
