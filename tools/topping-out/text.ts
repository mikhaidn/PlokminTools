/** Every word on the screen and the phones that depends on how the fight is going. */
import type { Device } from './devices.ts';
import type { Fight } from './fight.ts';
import { other, STOCKS, type Player } from './rules.ts';
import { clockText, howMany, TARGETS } from './targets.ts';
import type { PhoneView } from './wire.ts';

/** What each player is called, or null for a place nobody has. */
export type Names = readonly [string | null, string | null];

export function deviceName(device: Device): string {
  if (device === 'keys') return 'keyboard';
  if (device === 'arrows') return 'arrow keys';
  if (device === 'touch') return 'this screen';
  return device.startsWith('pad') ? 'gamepad' : 'phone';
}

export const nameOf = (s: Pick<Fight, 'fighters'>, p: Player, names: Names): string => (s.fighters[p].kind === 'sandbag' ? 'Sandbag' : (names[p] ?? `Player ${p + 1}`));

export interface Call {
  title: string;
  detail: string;
}

/** `best` is the best time so far in target test, in ticks. */
export function callFor(s: Fight, names: Names, best: number | null = null): Call | null {
  if (s.run && s.phase === 'ready') return { title: 'Ready', detail: `Break all ${TARGETS.length} targets` };
  if (s.run && s.phase === 'over') return { title: clockText(s.run.ticks), detail: best === null || s.run.ticks <= best ? 'Your best yet' : `Your best is ${clockText(best)}` };
  if (s.phase === 'ready') return { title: 'Ready', detail: `${nameOf(s, 0, names)} against ${nameOf(s, 1, names)}` };
  if (s.phase === 'over') return s.winner === null ? { title: 'Both out!', detail: 'Nobody wins this one' } : { title: `${nameOf(s, s.winner, names)} wins`, detail: stocksLeft(s.fighters[s.winner].stocks) };
  if (s.phase !== 'play') return null;
  if ((s.run || !s.practice) && s.events.some((e) => e.kind === 'go')) return { title: 'Go!', detail: '' };
  const [me, foe] = s.fighters;
  if (s.practice && foe.combo.hits > 1 && me.act !== 'out') return { title: `${foe.combo.hits} hits`, detail: `${Math.round(foe.combo.damage)}% in a row` };
  return null;
}

const stocksLeft = (n: number) => (n === STOCKS ? 'Without losing a stock' : n === 1 ? 'With one stock left' : `With ${n} stocks left`);

/** `here`: on a phone that nobody else has joined, which plays by itself. */
export function panelFor(s: Fight, players: number, names: Names, best: number | null = null, here = false): { title: string; text: string; start: string } {
  if (s.run && !s.run.left) return { title: `All targets in ${clockText(s.run.ticks)}`, text: best === null || s.run.ticks <= best ? 'Your best yet. Can you beat it?' : `Your best is ${clockText(best)}.`, start: players > 1 ? 'Fight' : 'Practise' };
  if (!s.practice && s.winner !== null) return { title: `${nameOf(s, s.winner, names)} won`, text: 'Same again?', start: players > 1 ? 'Rematch' : 'Practise' };
  if (players > 1) return { title: 'Two on the slab', text: `Three stocks each. The more somebody has taken, the further they fly.`, start: 'Fight' };
  if (here) return { title: 'Play right here', text: 'No TV and no second phone. The Sandbag does nothing back, and target test is against the clock.', start: 'Practise' };
  return { title: 'Knock them off the slab', text: 'Alone, you get a Sandbag that does nothing back. As soon as somebody else joins, it’s the two of you.', start: 'Practise' };
}

/** What a phone shows. `player` is null while it has no place in the fight. */
export function viewFor(s: Fight, player: Player | null, players: number, names: Names): PhoneView {
  const playing = s.phase !== 'idle';
  const f = player === null ? null : s.fighters[player];
  const base = { k: 'view' as const, player, playing, practice: s.practice, damage: s.run ? null : Math.round(f?.damage ?? 0), stocks: Math.max(0, f?.stocks ?? 0) };
  if (player === null) return { ...base, title: 'Watching', detail: 'Two are playing already' };
  if (playing && s.run) return { ...base, title: s.phase === 'over' ? clockText(s.run.ticks) : player ? 'Watching' : `${howMany(s.run)} left`, detail: s.phase === 'over' ? 'All of them!' : '' };
  if (playing) return { ...base, title: s.phase === 'over' ? (s.winner === player ? 'You win!' : s.winner === null ? 'Both out!' : 'Out!') : '', detail: '' };
  const foe = names[other(player)];
  return players > 1 ? { ...base, title: 'Ready to fight', detail: `Against ${foe ?? `player ${other(player) + 1}`}` } : { ...base, title: 'You’re on the slab', detail: 'Start with the Sandbag, or wait for somebody' };
}
