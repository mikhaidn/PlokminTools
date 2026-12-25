/**
 * The game around the games. Everybody throws a die at once, walks through the town and lights its
 * lamps in their colour, for matches they win in short rounds of the lobby's other games.
 * Pure: `step` makes a new state and never changes the old one.
 */
import { random } from '../../src/motion/random.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { doorstep, LAMPS, TOWN, waysFrom, type Kind } from './map.ts';
import { DUELS, minisFor } from './minis.ts';

export const LENGTHS = [4, 6, 8] as const;
export const START_WITH = 5;
/** What a lamp costs, and how much more each time it changes hands. */
export const LAMP_PRICE = 5;
export const DEAREST = 20;
export const FOUND = 3;
export const BLOWN = 3;
/** First, second and third in a game, and everybody else. The last round pays double. */
export const PRIZES = [10, 6, 4] as const;
export const TOOK_PART = 2;
export const STAKE = 6;
export const GUESSED = 3;
const MATCHBOX = 8;
const TREAT = 2;
/** Somebody who comes in later has missed this much every round. */
const MISSED = 4;
/** This many rounds from one duel to the next, so that nobody only watches. */
const REST_AFTER_DUEL = 2;

export interface Walker {
  place: number;
  matches: number;
  /** Their phone has gone. Nobody waits for it. */
  away: boolean;
}

export interface Lamp {
  owner: Seat | null;
  price: number;
}

/** What somebody does this round. */
export interface Plan {
  die: number;
  ways: readonly (readonly number[])[];
  /** Which way, once they know. */
  take: number | null;
}

export type Phase =
  /** What it is about. */
  | 'intro'
  /** Everybody throws and picks a way. */
  | 'plan'
  | 'walk'
  /** Somebody picks who they duel with. */
  | 'challenge'
  /** The others say who wins it. */
  | 'bet'
  /** Which game is next. */
  | 'spin'
  /** That game is on. */
  | 'aside'
  /** What it paid. */
  | 'pay'
  /** The sun comes up. */
  | 'dawn'
  | 'over';

/** What is behind a door. */
export const DOORS = ['matchbox', 'treat', 'draught', 'tram', 'swap'] as const;
export type Door = (typeof DOORS)[number];

/** What has just happened to whoever is walking. */
export type News =
  | { k: 'lamp'; lamp: number; from: Seat | null; paid: number }
  /** Their own lamp, and one they couldn't pay for. */
  | { k: 'own' }
  | { k: 'short'; price: number }
  | { k: 'matches' | 'gust'; amount: number }
  | { k: 'duel'; on: boolean }
  /** `whom` is who it was about, or whose lamp went out. */
  | { k: 'door'; door: Door; amount: number; whom: Seat | null; lamp: number | null };

export interface Walk {
  seat: Seat;
  way: readonly number[];
  /** How many spaces they have gone. */
  gone: number;
  /** What they stopped at has happened. */
  landed: boolean;
  /** The lamp they lit last. */
  lit: number | null;
  news: News | null;
}

export interface Duel {
  from: Seat;
  to: Seat;
  /** Who everybody else thinks will win. */
  bets: ReadonlyMap<Seat, Seat>;
}

/** What somebody got after a game, and which place they came in. */
export interface Pay {
  seat: Seat;
  amount: number;
  place: number | null;
}

export interface Town {
  phase: Phase;
  round: number;
  rounds: number;
  walkers: readonly (Walker | null)[];
  /** By their place in the town. */
  lamps: ReadonlyMap<number, Lamp>;
  /** The lamp the cat sits under. It counts for two at dawn. */
  cat: number;
  plans: readonly (Plan | null)[];
  /** Who still has to walk this round. */
  order: readonly Seat[];
  walk: Walk | null;
  /** Who stopped at a duel first this round. */
  challenger: Seat | null;
  duelled: number;
  duel: Duel | null;
  /** The game between turns, by its slug, and who is in it. */
  game: string | null;
  players: readonly Seat[];
  /** Games that haven't been on for a while. */
  bag: readonly string[];
  pays: readonly Pay[];
  /** Counts everything that happens by itself. */
  beat: number;
  luck: number;
}

/** How a game between turns went. Null when it was called off. */
export interface Result {
  winners: readonly Seat[];
  scores: ReadonlyMap<Seat, number>;
}

export type TownEvent =
  | { k: 'start'; players: readonly Seat[]; rounds: number; luck: number }
  | { k: 'join'; seat: Seat }
  | { k: 'away'; seat: Seat }
  | { k: 'throw'; seat: Seat }
  | { k: 'take'; seat: Seat; way: number }
  | { k: 'challenge'; seat: Seat; whom: Seat }
  | { k: 'bet'; seat: Seat; whom: Seat }
  | { k: 'result'; result: Result | null }
  /** Time has passed (pace.ts). */
  | { k: 'next' };

export const newTown = (): Town => ({
  phase: 'over', round: 0, rounds: LENGTHS[1], walkers: [], lamps: new Map(LAMPS.map((at) => [at, { owner: null, price: LAMP_PRICE }])), cat: LAMPS[0]!,
  plans: [], order: [], walk: null, challenger: null, duelled: -REST_AFTER_DUEL, duel: null, game: null, players: [], bag: [], pays: [], beat: 0, luck: 0,
});

// ---------- Looking ----------

export const seatsIn = (t: Town): Seat[] => t.walkers.flatMap((w, seat) => (w ? [seat] : []));
export const here = (t: Town): Seat[] => t.walkers.flatMap((w, seat) => (w && !w.away ? [seat] : []));
export const kindAt = (place: number): Kind => TOWN[place]!.kind;
export const lampsOf = (t: Town, seat: Seat): number[] => [...t.lamps].flatMap(([at, lamp]) => (lamp.owner === seat ? [at] : []));
/** Lamps, with the cat's counted twice. */
export const lightOf = (t: Town, seat: Seat): number => lampsOf(t, seat).reduce((sum, at) => sum + (at === t.cat ? 2 : 1), 0);
export const isLast = (t: Town): boolean => t.round >= t.rounds;

/** Most light first, and among equals whoever has more matches. */
export function standings(t: Town): { seat: Seat; light: number; matches: number }[] {
  return seatsIn(t).map((seat) => ({ seat, light: lightOf(t, seat), matches: t.walkers[seat]!.matches })).sort((a, b) => b.light - a.light || b.matches - a.matches);
}
export function leaders(t: Town): Seat[] {
  const all = standings(t);
  return all.filter((s) => s.light === all[0]!.light && s.matches === all[0]!.matches).map((s) => s.seat);
}
/** Nobody has to be waited for any more. */
export const planned = (t: Town): boolean => t.phase === 'plan' && here(t).every((seat) => typeof t.plans[seat]?.take === 'number');
/** Who may still say who wins. */
export const watching = (t: Town): Seat[] => (t.duel ? here(t).filter((seat) => seat !== t.duel!.from && seat !== t.duel!.to) : []);
export const allBet = (t: Town): boolean => watching(t).every((seat) => t.duel!.bets.has(seat));

/** What a way would bring, as far as anybody can know: lamps that would be lit with the matches in hand, and where it ends. */
export function prospect(t: Town, seat: Seat, way: readonly number[]): { lights: number[]; cost: number; end: Kind; place: number } {
  let left = t.walkers[seat]!.matches;
  const lights: number[] = [];
  for (const at of way) {
    const lamp = t.lamps.get(at);
    if (!lamp || lamp.owner === seat || lamp.price > left || lights.includes(at)) continue;
    left -= lamp.price;
    lights.push(at);
  }
  const place = way.at(-1)!;
  return { lights, cost: t.walkers[seat]!.matches - left, end: kindAt(place), place };
}

/** For whoever takes too long, or has gone: the way with the most lamps. */
function bestWay(t: Town, seat: Seat, ways: Plan['ways']): number {
  const lights = ways.map((way) => prospect(t, seat, way).lights.reduce((sum, at) => sum + (at === t.cat ? 2 : 1), 0));
  return lights.indexOf(Math.max(...lights));
}

// ---------- Changing ----------

/** One of these, by luck. */
function draw<T>(t: Town, list: readonly T[]): [T, Town] {
  const { value, next } = random(t.luck);
  return [list[Math.floor(value * list.length)]!, { ...t, luck: next }];
}
const setWalker = (t: Town, seat: Seat, change: Partial<Walker>): Town => ({ ...t, walkers: t.walkers.map((w, i) => (i === seat && w ? { ...w, ...change } : w)) });
const setLamp = (t: Town, at: number, lamp: Lamp): Town => ({ ...t, lamps: new Map(t.lamps).set(at, lamp) });
/** Nobody has less than none. Says how many it came to. */
function give(t: Town, seat: Seat, amount: number): [number, Town] {
  const has = t.walkers[seat]!.matches;
  const real = Math.max(-has, amount);
  return [real, setWalker(t, seat, { matches: has + real })];
}

export function step(t: Town, e: TownEvent): Town {
  switch (e.k) {
    case 'start': {
      const most = Math.max(-1, ...e.players) + 1;
      const walkers = Array.from({ length: most }, (_, seat): Walker | null => (e.players.includes(seat) ? { place: doorstep(e.players.indexOf(seat), e.players.length), matches: START_WITH, away: false } : null));
      const [cat, next] = draw({ ...newTown(), phase: 'intro', round: 1, rounds: e.rounds, walkers, plans: walkers.map(() => null), luck: e.luck }, LAMPS);
      return { ...next, cat };
    }
    case 'join': {
      if (t.walkers[e.seat]) return setWalker(t, e.seat, { away: false });
      if (t.phase === 'over') return t;
      const grown = <T>(list: readonly (T | null)[]) => Array.from({ length: Math.max(list.length, e.seat + 1) }, (_, i) => list[i] ?? null);
      const walkers = grown(t.walkers);
      walkers[e.seat] = { place: doorstep(e.seat, 8), matches: START_WITH + MISSED * (t.round - 1), away: false };
      return { ...t, walkers, plans: grown(t.plans) };
    }
    case 'away':
      return setWalker(t, e.seat, { away: true });
    case 'throw':
      return t.phase === 'plan' && t.walkers[e.seat] && !t.plans[e.seat] ? throwDie(t, e.seat) : t;
    case 'take': {
      const plan = t.plans[e.seat];
      return t.phase === 'plan' && plan?.take === null && plan.ways[e.way] ? setPlan(t, e.seat, { ...plan, take: e.way }) : t;
    }
    case 'challenge':
      return t.phase === 'challenge' && e.seat === t.challenger && e.whom !== e.seat && here(t).includes(e.whom) ? callOut(t, e.whom) : t;
    case 'bet':
      if (t.phase !== 'bet' || !watching(t).includes(e.seat) || (e.whom !== t.duel!.from && e.whom !== t.duel!.to)) return t;
      return { ...t, duel: { ...t.duel!, bets: new Map(t.duel!.bets).set(e.seat, e.whom) } };
    case 'result':
      return t.phase === 'aside' ? pay(t, e.result) : t;
    case 'next':
      return next({ ...t, beat: t.beat + 1 });
  }
}

const setPlan = (t: Town, seat: Seat, plan: Plan): Town => ({ ...t, plans: t.plans.map((p, i) => (i === seat ? plan : p)) });

function throwDie(t: Town, seat: Seat): Town {
  const [die, after] = draw(t, [1, 2, 3, 4, 5, 6]);
  const ways = waysFrom(t.walkers[seat]!.place, die);
  return setPlan(after, seat, { die, ways, take: ways.length > 1 ? null : 0 });
}

function next(t: Town): Town {
  switch (t.phase) {
    case 'intro':
      return { ...t, phase: 'plan' };
    case 'plan':
      return setOut(t);
    case 'walk':
      return walkOn(t);
    case 'challenge': {
      // Whoever has the most to lose.
      const [richest] = here(t).filter((seat) => seat !== t.challenger).sort((a, b) => t.walkers[b]!.matches - t.walkers[a]!.matches);
      return richest === undefined ? spin(t) : callOut(t, richest);
    }
    case 'bet':
    case 'spin':
      return { ...t, phase: 'aside' };
    case 'pay':
      return isLast(t) ? { ...t, phase: 'dawn', pays: [], duel: null, game: null } : newRound(t);
    case 'dawn':
      return { ...t, phase: 'over' };
    case 'aside':
    case 'over':
      return t;
  }
}

/** The time to plan is over, or nobody needs it any more. */
function setOut(t: Town): Town {
  for (const seat of here(t)) {
    if (!t.plans[seat]) t = throwDie(t, seat);
    const plan = t.plans[seat]!;
    if (plan.take === null) t = setPlan(t, seat, { ...plan, take: bestWay(t, seat, plan.ways) });
  }
  const seats = seatsIn(t).filter((seat) => typeof t.plans[seat]?.take === 'number');
  // Somebody else is first every round.
  const first = (t.round - 1) % Math.max(1, seats.length);
  return nextWalker({ ...t, phase: 'walk', order: [...seats.slice(first), ...seats.slice(0, first)] });
}

function nextWalker(t: Town): Town {
  const [seat, ...order] = t.order;
  if (seat === undefined) return afterWalks({ ...t, walk: null });
  const plan = t.plans[seat]!;
  return { ...t, order, walk: { seat, way: plan.ways[plan.take!]!, gone: 0, landed: false, lit: null, news: null } };
}

function walkOn(t: Town): Town {
  const w = t.walk!;
  if (w.gone < w.way.length) {
    const place = w.way[w.gone]!;
    const moved = setWalker(t, w.seat, { place });
    return light({ ...moved, walk: { ...w, gone: w.gone + 1, news: null } }, w.seat, place);
  }
  if (w.landed) return nextWalker(t);
  const after = land({ ...t, walk: { ...w, landed: true, news: null } }, w.seat);
  return after.walk!.news ? after : nextWalker(after);
}

const tell = (t: Town, news: News): Town => ({ ...t, walk: { ...t.walk!, news } });

/** Lights the lamp here, if there is one and they have the matches. */
function light(t: Town, seat: Seat, at: number): Town {
  const lamp = t.lamps.get(at);
  if (!lamp || lamp.owner === seat || lamp.price > t.walkers[seat]!.matches) return t;
  const [, paid] = give(t, seat, -lamp.price);
  const lit = setLamp(paid, at, { owner: seat, price: Math.min(DEAREST, lamp.price + LAMP_PRICE) });
  return tell({ ...lit, walk: { ...lit.walk!, lit: at } }, { k: 'lamp', lamp: at, from: lamp.owner, paid: lamp.price });
}

/** What happens where somebody stops. */
function land(t: Town, seat: Seat): Town {
  const { place } = t.walkers[seat]!;
  switch (kindAt(place)) {
    case 'lamp': {
      const { owner, price } = t.lamps.get(place)!;
      if (owner !== seat) return tell(t, { k: 'short', price });
      // They have only just lit it, or it is good to be home.
      return t.walk!.lit === place ? t : tell(give(t, seat, FOUND)[1], { k: 'own' });
    }
    case 'matches': {
      const [amount, after] = give(t, seat, FOUND);
      return tell(after, { k: 'matches', amount });
    }
    case 'gust': {
      const [amount, after] = give(t, seat, -BLOWN);
      return tell(after, { k: 'gust', amount });
    }
    case 'duel': {
      const on = t.challenger === null && t.round - t.duelled >= REST_AFTER_DUEL && here(t).length > 1 && here(t).includes(seat);
      return on ? tell({ ...t, challenger: seat }, { k: 'duel', on }) : tell(give(t, seat, FOUND)[1], { k: 'duel', on });
    }
    case 'door':
      return openDoor(t, seat);
  }
}

function openDoor(t: Town, seat: Seat): Town {
  const others = seatsIn(t).filter((s) => s !== seat);
  const theirs = [...t.lamps].flatMap(([at, lamp]) => (lamp.owner !== null && lamp.owner !== seat ? [at] : []));
  const possible = DOORS.filter((d) => (d === 'draught' ? theirs.length : d === 'treat' || d === 'swap' ? others.length : true));
  const [door, after] = draw(t, possible);
  t = after;
  const news = { k: 'door' as const, door, amount: 0, whom: null, lamp: null };
  switch (door) {
    case 'matchbox': {
      const [amount, found] = give(t, seat, MATCHBOX);
      return tell(found, { ...news, amount });
    }
    case 'treat': {
      let total = 0;
      for (const other of others) {
        const [amount, paid] = give(t, other, -TREAT);
        t = paid;
        total -= amount;
      }
      return tell(give(t, seat, total)[1], { ...news, amount: total });
    }
    case 'draught': {
      const [lamp, drawn] = draw(t, theirs);
      return tell(setLamp(drawn, lamp, { owner: null, price: LAMP_PRICE }), { ...news, whom: t.lamps.get(lamp)!.owner, lamp });
    }
    case 'tram': {
      const lit = light(setWalker(t, seat, { place: t.cat }), seat, t.cat);
      const paid = lit.walk!.news?.k === 'lamp' ? lit.walk!.news.paid : 0;
      return tell(lit, { ...news, amount: -paid, lamp: paid ? t.cat : null });
    }
    case 'swap': {
      const [whom, drawn] = draw(t, others);
      const [mine, yours] = [t.walkers[seat]!.place, t.walkers[whom]!.place];
      return tell(setWalker(setWalker(drawn, seat, { place: yours }), whom, { place: mine }), { ...news, whom });
    }
  }
}

function afterWalks(t: Town): Town {
  const others = here(t).filter((seat) => seat !== t.challenger);
  if (t.challenger === null || !here(t).includes(t.challenger) || !others.length) return spin({ ...t, challenger: null });
  return others.length === 1 ? callOut(t, others[0]!) : { ...t, phase: 'challenge' };
}

function callOut(t: Town, whom: Seat): Town {
  const [mini, after] = draw(t, DUELS);
  return { ...after, phase: 'bet', duel: { from: t.challenger!, to: whom, bets: new Map() }, duelled: t.round, game: mini.slug, players: [t.challenger!, whom] };
}

/** Every game comes by before one is played again. */
function spin(t: Town): Town {
  const players = here(t);
  // Everybody has gone, or all but one.
  if (players.length < 2) return pay({ ...t, players, duel: null, game: null }, null);
  const all = minisFor(players.length).map((m) => m.slug);
  const left = t.bag.filter((slug) => all.includes(slug));
  const [game, after] = draw(t, left.length ? left : all.filter((slug) => slug !== t.game || all.length === 1));
  return { ...after, phase: 'spin', duel: null, game, players, bag: (left.length ? left : all).filter((slug) => slug !== game) };
}

function pay(t: Town, result: Result | null): Town {
  const pays = !result ? [] : t.duel ? payDuel(t, t.duel, result) : payAll(t, result);
  const paid = pays.reduce((now, p) => give(now, p.seat, p.amount)[1], t);
  return { ...paid, phase: 'pay', pays };
}

function payDuel(t: Town, duel: Duel, { winners }: Result): Pay[] {
  const [winner, ...more] = winners;
  if (winner === undefined || more.length) return [];
  const loser = winner === duel.from ? duel.to : duel.from;
  // The town makes up for what the loser hasn't got.
  const lost = Math.min(STAKE, t.walkers[loser]!.matches);
  const right = [...duel.bets].flatMap(([seat, whom]) => (whom === winner ? [{ seat, amount: GUESSED, place: null }] : []));
  return [{ seat: winner, amount: STAKE, place: 1 }, { seat: loser, amount: -lost || 0, place: 2 }, ...right];
}

function payAll(t: Town, { winners, scores }: Result): Pay[] {
  const score = (seat: Seat) => scores.get(seat) ?? (winners.includes(seat) ? 1 : 0);
  const times = isLast(t) ? 2 : 1;
  return t.players
    .map((seat): Pay => {
      const place = 1 + t.players.filter((other) => score(other) > score(seat)).length;
      // Nothing at all is never a place.
      const prize = score(seat) > 0 ? (PRIZES[place - 1] ?? TOOK_PART) : TOOK_PART;
      return { seat, amount: prize * times, place };
    })
    .sort((a, b) => a.place! - b.place!);
}

function newRound(t: Town): Town {
  const [cat, after] = draw(t, LAMPS.filter((at) => at !== t.cat));
  return { ...after, phase: 'plan', round: t.round + 1, cat, plans: t.plans.map(() => null), order: [], walk: null, challenger: null, duel: null, players: [], pays: [] };
}
