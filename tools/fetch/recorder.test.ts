import { expect, it } from 'vitest';
import { body } from '../../src/camera/testing.ts';
import { Recorder } from './recorder.ts';

it('keeps the last twenty seconds, small enough to paste', () => {
  const recorder = new Recorder();
  for (let i = 0; i < 30 * 40; i++) recorder.see(i % 50 ? body() : null, i * 33, i % 3 ? 1.234 : null);
  recorder.did({ k: 'dropped' }, 40_000);
  const text = recorder.text({ usual: 9 });
  const { usual, rows } = JSON.parse(text) as { usual: number; rows: unknown[][] };
  expect(usual).toBe(9);
  expect(rows[0]![0]).toBeGreaterThan(19_000);
  expect(rows.at(-1)![1]).toEqual({ k: 'dropped' });
  expect(rows[2]).toHaveLength(2 + 6 * 3);
  expect(text.length).toBeLessThan(80_000);
});
