/** What the big screen and the phones say. Pure. */
import type { Seat } from '../../src/motion/seats.ts';
import { DUELS, miniBy } from './minis.ts';
import { BLOWN, FOUND, here, isLast, kindAt, leaders, lightOf, prospect, standings, STAKE, type News, type Town } from './town.ts';

export type Names = (seat: Seat) => string;

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const matches = (n: number) => count(n, 'match', 'matches');
export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
/** "Ana", "Ana and Ben", "Ana, Ben and Cleo". */
export const listed = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

export const roundText = (t: Town) => (isLast(t) ? 'Last round' : `Round ${t.round} of ${t.rounds}`);

export interface Words {
  title: string;
  detail: string;
}

/** The line at the top of the big screen. */
export function headline(t: Town, name: Names): Words {
  switch (t.phase) {
    case 'intro':
      return { title: 'Lamplighters', detail: '' };
    case 'plan':
      return { title: 'Throw your die', detail: isLast(t) ? 'The cat’s lamp counts for two, and the next game pays double' : 'Then pick a way, if you have a choice' };
    case 'walk':
      return { title: name(t.walk!.seat), detail: '' };
    case 'challenge':
      return { title: `${name(t.challenger!)} wants a duel`, detail: 'With whom?' };
    case 'dawn':
    case 'over':
      return { title: 'Good morning', detail: '' };
    default:
      return { title: roundText(t), detail: '' };
  }
}

/** Over whoever is walking. */
export function newsText(news: News, name: Names): Words {
  switch (news.k) {
    case 'lamp':
      return { title: news.from === null ? 'Lit!' : `Was ${name(news.from)}’s`, detail: `${signed(-news.paid)} matches` };
    case 'own':
      return { title: 'Home lamp', detail: signed(FOUND) };
    case 'short':
      return { title: 'Too dear', detail: `Costs ${news.price}` };
    case 'matches':
      return { title: 'Matches', detail: signed(news.amount) };
    case 'gust':
      return { title: 'A gust!', detail: news.amount ? signed(news.amount) : 'Nothing to lose' };
    case 'duel':
      return news.on ? { title: 'A duel!', detail: '' } : { title: 'No duel now', detail: signed(FOUND) };
    case 'door':
      return doorText(news, name);
  }
}

function doorText({ door, amount, whom, lamp }: Extract<News, { k: 'door' }>, name: Names): Words {
  switch (door) {
    case 'matchbox':
      return { title: 'A full matchbox', detail: `${signed(amount)} matches` };
    case 'treat':
      return { title: 'It’s their birthday', detail: `Everybody gives 2 matches: ${signed(amount)}` };
    case 'draught':
      return { title: 'What a draught', detail: `One of ${name(whom!)}’s lamps is out` };
    case 'tram':
      return { title: 'The night tram', detail: `Straight to the cat${lamp === null ? '' : `, and lit: ${signed(amount)}`}` };
    case 'swap':
      return { title: 'The wrong house', detail: `Swaps places with ${name(whom!)}` };
  }
}

function stopText(t: Town, seat: Seat, place: number, lit: boolean, name: Names): string {
  switch (kindAt(place)) {
    case 'lamp': {
      const { owner, price } = t.lamps.get(place)!;
      if (lit) return 'Stops there';
      if (owner === seat) return `Stops at your own lamp, ${signed(FOUND)}`;
      return `Stops at ${owner === null ? 'a dark lamp' : `${name(owner)}’s lamp`} that costs ${price}`;
    }
    case 'matches':
      return `Stops at matches, ${signed(FOUND)}`;
    case 'gust':
      return `Stops in a gust, ${signed(-BLOWN)}`;
    case 'duel':
      return 'Stops at a duel';
    case 'door':
      return 'Stops at a door';
  }
}

/** What a way would bring. */
export function wayText(t: Town, seat: Seat, way: readonly number[], name: Names): Words {
  const { lights, cost, place } = prospect(t, seat, way);
  const cat = lights.includes(t.cat) ? (lights.length === 1 ? 'the cat’s lamp' : `${count(lights.length, 'lamp')}, one the cat’s`) : lights.length === 1 ? 'a lamp' : count(lights.length, 'lamp');
  const stop = stopText(t, seat, place, lights.includes(place), name);
  return lights.length ? { title: `Light ${cat}`, detail: `${matches(cost)}. ${stop}.` } : { title: stop, detail: '' };
}

/** Before a game between turns. */
export function gameText(t: Town, name: Names): Words {
  const mini = miniBy(t.game ?? '') ?? DUELS[0]!;
  if (!t.duel) return { title: mini.name, detail: `${mini.how}${isLast(t) ? ' Pays double.' : ''}` };
  const { from, to } = t.duel;
  return { title: `${name(from)} against ${name(to)}`, detail: `${mini.name}. ${mini.how} The winner takes ${matches(STAKE)}.` };
}

export function payText(t: Town, name: Names): Words {
  const mini = miniBy(t.game ?? '');
  if (!t.pays.length) return { title: mini ? 'Nobody won that' : 'Nobody to play with', detail: '' };
  const first = t.pays.filter((p) => p.place === 1).map((p) => name(p.seat));
  return { title: `${listed(first)} ${first.length > 1 ? 'share it' : t.duel ? 'wins the duel' : 'wins'}`, detail: mini?.name ?? '' };
}

export function dawnText(t: Town, name: Names): Words {
  const won = leaders(t);
  const light = lightOf(t, won[0] ?? 0);
  const close = standings(t).filter((s) => s.light === light).length > won.length;
  return { title: won.length > 1 ? `${listed(won.map(name))} lit the town together` : `${name(won[0]!)} lit the town`, detail: `With ${count(light, 'lamp')}${close ? ', and more matches left' : ''}` };
}

/** What a phone says while there is nothing to do on it. */
export function waitText(t: Town, me: Seat, name: Names): Words {
  const walk = t.walk;
  switch (t.phase) {
    case 'intro':
      return { title: 'Light the most lamps before dawn', detail: 'Win matches in the games between turns. Every lamp you come by is yours if you can pay for it, until somebody pays more.' };
    case 'plan': {
      const missing = here(t).filter((seat) => typeof t.plans[seat]?.take !== 'number' && seat !== me);
      return { title: 'Your way is clear', detail: missing.length ? `Waiting for ${listed(missing.map(name))}` : 'Here you go' };
    }
    case 'walk': {
      if (!walk) return { title: '', detail: '' };
      if (walk.news && walk.seat === me) return newsText(walk.news, name);
      return walk.seat === me ? { title: 'Off you go', detail: 'Watch the big screen' } : { title: `${name(walk.seat)} is walking`, detail: walk.news ? newsText(walk.news, name).title : '' };
    }
    case 'challenge':
      return { title: `${name(t.challenger!)} wants a duel`, detail: 'It could be with you' };
    case 'bet':
      return gameText(t, name);
    case 'spin':
    case 'aside':
      return { title: `Next: ${gameText(t, name).title}`, detail: gameText(t, name).detail };
    case 'pay': {
      const mine = t.pays.find((p) => p.seat === me);
      return mine ? { title: `${signed(mine.amount)} matches`, detail: payText(t, name).title } : payText(t, name);
    }
    case 'dawn':
    case 'over': {
      const place = standings(t).findIndex((s) => s.seat === me);
      return { title: leaders(t).includes(me) ? 'You lit the town' : dawnText(t, name).title, detail: place < 0 ? '' : `You have ${count(lightOf(t, me), 'lamp')}` };
    }
  }
}
