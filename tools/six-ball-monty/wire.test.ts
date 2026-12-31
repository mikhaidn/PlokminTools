import { expect, it } from 'vitest';
import { Cast } from '../../src/motion/cast.ts';
import { Mirror } from '../../src/motion/mirror.ts';
import { MOST_GAME_DATA } from '../../src/motion/protocol.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import { HEXAGON, settled, table } from './fixtures.ts';
import { initialMatch, stepMatch, type Input, type Match, type MatchEvent } from './match.ts';
import { Monty } from './monty.ts';
import { ROWS } from './rack.ts';
import { act, freshTable, MS_PER_TICK, stepTable, type Table } from './table.ts';
import { feltBy, packMatch, readFromPhone, readInput, readMatch, readToPhone } from './wire.ts';

const started = stepMatch(initialMatch(), [{ k: 'start', kinds: ['person', 'monty'], pace: 'normal', seed: 5 }]);
const having = (t: Table): Match => ({ ...started, phase: 'play', events: [], sides: started.sides.map((side) => ({ ...side, table: t })) });
const packed = (m: Match) => JSON.parse(JSON.stringify(packMatch(m))) as Record<string, unknown>;

it('a match arrives as it was', () => {
  const lit = stepTable(settled(HEXAGON, { due: [{ balls: 3, trick: true, at: 950 }] }), { tick: 900, seed: 5, speed: 0.03 }).table;
  for (const t of [freshTable(5), act(freshTable(5), { do: 'turn', by: -1 }), act(freshTable(5), { do: 'drop' }), lit, settled(table('012', '88'))]) expect(readMatch(packed(having(t)))).toEqual(having(t));
  expect(readMatch(packed(initialMatch()))).toEqual(initialMatch());
});

it('eight full tables fit into one message', () => {
  const full = settled(table(...Array.from({ length: ROWS - 8 }, (_, r) => (r % 2 ? '34012340' : '012340123'))));
  const heavy = { ...full, board: full.board.map((ball, i) => ball && { ...ball, id: 1_000_000 + i }) };
  const m = { ...having(heavy), sides: Array.from({ length: 8 }, () => ({ ...started.sides[0]!, table: heavy })) };
  expect(JSON.stringify(packMatch(m)).length).toBeLessThan(MOST_GAME_DATA / 2);
});

it('nonsense from the screen is nothing', () => {
  const good = packed(having(freshTable(5)));
  const [side] = good.sides as { table: object }[];
  expect(readMatch(good)).not.toBeNull();
  const bad: Record<string, unknown>[] = [{ phase: 'x' }, { balls: [1, 2] }, { balls: [1, 9, 0] }, { balls: [1, 1, 1] }, { piece: { x: 99 } }, { lean: 0 }, { groups: [{ c: 1, spots: [], outline: [], shape: null }] }, { due: [{ balls: -1 }] }, { tally: {} }];
  for (const part of bad) expect(readMatch({ ...good, sides: [{ ...side, table: { ...side!.table, ...part } }] })).toBeNull();
  for (const more of [{ phase: 'later' }, { pace: 'warp' }, { sides: [] }, { sides: [{ ...side, kind: 'dog' }] }, { tick: 0.5 }]) expect(readMatch({ ...good, ...more })).toBeNull();

  const view = { k: 'view', player: 1, players: 2, names: ['Ana', null], shared: false, results: [{ name: 'Ana', player: 0, place: 1, wins: 3, popped: 40, shapes: 2, sent: 10, chain: 3 }, { name: 'Monty', player: null, place: 2, wins: 0, popped: 6, shapes: 0, sent: 0, chain: 1 }] };
  expect(readToPhone(view)).toEqual(view);
  for (const more of [{ player: 8 }, { names: 'Ana' }, { names: [5] }, { shared: 1 }, { results: null }, { results: [{ ...view.results[0], wins: -1 }] }, { results: [{ ...view.results[0], player: 9 }] }]) expect(readToPhone({ ...view, ...more })).toBeNull();
  for (const data of [null, 5, 'view', {}, { k: 'pong', at: 1 }, { k: 'feel', force: 2 }]) expect(readToPhone(data)).toBeNull();

  for (const input of [{ k: 'stop' }, { k: 'act', player: 7, act: { do: 'drop' } }, { k: 'start', kinds: ['person', 'monty'], pace: 'easy', seed: 3 }]) expect(readInput(input)).toEqual(input);
  for (const input of [null, {}, { k: 'act', player: 8, act: { do: 'drop' } }, { k: 'act', player: 0, act: {} }, { k: 'start', kinds: [], pace: 'easy', seed: 3 }, { k: 'start', kinds: ['cat'], pace: 'easy', seed: 3 }]) expect(readInput(input)).toBeNull();
});

it('nonsense from a phone is nothing', () => {
  const say = (a: object, more = {}) => readFromPhone({ k: 'act', seq: 3, at: 12.5, act: a, ...more });
  expect(say({ do: 'shift', by: -2 })).toEqual({ k: 'act', seq: 3, at: 12.5, act: { do: 'shift', by: -2 } });
  expect(say({ do: 'drop' }, { at: null })).not.toBeNull();
  for (const a of [{ do: 'shift', by: 0 }, { do: 'shift', by: 0.5 }, { do: 'shift', by: 1e9 }, { do: 'turn', by: 2 }, { do: 'win' }, { do: 'soft' }]) expect(say(a)).toBeNull();
  expect(say({ do: 'drop' }, { seq: -1 })).toBeNull();
  expect(readFromPhone(null)).toBeNull();
});

it('a phone shakes hardest for the worst', () => {
  const e = (what: object) => feltBy({ id: '1/0', tick: 1, player: 0, ...what } as MatchEvent);
  expect(e({ kind: 'out' })).toBe(1);
  expect(e({ kind: 'pop', shape: 'line' })).toBeGreaterThan(e({ kind: 'pop', shape: null }));
  expect(e({ kind: 'land' })).toBe(0);
});

it('a phone that runs the match itself sees the same one, although it hears of everything late', () => {
  const LATE = 9;
  const sim = new Rollback<Match, Input>(initialMatch(), stepMatch, 30);
  const mail: { due: number; text: string }[] = [];
  let tick = 0;
  const cast = new Cast(sim, packMatch, (_, data) => mail.push({ due: tick + LATE, text: JSON.stringify(data) }));
  const mirror = new Mirror<Match, Input>(stepMatch, { state: readMatch, input: readInput }, MS_PER_TICK);
  cast.greet(0);
  const players = [new Monty('fierce'), new Monty('keen'), new Monty('calm')];
  let seq = 0;
  const say = (data: Input) => cast.add({ tick: sim.tick, source: 'screen', seq: seq++, data });
  const run = (ticks: number, quiet = false) => {
    for (const end = tick + ticks; tick < end; tick++) {
      while (mail[0] && mail[0].due <= tick) expect(mirror.hear(JSON.parse(mail.shift()!.text), tick * MS_PER_TICK)).toBe(true);
      if (sim.state.phase === 'play' && !quiet)
        players.forEach((monty, player) => {
          const side = sim.state.sides[player]!;
          const act = side.place === null && monty.tick(side.table);
          if (act) say({ k: 'act', player, act });
        });
      sim.advance();
      const time = (tick + 0.5) * MS_PER_TICK;
      cast.frame([0], { now: time, origin: 0 });
      mirror.goTo(time, time);
    }
  };
  say({ k: 'start', kinds: ['person', 'person', 'person'], pace: 'quick', seed: 11 });
  run(3000);
  run(2 * LATE, true);
  const { events, ...here } = mirror.state;
  const { events: there, ...real } = sim.state;
  expect(here).toEqual(real);
  expect(sim.state.sides[0]!.table.dealt).toBeGreaterThan(20);
  void [events, there];
});
