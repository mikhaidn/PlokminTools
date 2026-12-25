/** Everything the screen and the phones say, worked out from the table. */
import { best } from './cards.ts';
import { blindsAt, canDeal, decided, isLive, leaders, liveSeats, optionsFor, playerAt, readySeats, RISES, type Player, type Table } from './table.ts';

export const chips = (n: number) => n.toLocaleString('en-US');
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const lower = (s: string) => s[0]!.toLowerCase() + s.slice(1);

/** What a player just did, beside their name. */
export function deedText(p: Player): string {
  switch (p.deed) {
    case 'small':
      return 'Small blind';
    case 'big':
      return 'Big blind';
    case 'fold':
      return 'Folded';
    case 'check':
      return 'Check';
    case 'call':
      return 'Call';
    case 'bet':
      return `Bet ${chips(p.bet)}`;
    case 'raise':
      return `Raise to ${chips(p.bet)}`;
    case 'allin':
      return 'All in';
    case null:
      return '';
  }
}

const wonBy = (t: Table, seat: number) => t.wins.flatMap((w) => w.winners).reduce((sum, w) => sum + (w.seat === seat ? w.amount : 0), 0);
export const winnersOf = (t: Table) => [...new Set(t.wins.flatMap((w) => w.winners.map((x) => x.seat)))];
const handOf = (t: Table, seat: number) => lower(best([...t.players[seat]!.cards, ...t.board]).name);

/** Who won, and with what. `me` reads it as "you". */
export function resultText(t: Table, me?: number): { title: string; detail: string } {
  const winners = winnersOf(t);
  const shown = liveSeats(t).length > 1;
  const who = (seat: number) => (seat === me ? 'You' : t.players[seat]!.name);
  const names = list([...winners].sort((a) => (a === me ? -1 : 0)).map((s, i) => (i && s === me ? 'you' : who(s))));
  if (winners.length === 1) {
    const [w] = winners as [number];
    return { title: `${names} ${w === me ? 'win' : 'wins'} ${chips(wonBy(t, w))}`, detail: shown ? `With ${article(handOf(t, w))}` : 'Everyone else folded' };
  }
  if (t.wins.length === 1) return { title: `${names} split ${chips(t.wins[0]!.amount)}`, detail: `With ${article(handOf(t, winners[0]!))}` };
  return { title: `${names} win`, detail: winners.map((s) => `${who(s)} ${chips(wonBy(t, s))} with ${article(handOf(t, s))}`).join(', ') };
}
/** "a pair of kings", but "two pair", "four sevens" and "ace high". */
const article = (hand: string) => (/^(pair|straight|flush|full|royal)/.test(hand) ? `a ${hand}` : hand);

/** What the big screen adds under a result when no hand comes after it, or not yet. */
export function afterText(t: Table): string {
  if (canDeal(t)) return '';
  if (!t.config.knockout) return 'Waiting for another player with chips.';
  if (!decided(t)) return 'Waiting for someone to come back.';
  const first = leaders(t);
  const names = `${list(first.map((s) => t.players[s]!.name))} ${first.length > 1 ? 'have' : 'has'}`;
  return t.last ? `Time’s up, and ${names} the most chips.` : `${names} all the chips.`;
}

export interface SeatText {
  title: string;
  detail: string;
  tone: 'turn' | 'won' | '';
  buttons: { rebuy: string; show: string; deal: string };
}

/** The words on one player's phone. */
export function seatText(t: Table, seat: number): SeatText {
  const p = playerAt(t, seat)!;
  const say = (title: string, detail = '', more: Partial<SeatText> = {}): SeatText => ({ title, detail, tone: '', ...more, buttons: { rebuy: '', show: '', deal: '', ...more.buttons } });
  const rebuy = `Take another ${chips(t.config.stack)}`;
  if (t.phase === 'lobby') {
    if (t.config.knockout) return say('You’re in', 'Your cards are coming.');
    const others = readySeats(t).length - 1;
    return others > 0
      ? say('You’re in', `${others === 1 ? 'One other player is' : `${others} other players are`} here. Start when everyone has joined.`, { buttons: { deal: 'Start the game', rebuy: '', show: '' } })
      : say('You’re in', 'Waiting for someone else to join.');
  }
  if (t.phase === 'over') {
    const { title, detail } = resultText(t, seat);
    const broke = p.stack === 0;
    const unseen = p.cards.length > 0 && !p.shows && !(isLive(p) && liveSeats(t).length > 1);
    return say(title, broke ? `${detail}. ${t.config.knockout ? 'You’re out.' : 'You’re out of chips.'}` : detail, {
      tone: winnersOf(t).includes(seat) ? 'won' : '',
      buttons: { rebuy: broke && !t.config.knockout ? rebuy : '', show: unseen ? 'Show my cards' : '', deal: 'Next hand' },
    });
  }
  if (!p.cards.length) {
    if (p.stack === 0 && t.config.knockout) return say('You’re out', 'The big screen shows who wins.');
    if (p.stack === 0) return say('Out of chips', 'Take more to play the next hand.', { buttons: { rebuy, show: '', deal: '' } });
    return say('You’re in the next hand', 'This one had already been dealt.');
  }
  const options = optionsFor(t, seat);
  if (options) return say('Your turn', options.call ? `${chips(options.call)} to call` : 'Nothing to call', { tone: 'turn' });
  const mine = p.folded ? 'You folded' : p.stack === 0 ? 'You’re all in' : '';
  if (t.turn !== null) return say(`${t.players[t.turn]!.name} is thinking`, mine);
  return say(t.open ? 'All in' : ['The flop is next', '', '', 'The turn is next', 'The river is next', 'Cards on the table'][t.board.length]!, t.open ? 'No more betting. The rest of the cards come now.' : mine);
}

/** Along the edge of the table. */
export function handText(t: Table): string {
  const { small, big } = blindsAt(t.config, t.hand);
  return `${t.last ? 'Last hand' : `Hand ${t.hand}`} · Blinds ${chips(small)} and ${chips(big)}`;
}

export const riseText = (rise: (typeof RISES)[number]) => (rise ? `Go up every ${rise} hands` : 'Stay the same');

/** The panel between games. */
export function panelText(t: Table): { title: string; text: string; standings: { seat: number; name: string; net: string }[] } {
  if (t.hand === 0) {
    const n = readySeats(t).length;
    const text = n === 0 ? 'Everyone plays with their own phone. Scan the code to sit down.' : canDeal(t) ? 'Start when everyone has joined. Others can still sit down later.' : 'One more player and you can start.';
    return { title: 'Texas Hold’em', text, standings: [] };
  }
  const net = t.players.flatMap((p, seat) => (p ? [{ seat, name: p.name, up: p.stack - p.buyIns * t.config.stack }] : [])).sort((a, b) => b.up - a.up);
  const top = net.filter((p) => p.up === net[0]!.up);
  return {
    title: net[0] && net[0].up > 0 ? `${list(top.map((p) => p.name))} finished ahead` : 'All square',
    text: `After ${t.hand} ${t.hand === 1 ? 'hand' : 'hands'}. Starting again gives everyone fresh chips.`,
    standings: net.map(({ seat, name, up }) => ({ seat, name, net: up > 0 ? `+${chips(up)}` : up < 0 ? `−${chips(-up)}` : 'Even' })),
  };
}
