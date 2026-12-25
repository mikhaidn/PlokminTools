import { describe, expect, it } from 'vitest';
import { scoreCard } from './score.ts';

const totals = (rolls: number[], n = 10) => scoreCard(rolls, n).frames.map((f) => f.total);

describe('scoreCard', () => {
  it('scores the games everyone knows', () => {
    expect(scoreCard(Array(12).fill(10), 10).total).toBe(300);
    expect(scoreCard(Array(21).fill(5), 10).total).toBe(150);
    expect(scoreCard(Array(20).fill(0), 10).total).toBe(0);
    // X 7/ 9- X -8 8/ -6 X X X81
    const game = [10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1];
    expect(totals(game)).toEqual([20, 39, 48, 66, 74, 84, 90, 120, 148, 167]);
    expect(scoreCard(game, 10).next).toBeNull();
  });

  it('holds a total back until its bonus balls are in', () => {
    expect(totals([10, 4], 3)).toEqual([null, null, null]);
    expect(totals([10, 4, 3], 3)).toEqual([17, 24, null]);
    expect(totals([6, 4], 3)[0]).toBeNull();
    expect(totals([6, 4, 5], 3)[0]).toBe(15);
  });

  it('knows which ball is next and whether it faces a new rack', () => {
    expect(scoreCard([], 3).next).toEqual({ frame: 0, ball: 0, fresh: true });
    expect(scoreCard([7], 3).next).toEqual({ frame: 0, ball: 1, fresh: false });
    expect(scoreCard([10], 3).next).toEqual({ frame: 1, ball: 0, fresh: true });
    expect(scoreCard([0], 3).next).toEqual({ frame: 0, ball: 1, fresh: false }); // ten pins, but not a new rack
    expect(scoreCard([0, 10], 3).next).toEqual({ frame: 1, ball: 0, fresh: true });
  });

  it('gives extra balls in the last frame of a short game', () => {
    const upToLast = [3, 4, 5, 2];
    expect(scoreCard([...upToLast, 4, 5], 3).next).toBeNull();
    expect(scoreCard([...upToLast, 4, 6], 3).next).toEqual({ frame: 2, ball: 2, fresh: true });
    expect(scoreCard([...upToLast, 10], 3).next).toEqual({ frame: 2, ball: 1, fresh: true });
    expect(scoreCard([...upToLast, 10, 10], 3).next).toEqual({ frame: 2, ball: 2, fresh: true });
    expect(scoreCard([...upToLast, 10, 6], 3).next).toEqual({ frame: 2, ball: 2, fresh: false });
    expect(scoreCard([...upToLast, 10, 6, 4], 3)).toMatchObject({ total: 34, next: null });
    expect(scoreCard(Array(5).fill(10), 3).total).toBe(90);
  });

  it('writes the card the way an alley does', () => {
    const marks = (rolls: number[]) => scoreCard(rolls, 3).frames.map((f) => f.marks.join(' '));
    expect(marks([10, 0, 10, 10, 6, 4])).toEqual([' X', '– /', 'X 6 /']);
    expect(marks([9, 0, 0, 0, 0, 10, 10])).toEqual(['9 –', '– –', '– / X']);
    expect(marks([10, 10, 10, 10, 3])).toEqual([' X', ' X', 'X X 3']);
  });
});
