import { expect, it } from 'vitest';
import { dice } from '../../src/motion/com-testing.ts';
import { Sitter } from './com.ts';
import { initial, isRight, reduce, type Event, type State } from './game.ts';

/** Plays words with nobody but computers, and counts what came of them. */
function evening(players: number, games: number) {
  const roll = dice(players);
  let [words, wrong, lies, named, chances] = [0, 0, 0, 0, 0];
  for (let game = 0; game < games; game++) {
    let now = 0;
    let s: State = initial({ rounds: '5', pace: 'normal' }, now);
    const act = (event: Event) => (s = reduce(s, event, now));
    for (let seat = 0; seat < players; seat++) act({ k: 'join', seat, name: `P${seat}` });
    act({ k: 'start', seed: Math.floor(roll() * 1e9) });
    const coms = Array.from({ length: players }, () => new Sitter('normal', roll));
    while (s.phase !== 'end' && now < 600_000) {
      now += 40;
      const before = s.phase;
      act({ k: 'tick' });
      coms.forEach((com, seat) => {
        for (const msg of com.think(s, seat)) {
          if (msg.k === 'finger') act({ k: 'finger', seat, at: { x: msg.x, y: msg.y } });
          else if (msg.k === 'call' || msg.k === 'vote' || msg.k === 'claim') act({ ...msg, seat });
        }
      });
      if (before !== 'accuse' || s.phase !== 'reveal' || !s.word!.fakes.length) continue;
      const w = s.word!;
      words++;
      if (!isRight(w)) wrong++;
      if (w.got === w.lie) lies++;
      const honest = w.circle.filter((seat) => !w.fakes.includes(seat));
      named += honest.filter((seat) => typeof s.votes[seat] === 'number' && w.fakes.includes(s.votes[seat])).length / honest.length;
      chances += w.fakes.length / (players - 1);
    }
    expect(s.phase).toBe('end');
  }
  return { wrong: wrong / words, lies: lies / wrong, named: named / words, chance: chances / words };
}

// The whole game rests on this: a fake can win, can lose, and can be found out.
it.each([3, 5, 8])('is about as easy to fake as to get right with %i of them, and they name the fake more often than by luck', (players) => {
  const { wrong, lies, named, chance } = evening(players, 24);
  expect(wrong).toBeGreaterThan(0.33);
  expect(wrong).toBeLessThan(0.7);
  // It ends on the letter somebody wanted, not on one in between.
  expect(lies).toBeGreaterThan(0.9);
  expect(named).toBeGreaterThan(chance);
  expect(named).toBeLessThan(0.8);
});
