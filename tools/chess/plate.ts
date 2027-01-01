/** One player beside the board: their name, their clock, and what they have taken. */
import { h } from '../../src/shared/dom.ts';
import { pieceSvg } from './pieces.ts';
import { lostBy, other, type Kind, type Piece, type Side } from './rules.ts';
import { clockText, SIDES } from './text.ts';
import type { View } from './view.ts';

const WORTH: Readonly<Record<Kind, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** From here on the clock is red. */
const SHORT_MS = 30_000;

const worth = (board: string, side: Side) => Array.from(board).reduce((sum, c) => sum + (c !== '.' && (c === c.toUpperCase()) === (side === 'w') ? WORTH[c.toLowerCase() as Kind] : 0), 0);

export interface Plate {
  show(v: View, side: Side): void;
  /** Only the clock, which changes all the time. */
  time(ms: number | null): void;
}

export function mountPlate(el: HTMLElement): Plate {
  const king = h('span', { className: 'plate-king' });
  const name = h('strong');
  const taken = h('span', { className: 'taken' });
  const clock = h('span', { className: 'clock' });
  el.classList.add('plate');
  el.replaceChildren(king, h('span', { className: 'plate-text' }, name, taken), clock);
  let drawn = '';

  return {
    show(v, side) {
      const { board } = v.position;
      const player = v.players[side];
      el.dataset.player = player.seat === null ? '' : String(player.seat + 1);
      el.classList.toggle('is-turn', !v.end && v.position.turn === side);
      el.classList.toggle('is-winner', v.end?.winner === side);
      el.classList.toggle('is-away', !player.here);
      name.textContent = player.name;
      if (drawn === `${side}${board}`) return;
      drawn = `${side}${board}`;
      king.innerHTML = pieceSvg(side === 'w' ? 'K' : 'k');
      king.title = SIDES[side];
      const lost = lostBy(board, other(side));
      const ahead = worth(board, side) - worth(board, other(side));
      taken.innerHTML = lost.map((kind) => pieceSvg((side === 'w' ? kind : kind.toUpperCase()) as Piece)).join('');
      if (ahead > 0) taken.append(h('b', {}, `+${ahead}`));
    },
    time(ms) {
      clock.hidden = ms === null;
      if (ms === null) return;
      clock.textContent = clockText(ms);
      clock.classList.toggle('is-short', ms < SHORT_MS);
    },
  };
}
