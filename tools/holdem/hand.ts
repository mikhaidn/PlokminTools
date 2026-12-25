/**
 * One player's cards and buttons. It draws into the element it is given and speaks through `ask`,
 * and knows nothing about how it is connected.
 */
import { playingCard } from '../../src/parlor/card.ts';
import { h } from '../../src/shared/dom.ts';
import { faceOf } from './cards.ts';
import { chips } from './text.ts';
import type { Ask, SeatView } from './view.ts';

/** Bets go up in the smallest chip, except all in. */
const CHIP = 10;
/** If the table hasn't answered by now, the tap was lost. */
const ANSWER_MS = 2500;

export interface Hand {
  show(view: SeatView): void;
}

/** A bet somebody can make that is close to `n`: a round number, or everything they have. */
export function tidyBet(n: number, { min, max }: { min: number; max: number }): number {
  const round = Math.round(n / CHIP) * CHIP;
  return n <= min || round < min ? min : round > max ? max : round;
}

/** `ask` says whether there was anybody to ask. */
export function mountHand(root: HTMLElement, ask: (a: Ask) => boolean): Hand {
  let view: SeatView | null = null;
  /** Cards start face down each hand: the phone is lying on a table with other people round it. */
  let looking = false;
  /** What the cards look like now, so that they turn over only when they do. */
  let drawn = '';
  /** The bet being made, while choosing one. */
  let bet: number | null = null;
  let waiting: ReturnType<typeof setTimeout> | undefined;

  const button = (className: string, label: string, run: () => void) => {
    const b = h('button', { className: `hand-btn ${className}`, type: 'button' }, label);
    b.addEventListener('click', run);
    return b;
  };

  const stack = h('strong');
  const pot = h('span', { className: 'hand-pot' });
  const board = h('div', { className: 'hand-board', ariaLabel: 'Cards on the table' });
  const title = h('h1');
  const detail = h('p');
  const call = h('div', { className: 'hand-call', role: 'status' }, title, detail);
  const cards = h('button', { className: 'hand-cards pl-large-index', type: 'button' });
  const worth = h('p', { className: 'hand-worth' });
  const actions = h('div', { className: 'hand-actions' });
  root.replaceChildren(h('header', { className: 'hand-top' }, stack, pot), board, call, cards, worth, actions);
  cards.addEventListener('click', () => {
    looking = !looking;
    drawCards();
  });

  function send(a: Ask): void {
    const sent = ask(a);
    bet = null;
    for (const b of actions.querySelectorAll('button')) b.disabled = true;
    clearTimeout(waiting);
    waiting = setTimeout(drawActions, sent ? ANSWER_MS : 400);
  }
  const act = (move: 'fold' | 'check' | 'call' | 'raise', to?: number) => send({ k: 'act', turnNo: view!.turnNo, move, ...(to === undefined ? {} : { to }) });

  function drawCards(): void {
    const v = view!;
    const up = looking || v.open;
    cards.hidden = worth.hidden = !v.cards.length;
    cards.classList.toggle('is-up', up);
    cards.classList.toggle('is-folded', v.folded);
    cards.ariaLabel = up ? 'Hide your cards' : 'Look at your cards';
    const key = `${v.hand} ${up} ${v.cards.join()}`;
    if (key !== drawn) cards.replaceChildren(...v.cards.map((c) => playingCard(up ? faceOf(c) : null)));
    drawn = key;
    worth.textContent = up ? v.worth : 'Tap to look. Only you see these.';
  }

  function drawActions(): void {
    const v = view!;
    const o = v.options;
    actions.classList.toggle('is-betting', bet !== null);
    if (o && bet !== null && o.raise) return drawBet(o.raise);
    const buttons: HTMLElement[] = [];
    if (o) {
      const allIn = o.call === v.stack;
      if (o.call) buttons.push(button('', 'Fold', () => act('fold')));
      buttons.push(o.call ? button('is-main', allIn ? `Call ${chips(o.call)}, all in` : `Call ${chips(o.call)}`, () => act('call')) : button('is-main', 'Check', () => act('check')));
      if (o.raise) {
        const { min } = o.raise;
        buttons.push(button('', v.bet + o.call === 0 ? 'Bet' : 'Raise', () => {
          bet = min;
          drawActions();
        }));
      }
    } else {
      if (v.buttons.rebuy) buttons.push(button('is-main', v.buttons.rebuy, () => send({ k: 'rebuy' })));
      if (v.buttons.show) buttons.push(button('', v.buttons.show, () => send({ k: 'show' })));
      if (v.buttons.deal) buttons.push(button(v.buttons.rebuy ? '' : 'is-main', v.buttons.deal, () => send({ k: 'deal' })));
    }
    actions.replaceChildren(...buttons);
  }

  function drawBet(range: { min: number; max: number }): void {
    const v = view!;
    const toMatch = v.bet + v.options!.call;
    const verb = toMatch === 0 ? 'Bet' : 'Raise to';
    const amount = h('output', { className: 'bet-amount' });
    const slider = h('input', { type: 'range', ariaLabel: 'How much' });
    Object.assign(slider, { min: String(range.min), max: String(range.max), step: '1' });
    const go = button('is-main', '', () => act('raise', bet!));
    const set = (n: number) => {
      bet = tidyBet(n, range);
      slider.value = String(bet);
      amount.textContent = chips(bet);
      go.textContent = bet === range.max ? `All in, ${chips(bet)}` : `${verb} ${chips(bet)}`;
      for (const b of quick.children) (b as HTMLElement).ariaPressed = String(Number((b as HTMLElement).dataset.to) === bet);
    };
    // A bet the size of the pot counts the call first.
    const ofPot = (share: number) => toMatch + share * (v.pot + v.options!.call);
    const sizes: [string, number][] = [['Min', range.min], ['Half pot', ofPot(0.5)], ['Pot', ofPot(1)], ['All in', range.max]];
    const quick = h('div', { className: 'bet-quick' }, ...sizes.map(([label, n]) => {
      const b = button('', label, () => set(n));
      b.dataset.to = String(tidyBet(n, range));
      return b;
    }));
    const nudge = (label: string, way: number) => {
      const b = button('is-round', label, () => set(bet! + way * v.big));
      b.ariaLabel = way < 0 ? 'Less' : 'More';
      return b;
    };
    slider.addEventListener('input', () => set(Number(slider.value)));
    actions.replaceChildren(
      h('div', { className: 'bet-row' }, nudge('−', -1), amount, nudge('+', 1)),
      slider,
      quick,
      h('div', { className: 'bet-go' }, button('', 'Back', () => {
        bet = null;
        drawActions();
      }), go),
    );
    set(bet!);
  }

  return {
    show: (v) => {
      const before = view;
      view = v;
      if (before?.hand !== v.hand) looking = false;
      // Choosing a bet goes on through news about other people, but not into another turn.
      if (before?.turnNo !== v.turnNo || !v.options?.raise) bet = null;
      root.dataset.tone = v.tone;
      stack.textContent = `${chips(v.stack)} chips`;
      pot.textContent = v.pot ? `Pot ${chips(v.pot)}` : '';
      title.textContent = v.title;
      detail.textContent = v.detail;
      board.hidden = !v.cards.length && !v.board.length;
      if (before?.board.join() !== v.board.join()) board.replaceChildren(...v.board.map((c) => playingCard(faceOf(c))), ...Array.from({ length: 5 - v.board.length }, () => h('span', { className: 'pl-slot' })));
      drawCards();
      if (bet === null || JSON.stringify(before?.options) !== JSON.stringify(v.options)) {
        clearTimeout(waiting);
        drawActions();
      }
    },
  };
}
