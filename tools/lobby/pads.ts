/** What a gamepad at the big screen does in the lobby. It says the same things as a phone, so everything a host can do works. Pure. */
import type { PadKey, Way } from '../../src/motion/gamepad.ts';
import { gameBy, POSTERS, posterBy, posterSlug } from './games.ts';
import type { ToLobby } from './protocol.ts';
import { ahead, person, running, type Room } from './room.ts';
import { menuFor, optionsNow, shortOf, soundNow } from './text.ts';

/** Something to go through with left and right. */
export interface Row {
  name: string;
  value: string;
  /** What to say to have the one before it, or the one after. */
  turn(by: -1 | 1): ToLobby;
}
export interface Key {
  key: PadKey;
  does: string;
  say: ToLobby;
}
export interface PadMenu {
  rows: readonly Row[];
  keys: readonly Key[];
}

const LETTERS: Partial<Record<PadKey, string>> = { a: 'A', b: 'B', x: 'X', y: 'Y', start: 'Start' };
/** "A: Start Kendo". Start does the same as A, so it goes without saying. */
export const keyTexts = (keys: readonly Key[]): string[] => keys.filter(({ key }) => key !== 'start' || !keys.some((k) => k.key === 'a')).map(({ key, does }) => `${LETTERS[key] ?? key}: ${does}`);

/** The one `by` places further, and round again at the end. */
const next = <T>(list: readonly T[], now: number, by: number): T => list[(now < 0 ? (by > 0 ? 0 : list.length - 1) : now + by + list.length) % list.length]!;

const both = (does: string, say: ToLobby): Key[] => [{ key: 'a', does, say }, { key: 'start', does, say }];

function options(r: Room): Row[] {
  return [...(optionsNow(r) ?? []), soundNow(r)].map(({ of, option, value }) => {
    const at = option.values.findIndex((v) => v.value === value);
    return { name: option.name, value: option.values[at]?.name ?? '', turn: (by) => ({ r: 'option', game: of, id: option.id, value: next(option.values, at, by).value }) };
  });
}

function posters(name: string, slug: string | null): Row {
  const at = POSTERS.findIndex((p) => p.slug === slug);
  return { name, value: POSTERS[at]?.name ?? 'Nothing yet', turn: (by) => ({ r: 'choose', game: next(POSTERS, at, by).slug }) };
}

/** What this person can do with their gamepad now. */
export function padMenu(r: Room, n: number): PadMenu {
  const host = r.host === n;
  const game = gameBy(ahead(r) ?? r.pick);
  const start = (does: string) => (ahead(r) && !shortOf(r, game) ? both(does, { r: 'start' }) : []);
  if (r.phase === 'choose') {
    const mine = person(r, n)?.vote ?? null;
    const rows = r.voting ? [posters('Your vote', mine && posterSlug(mine))] : host ? [posters('Play', posterBy(r.pick)?.slug ?? null), ...options(r)] : [];
    return { rows, keys: host ? [...start('Start'), { key: 'y', does: r.voting ? 'End the vote' : 'Hold a vote', say: { r: 'voting', on: !r.voting } }] : [] };
  }
  const back: Key = { key: 'b', does: 'Back to the lobby', say: { r: 'back' } };
  if (r.phase === 'over') return { rows: [], keys: host ? [...start('Play on'), back] : [] };
  const menu = menuFor(r, n);
  if (menu) {
    const [act] = menu.actions;
    return {
      rows: options(r),
      keys: [
        ...both(menu.close, { r: 'pause', on: false }),
        ...(menu.again?.enabled ? [{ key: 'y' as const, does: menu.again.text, say: { r: 'again' as const } }] : []),
        ...(act ? [{ key: 'x' as const, does: act.name, say: { r: 'act' as const, id: act.id } }] : []),
        back,
      ],
    };
  }
  if (r.phase === 'ready' && !r.paused) {
    if (r.seats.includes(n) && !r.ready.includes(n)) return { rows: [], keys: both('Ready', { r: 'ready' }) };
    return { rows: [], keys: host ? [...both('Start without waiting', { r: 'start' }), back] : [] };
  }
  return { rows: [], keys: host && running(r) ? [{ key: 'start', does: 'Menu', say: { r: 'pause', on: true } }] : [] };
}

/** The cross, in a menu with its mark on row `at`: another row, or something to say. */
export function stepIn(menu: PadMenu, at: number, way: Way): { at: number; say: ToLobby | null } {
  const last = menu.rows.length - 1;
  const row = Math.min(at, last);
  if (last < 0) return { at: 0, say: null };
  if (way === 'up' || way === 'down') return { at: Math.max(0, Math.min(last, row + (way === 'up' ? -1 : 1))), say: null };
  return { at: row, say: menu.rows[row]!.turn(way === 'left' ? -1 : 1) };
}
