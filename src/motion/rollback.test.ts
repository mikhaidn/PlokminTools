import { describe, expect, it } from 'vitest';
import { Rollback, type TimedInput } from './rollback.ts';

/** Order-sensitive on purpose, so any replay mistake changes the result. */
const step = (s: number, inputs: readonly number[]) => inputs.reduce((n, i) => (n * 31 + i) % 1_000_003, (s * 7 + 1) % 1_000_003);

const inputs: TimedInput<number>[] = [
  { tick: 3, source: 'a', seq: 0, data: 5 },
  { tick: 3, source: 'b', seq: 0, data: 9 },
  { tick: 10, source: 'a', seq: 1, data: 2 },
  { tick: 11, source: 'b', seq: 1, data: 7 },
];

function onTime(): number {
  const r = new Rollback(1, step, 60);
  for (let t = 0; t < 40; t++) {
    for (const i of inputs) if (i.tick === t) r.add(i);
    r.advance();
  }
  return r.state;
}

describe('Rollback', () => {
  it('ends up the same however late and jumbled the inputs arrive', () => {
    const r = new Rollback(1, step, 60);
    r.advance(20);
    r.add(inputs[3]!);
    r.add(inputs[1]!);
    r.advance(10);
    r.add(inputs[0]!);
    r.add(inputs[2]!);
    r.advance(10);
    expect(r.state).toBe(onTime());
  });

  it('counts only the ticks it had to redo', () => {
    const r = new Rollback(1, step, 60);
    r.advance(20);
    expect(r.replayed).toBe(0);
    r.add({ tick: 15, source: 'a', seq: 0, data: 1 });
    void r.state;
    expect(r.replayed).toBe(5);
  });

  it('applies inputs for ticks still to come', () => {
    const r = new Rollback(1, step, 60);
    for (const i of inputs) r.add(i);
    r.advance(40);
    expect(r.state).toBe(onTime());
    expect(r.replayed).toBe(0);
  });

  it('ignores repeats and refuses inputs older than its history', () => {
    const r = new Rollback(1, step, 10);
    expect(r.add(inputs[0]!)).toBe('ok');
    expect(r.add(inputs[0]!)).toBe('duplicate');
    r.advance(30);
    const before = r.state;
    expect(r.oldest).toBe(20);
    expect(r.add({ tick: 19, source: 'a', seq: 9, data: 1 })).toBe('too-late');
    expect(r.state).toBe(before);
    expect(r.at(19)).toBeUndefined();
    expect(r.at(20)).toBeDefined();
  });
});
