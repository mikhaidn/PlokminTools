/** Every word on the screen and the phones that depends on how the fight is going. */
import type { Device } from './devices.ts';
import type { Fight, Fighter } from './fight.ts';
import { isFighter, STOCKS, type FighterKind, type Player } from './rules.ts';
import { clockText, howMany, TARGETS } from './targets.ts';
import type { PhoneView } from './wire.ts';

/** What each player is called, or null for whoever gave no name. */
export type Names = readonly (string | null)[];

const COUNT = ['Nobody', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

export function deviceName(device: Device): string {
  if (device === 'keys') return 'keyboard';
  if (device === 'arrows') return 'arrow keys';
  if (device === 'touch') return 'this screen';
  return device.startsWith('pad') ? 'gamepad' : 'phone';
}

export const nameOf = (s: Pick<Fight, 'fighters'>, p: Player, names: Names): string => (s.fighters[p]?.kind === 'sandbag' ? 'Sandbag' : (names[p] ?? `Player ${p + 1}`));

export interface Call {
  title: string;
  detail: string;
}

/** `best` is the best time so far in target test, in ticks. */
export function callFor(s: Fight, names: Names, best: number | null = null): Call | null {
  if (s.run && s.phase === 'ready') return { title: 'Ready', detail: `Break all ${TARGETS.length} targets` };
  if (s.run && s.phase === 'over') return { title: clockText(s.run.ticks), detail: best === null || s.run.ticks <= best ? 'Your best yet' : `Your best is ${clockText(best)}` };
  const crowd = s.fighters.length > 2;
  if (s.phase === 'ready' && crowd) return { title: 'Ready', detail: `${COUNT[s.fighters.length]} of you. The last one standing wins` };
  if (s.phase === 'ready') return { title: 'Ready', detail: `${nameOf(s, 0, names)} against ${nameOf(s, 1, names)}${s.stocks === 1 ? ', one stock each' : ''}` };
  if (s.phase === 'over') return s.winner === null ? { title: allOut(s), detail: 'Nobody wins this one' } : { title: `${nameOf(s, s.winner, names)} wins`, detail: s.stocks === 1 ? 'The last one standing' : stocksLeft(s.fighters[s.winner]!.stocks) };
  if (s.phase !== 'play') return null;
  if ((s.run || !s.practice) && s.events.some((e) => e.kind === 'go')) return { title: 'Go!', detail: '' };
  const [me, foe] = s.fighters;
  if (me && foe && s.practice && foe.combo.hits > 1 && me.act !== 'out') return { title: `${foe.combo.hits} hits`, detail: `${Math.round(foe.combo.damage)}% in a row` };
  return null;
}

/** On a phone that shows the fight, `view` has a word for whoever isn't in it (any more). */
export function phoneCall(s: Fight, view: PhoneView): Call | null {
  const f = view.player === null ? undefined : s.fighters[view.player];
  const watching = !f || (!s.practice && f.stocks <= 0);
  return callFor(s, view.names, view.best) ?? (watching && view.title ? { title: view.title, detail: view.detail } : null);
}

/** For a table afterwards: who lasted longer has the higher score. */
export const lasted = (f: Pick<Fighter, 'stocks' | 't'>): number => (f.stocks > 0 ? 100_000 : Math.max(1, 99_999 - f.t));

const allOut = (s: Fight) => (s.fighters.length > 2 ? 'All out!' : 'Both out!');
const stocksLeft = (n: number) => (n === STOCKS ? 'Without losing a stock' : n === 1 ? 'With one stock left' : `With ${n} stocks left`);

/** `here`: on a phone that nobody else has joined, which plays by itself. */
export function panelFor(s: Fight, players: number, names: Names, best: number | null = null, here = false): { title: string; text: string; start: string } {
  if (s.run && !s.run.left) return { title: `All targets in ${clockText(s.run.ticks)}`, text: best === null || s.run.ticks <= best ? 'Your best yet. Can you beat it?' : `Your best is ${clockText(best)}.`, start: players > 1 ? 'Fight' : 'Practise' };
  if (!s.practice && s.winner !== null) return { title: `${nameOf(s, s.winner, names)} won`, text: 'Same again?', start: players > 1 ? 'Rematch' : 'Practise' };
  if (players > 2) return { title: `${COUNT[players]} on the slab`, text: 'Everybody for themselves, with three stocks each. The last one standing wins.', start: 'Fight' };
  if (players > 1) return { title: 'Two on the slab', text: `Three stocks each. The more somebody has taken, the further they fly.`, start: 'Fight' };
  if (here) return { title: 'Play right here', text: 'No TV and no second phone. The Sandbag does nothing back, and target test is against the clock.', start: 'Practise' };
  return { title: 'Knock them off the slab', text: 'Alone, you get a Sandbag that does nothing back. As soon as somebody else joins, you fight. There is room for eight.', start: 'Practise' };
}

/** What a phone shows. `player` is null while it has no place in the fight. */
export function viewFor(s: Fight, player: Player | null, players: number, names: Names, stage: string, { best, shared, fighter = 'rigger' }: Pick<PhoneView, 'best' | 'shared'> & { fighter?: FighterKind } = { best: null, shared: true }): PhoneView {
  const playing = s.phase !== 'idle';
  const f = player === null ? undefined : s.fighters[player];
  const swap = !playing || s.phase === 'ready' || (s.practice && s.phase === 'play') || f?.act === 'ride' || f?.act === 'out';
  const base = { k: 'view' as const, player, playing, practice: s.practice, damage: s.run ? null : Math.round(f?.damage ?? 0), stocks: Math.max(0, f?.stocks ?? 0), most: s.stocks, fighter: playing && f && isFighter(f.kind) ? f.kind : fighter, swap, stage, names, best, shared };
  if (player === null) return { ...base, title: 'Watching', detail: 'Eight are playing already' };
  if (playing && !f) return { ...base, title: 'Watching', detail: 'You’re in the next one' };
  if (playing && s.run) return { ...base, title: s.phase === 'over' ? clockText(s.run.ticks) : player ? 'Watching' : `${howMany(s.run)} left`, detail: s.phase === 'over' ? 'All of them!' : '' };
  if (playing && s.phase === 'over') return { ...base, title: s.winner === player ? 'You win!' : s.winner === null ? allOut(s) : 'Out!', detail: '' };
  if (playing && !s.practice && !f?.stocks) return { ...base, title: 'Out!', detail: `${s.fighters.filter((o) => o.stocks > 0).length} still on the slab` };
  if (playing) return { ...base, title: '', detail: '' };
  if (players > 2) return { ...base, title: 'Ready to fight', detail: `${COUNT[players]} of you, everybody for themselves` };
  if (players > 1) return { ...base, title: 'Ready to fight', detail: `Against ${names[1 - player] ?? `player ${2 - player}`}` };
  return { ...base, title: 'You’re on the slab', detail: 'Start with the Sandbag, or wait for somebody' };
}
