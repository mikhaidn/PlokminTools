/** Every word on the screen and the phones that depends on how the play is going, and what is kept between visits. */
import type { Device } from './devices.ts';
import { BEAR, lastSet, type Play } from './play.ts';
import { LENGTHS, LEVELS, other, type Length, type Level, type Player } from './rules.ts';
import type { PhoneView } from './wire.ts';

/** What each player is called, or null for a place nobody has. */
export type Names = readonly [string | null, string | null];

export function deviceName(device: Device): string {
  if (device === 'keys') return 'keyboard';
  if (device === 'arrows') return 'arrow keys';
  if (device === 'touch') return 'this screen';
  return device.startsWith('pad') ? 'gamepad' : 'phone';
}

export const nameOf = (s: Pick<Play, 'fencers'>, p: Player, names: Names): string => (s.fencers[p].kind === 'understudy' ? 'Understudy' : (names[p] ?? `Player ${p + 1}`));

export interface Call {
  title: string;
  detail: string;
}

export function callFor(s: Play, names: Names): Call | null {
  if (s.phase === 'ready') return { title: `${nameOf(s, 0, names)} & ${nameOf(s, 1, names)}`, detail: 'First to their own exit' };
  if (s.phase === 'over' && s.winner !== null) return s.clock < BEAR.seen ? { title: `${nameOf(s, s.winner, names)} wins`, detail: 'Take a bow' } : { title: 'Exit, pursued', detail: `by a bear` };
  if (s.phase === 'play' && s.lead === null && s.time < 90) return { title: 'En garde!', detail: '' };
  return null;
}

const touches = (n: number): string => (n === 1 ? '1 touch' : `${n} touches`);
export function panelFor(s: Play, players: number, names: Names): { title: string; text: string; start: string } {
  const start = players > 1 ? 'Curtain up' : 'Rehearse';
  if (s.winner !== null) return { title: `${nameOf(s, s.winner, names)} got away`, text: `${nameOf(s, 0, names)} made ${touches(s.touches[0])}, ${nameOf(s, 1, names)} ${s.touches[1]}. Same again?`, start };
  if (players > 1) return { title: 'Both on stage', text: 'Touch the other, and you have the right of way: run for your exit before they drop in again.', start };
  return { title: 'Fence your way to the exit', text: 'A touch gives you the right of way: run for your exit before they drop in again. Alone, you rehearse with the understudy.', start };
}

/** What a phone shows. `player` is null while it has no part. */
export function viewFor(s: Play, player: Player | null, players: number, names: Names): PhoneView {
  const playing = s.phase !== 'idle';
  const f = s.fencers[player ?? 0];
  const base = { k: 'view' as const, player, playing, guard: f.guard, armed: f.armed || f.act === 'touched' || f.act === 'away', set: s.set, last: lastSet(s), lead: s.lead };
  if (player === null) return { ...base, title: 'Watching', detail: 'Two are on stage already' };
  if (s.phase === 'over') return { ...base, title: s.winner === player ? 'You got away!' : 'They got away', detail: s.winner === player ? 'Take a bow. Quickly.' : '' };
  if (playing) {
    const way = player === 0 ? 'right' : 'left';
    if (f.act === 'touched' || f.act === 'away' || f.act === 'enter') return { ...base, title: 'Touched!', detail: 'You drop in again in a moment' };
    if (s.lead === null) return { ...base, title: 'En garde', detail: `Your exit is on the ${way}` };
    return s.lead === player ? { ...base, title: 'Run!', detail: `Your exit is on the ${way}` } : { ...base, title: 'Stop them!', detail: '' };
  }
  if (players < 2) return { ...base, title: 'You’re on', detail: 'Rehearse with the understudy, or wait for somebody' };
  return { ...base, title: 'Ready', detail: `Against ${names[other(player)] ?? `player ${other(player) + 1}`}` };
}

export interface Settings {
  length: Length;
  level: Level;
}
export function readSettings(stored: string | null): Settings {
  let kept: Partial<Settings> | null = null;
  try {
    kept = JSON.parse(stored ?? 'null') as Partial<Settings> | null;
  } catch {
    // Then it starts over.
  }
  return { length: LENGTHS.find((n) => n === kept?.length) ?? 5, level: LEVELS.find((l) => l === kept?.level) ?? 'calm' };
}
