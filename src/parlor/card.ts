/** The Parlor's playing card, as an element. parlor.css draws it, `--pl-w` wide. */
import { h } from '../shared/dom.ts';

export type SuitName = 'spades' | 'hearts' | 'diamonds' | 'clubs';

const PATHS: Record<SuitName, string> = {
  hearts: 'M12 21.2C11.3 20.6 2.2 14.3 2.2 8.4 2.2 5.3 4.5 3 7.4 3c2 0 3.6 1.1 4.6 2.8C13 4.1 14.6 3 16.6 3c2.9 0 5.2 2.3 5.2 5.4 0 5.9-9.1 12.2-9.8 12.8z',
  diamonds: 'M12 1.8 19.6 12 12 22.2 4.4 12z',
  spades: 'M12 1.8c.7.6 9.8 7.1 9.8 12.6 0 2.9-2.2 5-4.9 5-1.9 0-3.3-.9-4.1-2.2.1 1.9.8 3.4 2.4 4.9H8.8c1.6-1.5 2.3-3 2.4-4.9-.8 1.3-2.2 2.2-4.1 2.2-2.7 0-4.9-2.1-4.9-5C2.2 8.9 11.3 2.4 12 1.8z',
  clubs: 'M12 1.8a4.6 4.6 0 0 1 3.9 7 4.6 4.6 0 1 1-2.6 8.1c.1 2 .8 3.6 2.4 5.3H8.3c1.6-1.7 2.3-3.3 2.4-5.3a4.6 4.6 0 1 1-2.6-8.1A4.6 4.6 0 0 1 12 1.8z',
};
const NAMES: Record<string, string> = { A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' };

function suitMark(suit: SuitName): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'pl-suit');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[suit]);
  svg.append(path);
  return svg;
}

/** `rank` as it is printed: "A", "10", "K". Null is a card face down. */
export function playingCard(card: { rank: string; suit: SuitName } | null): HTMLElement {
  if (!card) {
    const back = h('span', { className: 'pl-card', ariaLabel: 'Face-down card' }, h('span', { className: 'pl-back' }));
    back.setAttribute('role', 'img');
    return back;
  }
  const { rank, suit } = card;
  const corner = (at: string) => h('span', { className: `pl-corner pl-corner-${at}` }, h('span', { className: 'pl-rank' }, rank), suitMark(suit));
  const court = 'JQK'.includes(rank);
  const mid = h('span', { className: `pl-mid ${court ? 'is-court' : rank === 'A' ? 'is-ace' : ''}` }, court ? h('span', { className: 'pl-court' }, rank) : suitMark(suit));
  const red = suit === 'hearts' || suit === 'diamonds';
  const face = h('span', { className: `pl-card ${red ? 'pl-red' : 'pl-black'}`, ariaLabel: `${NAMES[rank] ?? rank} of ${suit}` }, corner('top'), mid, corner('bottom'));
  face.setAttribute('role', 'img');
  return face;
}
