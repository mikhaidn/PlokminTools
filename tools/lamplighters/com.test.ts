import { describe, expect, it } from 'vitest';
import { dice, seated } from '../../src/motion/com-testing.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { comWalker, pickFor, worthOf } from './com.ts';
import * as T from './town.ts';
import { choiceFor, readAsk, type Choice } from './view.ts';

const name = (seat: Seat) => `Player ${seat + 1}`;
const nobody = () => false;
const begin = (players: number, luck = 7) => T.step(T.newTown(), { k: 'start', players: [...Array(players).keys()], rounds: 4, luck });

/** What the screen does with what a phone asks for. */
function answer(t: T.Town, seat: Seat, data: unknown): T.Town {
  const ask = readAsk(data);
  const choice = choiceFor(t, seat, name);
  if (ask?.k === 'throw') return T.step(t, { k: 'throw', seat });
  if (ask?.k !== 'pick' || !choice || choice.k === 'throw') throw new Error('Nobody asked for that');
  return T.step(t, choice.k === 'take' ? { k: 'take', seat, way: ask.i } : { k: choice.k, seat, whom: choice.whom[ask.i]! });
}

describe('a computer player in the town', () => {
  it('does everything that there is to do, in its own time', () => {
    for (let luck = 1; luck < 6; luck++) {
      let t = begin(4, luck);
      const done = new Set<string>();
      const hands = [1, 2, 3].map((seat) =>
        seated(comWalker(() => ({ town: t, real: (s) => s === 0 }), dice(luck + seat)), seat, 'normal', {
          tell: (data) => {
            done.add(choiceFor(t, seat, name)!.k);
            t = answer(t, seat, data);
          },
        }),
      );
      let clock = 0;
      for (let i = 0; t.phase !== 'over' && i < 2000; i++) {
        // Long enough for everybody to have made up their mind.
        for (let ms = 0; ms < 8000; ms += 100) for (const think of hands) think((clock += 100 / 3));
        for (const seat of [1, 2, 3]) expect(choiceFor(t, seat, name)).toBeNull();
        t = T.step(t, t.phase === 'aside' ? { k: 'result', result: { winners: [t.players[0]!], scores: new Map() } } : { k: 'next' });
      }
      expect(t.phase).toBe('over');
      expect(done).toContain('throw');
      expect(done).toContain('take');
    }
  });

  it('waits for as long as nobody real is there', () => {
    let t = T.step(T.step(begin(3), { k: 'next' }), { k: 'away', seat: 0 });
    const asked: unknown[] = [];
    const think = seated(comWalker(() => ({ town: t, real: (s) => s === 0 }), dice(1)), 1, 'hard', { tell: (data) => asked.push(data) });
    for (let ms = 0; ms < 10_000; ms += 100) think(ms);
    expect(asked).toEqual([]);
    t = T.step(t, { k: 'join', seat: 0 });
    for (let ms = 10_000; ms < 20_000; ms += 100) think(ms);
    expect(asked).toEqual([{ k: 'throw' }]);
  });

  it('would rather have the cat’s lamp, or one of somebody else’s, than any other', () => {
    const t = begin(2);
    const [a, b] = [...t.lamps.keys()].filter((at) => at !== t.cat);
    expect(worthOf(t, 0, [t.cat])).toBeGreaterThan(worthOf(t, 0, [a!]));
    const taken = { ...t, lamps: new Map(t.lamps).set(b!, { owner: 1, price: 5 }) };
    expect(worthOf(taken, 0, [b!])).toBeGreaterThan(worthOf(taken, 0, [a!]));
    const choice: Choice = { k: 'take', ways: [[a!], [t.cat]].map((way) => ({ way, title: '', detail: '' })) };
    expect(pickFor(t, 0, choice, 'hard', dice(1), nobody)).toBe(1);
    // Somebody who isn't good at this takes the other one now and then.
    const roll = dice(2);
    expect(new Set(Array.from({ length: 40 }, () => pickFor(t, 0, choice, 'easy', roll, nobody)))).toEqual(new Set([0, 1]));
  });

  it('duels with somebody real if it can, and else with whoever is ahead', () => {
    let t = begin(4);
    t = { ...t, lamps: new Map(t.lamps).set([...t.lamps.keys()][0]!, { owner: 3, price: 10 }) };
    const choice: Choice = { k: 'challenge', whom: [0, 2, 3] };
    for (let seed = 0; seed < 20; seed++) {
      expect(pickFor(t, 1, choice, 'easy', dice(seed), (s) => s === 0)).toBe(0);
      expect(pickFor(t, 1, choice, 'hard', dice(seed), nobody)).toBe(2);
    }
  });
});
