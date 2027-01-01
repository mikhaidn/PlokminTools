import { describe, expect, it } from 'vitest';
import { initialGame, type Lane, type Outcome } from './game.ts';
import { KANA } from './kana.ts';
import { FLASH_EVERY_MS, Flashes, heat, HOLD_MS, lagAt, LATE_MS, Replay, shoutFor } from './moments.ts';

const state = initialGame({ mode: 'together', players: 2, frames: 10 });
const lane = (outcome: Partial<Outcome>, faced = 10): Lane => ({ ...state.lanes[0]!, phase: 'clear', speed: 8, faced, outcome: { kind: 'pins', pins: 0, streak: 0, ...outcome } });

describe('time', () => {
  it('stands still, then goes on slowly, then catches up without ever running backwards', () => {
    expect(lagAt(0)).toBe(0);
    expect(lagAt(HOLD_MS - 1)).toBe(HOLD_MS - 1);
    let seen = -1;
    for (let ms = 0; ms < LATE_MS + 100; ms += 4) {
      const shown = ms - lagAt(ms);
      expect(shown).toBeGreaterThanOrEqual(seen);
      seen = shown;
    }
    expect(lagAt(LATE_MS - 20)).toBeGreaterThan(0);
    expect(lagAt(LATE_MS + 1)).toBe(0);
  });

  it('looks back at what was drawn then', () => {
    const replay = new Replay();
    for (let tick = 0; tick < 400; tick += 2) replay.add({ tick, part: 0.5, lane: { ...state.lanes[0]!, since: tick } });
    expect(replay.before(0).tick).toBe(398);
    // 100 ms are 12 ticks.
    expect(replay.before(100).lane.since).toBe(386);
    // No further back than it remembers.
    expect(replay.before(60_000).tick).toBeGreaterThan(200);
  });
});

it('flashes once in a while, however many lanes are hit', () => {
  const flashes = new Flashes();
  const given = Array.from({ length: 60 }, (_, i) => i * 100).filter((now) => flashes.take(now));
  expect(given).toEqual([0, 1500, 3000, 4500]);
  expect(FLASH_EVERY_MS).toBeGreaterThanOrEqual(1000);
});

describe('words', () => {
  const text = (outcome: Partial<Outcome>, faced?: number) => shoutFor(lane(outcome, faced))?.text;
  it('fit the ball', () => {
    expect([1, 2, 3, 4].map((streak) => text({ kind: 'strike', pins: 10, streak }))).toEqual(['STRIKE!', 'DOUBLE!!', 'TURKEY!!!', '4 IN A ROW!!!']);
    expect(text({ kind: 'spare', pins: 3 }, 3)).toBe('NICE SPARE!');
    expect([9, 8, 5, 1, 0].map((pins) => text({ pins }))).toEqual(['NICE!', 'NICE!', 'NOT BAD!', 'HMM…', 'MISSED…']);
    expect([2, 1].map((pins) => text({ pins }, 3))).toEqual(['SO CLOSE!', 'OH WELL…']);
    expect(shoutFor(lane({ pins: 1 }))?.detail).toBe('1 pin · 29 km/h');
    expect(shoutFor({ ...lane({}), phase: 'ready' })).toBeNull();
  });

  it('can all be drawn', () => {
    const kinds = ['strike', 'spare', 'gutter', 'split', 'pins'] as const;
    for (const kind of kinds) for (const streak of [1, 2, 3]) for (const pins of [0, 9]) for (const c of shoutFor(lane({ kind, pins, streak }))!.kana) expect(KANA[c], c).toBeDefined();
  });
});

it('knows who is on fire', () => {
  const after = (...rolls: number[]) => heat({ ...state, rolls: [rolls, []] }, 0);
  expect(after()).toBe(0);
  expect(after(10, 10)).toBe(2);
  expect(after(10, 3)).toBe(0);
  expect(after(0, 10)).toBe(0); // a spare
  expect(after(0, 10, 10)).toBe(1);
});
