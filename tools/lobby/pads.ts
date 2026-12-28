/** What a gamepad at the big screen does in the lobby. It says the same things as a phone, so everything a host can do works. Pure. */
import type { PadKey, Way } from '../../src/motion/gamepad.ts';
import { keyWords, type Half } from '../../src/motion/keyboard.ts';
import { gameBy, POSTERS, posterSlug } from './games.ts';
import { beside } from './layout.ts';
import type { ToLobby } from './protocol.ts';
import { ahead, canLineUp, person, running, type Room } from './room.ts';
import { alwaysNow, menuFor, optionsNow, shortOf } from './text.ts';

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
  /** Null opens or closes the settings, which only this gamepad has to know. */
  say: ToLobby | null;
}
export interface PadMenu {
  /** Set while the cross goes from poster to poster: the one they are at, or null before their vote. The rows are only for reading then. */
  poster?: string | null;
  rows: readonly Row[];
  keys: readonly Key[];
}

const LETTERS: Partial<Record<PadKey, string>> = { a: 'A', b: 'B', x: 'X', y: 'Y', start: 'Start' };
/** "A: Start". When a second key does the same, it goes without saying. `half` is for somebody at the keyboard, where Esc opens the menu. */
export function keyTexts({ poster, keys }: PadMenu, half?: Half): string[] {
  const words = (button: string) => (!half ? button : button === 'Start' ? 'Esc' : keyWords(half, button));
  return [
    ...(poster === undefined ? [] : [`${words('Stick')}: Pick a game`]),
    ...keys.filter(({ does }, i) => keys.findIndex((k) => k.does === does) === i).map(({ key, does }) => `${words(LETTERS[key] ?? key)}: ${does}`),
  ];
}

/** The one `by` places further, and round again at the end. */
const next = <T>(list: readonly T[], now: number, by: number): T => list[(now + by + list.length) % list.length]!;

const both = (does: string, say: ToLobby): Key[] => [{ key: 'a', does, say }, { key: 'start', does, say }];

function options(r: Room): Row[] {
  return [...(optionsNow(r) ?? []), ...alwaysNow(r)].map(({ of, option, value }) => {
    const at = option.values.findIndex((v) => v.value === value);
    return { name: option.name, value: option.values[at]?.name ?? '', turn: (by) => ({ r: 'option', game: of, id: option.id, value: next(option.values, at, by).value }) };
  });
}

/** What this person can do with their gamepad now. `settings` is whether they have opened those in the lobby. */
export function padMenu(r: Room, n: number, settings = false): PadMenu {
  const host = r.host === n;
  const game = gameBy(ahead(r) ?? r.pick);
  if (r.lineup) {
    const [mine, done] = [r.lineup.includes(n), r.lineup.length > 0];
    const press: Key[] = mine ? [] : (['a', 'b', 'x'] as const).map((key) => ({ key, does: 'I’m in', say: { r: 'here' } }));
    const end: Key[] = done ? (['y', 'start'] as const).map((key) => ({ key, does: 'Done', say: { r: 'lineup', to: 'done' } })) : [];
    return { rows: [], keys: [...press, ...(host ? [...end, ...(mine ? [{ key: 'b' as const, does: 'Cancel', say: { r: 'lineup' as const, to: 'cancel' as const } }] : [])] : [])] };
  }
  const out = person(r, n)?.out;
  const start = (does: string) => (ahead(r) && !shortOf(r, game) ? both(does, { r: 'start' }) : []);
  if (r.phase === 'choose') {
    const poster = r.voting ? (person(r, n)?.vote ?? null) : posterSlug(r.pick);
    if (!host) return { ...(r.voting && { poster }), rows: [], keys: out ? [{ key: 'a', does: 'Play', say: { r: 'here' } }] : [] };
    if (settings) return { rows: options(r), keys: [...start('Start'), { key: 'b', does: 'Done', say: null }, { key: 'x', does: 'Done', say: null }, ...(canLineUp(r) ? [{ key: 'y' as const, does: 'Recalibrate players', say: { r: 'lineup' as const, to: 'open' as const } }] : [])] };
    return { poster, rows: options(r), keys: [...start('Start'), { key: 'x', does: 'Settings', say: null }, { key: 'y', does: r.voting ? 'End the vote' : 'Hold a vote', say: { r: 'voting', on: !r.voting } }, ...(out ? [{ key: 'b' as const, does: 'Stop sitting out', say: { r: 'here' as const } }] : [])] };
  }
  const back: Key = { key: 'b', does: 'Back to the lobby', say: { r: 'back' } };
  if (r.phase === 'over' && r.outer) return { rows: [], keys: [] };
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

const SLUGS = POSTERS.map((p) => p.slug);

/** The cross: another poster, or in a menu with its mark on row `at`, another row or something to say. */
export function stepIn(menu: PadMenu, at: number, way: Way): { at: number; say: ToLobby | null } {
  if (menu.poster !== undefined) {
    const to = menu.poster === null ? SLUGS[0]! : beside(SLUGS, menu.poster, way);
    return { at, say: to === menu.poster ? null : { r: 'choose', game: to } };
  }
  const last = menu.rows.length - 1;
  const row = Math.min(at, last);
  if (last < 0) return { at: 0, say: null };
  if (way === 'up' || way === 'down') return { at: Math.max(0, Math.min(last, row + (way === 'up' ? -1 : 1))), say: null };
  return { at: row, say: menu.rows[row]!.turn(way === 'left' ? -1 : 1) };
}
