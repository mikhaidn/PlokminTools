import { expect, it } from 'vitest';
import { HEXAGON, settled, table } from './fixtures.ts';
import { act, freshTable, stepTable, type Table } from './table.ts';
import { feltBy, packTable, readFromPhone, readToPhone, type PhoneView } from './wire.ts';

const over = (t: Table | null, more: object = {}) => JSON.parse(JSON.stringify({ k: 'view', player: 1, phase: 'play', name: 'Ana', tick: 900, seed: 5, speed: 0.03, seen: -1, place: null, title: '', detail: '', table: t && packTable(t), ...more })) as object;
const read = (t: Table | null, more?: object) => readToPhone(over(t, more)) as PhoneView | null;

it('a table arrives as it was', () => {
  const lit = stepTable(settled(HEXAGON, { due: [{ balls: 3, trick: true, at: 950 }] }), { tick: 900, seed: 5, speed: 0.03 }).table;
  for (const t of [freshTable(5), act(freshTable(5), { do: 'turn', by: -1 }), act(freshTable(5), { do: 'drop' }), lit, settled(table('012', '88'))]) {
    const { lock, resets, tally, ...own } = t;
    void [lock, resets, tally];
    expect(read(t)!.table).toEqual(own);
  }
  expect(read(null)).toMatchObject({ table: null, name: 'Ana' });
});

it('nonsense from the screen is nothing', () => {
  const good = over(freshTable(5)) as { table: Record<string, unknown> };
  expect(readToPhone(good)).not.toBeNull();
  const bad: Record<string, unknown>[] = [{ phase: 'x' }, { balls: [1, 2] }, { balls: [1, 9, 0] }, { balls: [1, 1, 1] }, { piece: { x: 99 } }, { lean: 0 }, { groups: [{ c: 1, spots: [], outline: [], shape: null }] }, { due: [{ balls: -1 }] }];
  for (const part of bad) expect(readToPhone({ ...good, table: { ...good.table, ...part } })).toBeNull();
  for (const more of [{ player: 8 }, { phase: 'later' }, { speed: 'fast' }, { title: 5 }]) expect(readToPhone({ ...good, ...more })).toBeNull();
  for (const data of [null, 5, 'view', {}, { k: 'pong', at: 1 }]) expect(readToPhone(data)).toBeNull();
});

it('nonsense from a phone is nothing', () => {
  const say = (a: object, more = {}) => readFromPhone({ k: 'act', seq: 3, at: 12.5, act: a, ...more });
  expect(say({ do: 'shift', by: -2 })).toEqual({ k: 'act', seq: 3, at: 12.5, act: { do: 'shift', by: -2 } });
  expect(say({ do: 'drop' }, { at: null })).not.toBeNull();
  for (const a of [{ do: 'shift', by: 0 }, { do: 'shift', by: 0.5 }, { do: 'shift', by: 1e9 }, { do: 'turn', by: 2 }, { do: 'win' }, { do: 'soft' }]) expect(say(a)).toBeNull();
  expect(say({ do: 'drop' }, { seq: -1 })).toBeNull();
  expect(readFromPhone(null)).toBeNull();
});

it('a phone shakes for what happens, once, and hardest for the worst', () => {
  const calm = read(freshTable(5))!;
  const lit = read(stepTable(settled(HEXAGON), { tick: 900, seed: 5, speed: 0.03 }).table)!;
  const out = read({ ...settled(table('0')), phase: 'out' })!;
  expect(feltBy(null, calm)).toBe(0);
  expect(feltBy(calm, lit)).toBeGreaterThan(0);
  expect(feltBy(lit, lit)).toBe(0);
  expect(feltBy(lit, out)).toBe(1);
});
