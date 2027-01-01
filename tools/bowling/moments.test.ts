import { describe, expect, it } from 'vitest';
import { initialGame, type Lane, type Outcome } from './game.ts';
import { KANA } from './kana.ts';
import { throwBall } from './pins.ts';
import { FLASH_EVERY_MS, Flashes, heat, HOLD_MS, lagAt, LATE_MS, moveName, Replay, shoutFor, titleFor, wobbling } from './moments.ts';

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
    expect(shoutFor(lane({ pins: 9 }), 1)?.text).toBe('SO NICE!');
    // Whatever it shouts, what happened is in small letters.
    for (const seed of [0, 1, 2]) expect(shoutFor(lane({ kind: 'gutter' }), seed)?.detail).toContain('Gutter ball');
  });

  it('can all be drawn', () => {
    const kinds = ['strike', 'spare', 'gutter', 'split', 'pins'] as const;
    for (const kind of kinds) for (const streak of [1, 2, 3]) for (const pins of [0, 9]) for (const c of shoutFor(lane({ kind, pins, streak }))!.kana + 'ドンバンガンズドンドクンズバッキラーンドスン') expect(KANA[c], c).toBeDefined();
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

it('calls every throw something that fits it', () => {
  const name = (power: number, hook: number, { faced = 10, strikes = 0, seed = 0 } = {}) => {
    const ball = throwBall(power, 0, hook);
    return moveName({ ...state.lanes[0]!, phase: 'rolling', ball, speed: ball.vz, faced }, strikes, seed);
  };
  expect(name(1, 0)).toBe('METEOR CANNON');
  expect(name(0, 0)).toBe('GENTLE SNAIL OF DOOM');
  expect(name(0.5, -0.6)).toBe('CRESCENT MOON SPIRAL');
  expect(name(0.5, 0.6)).toBe('GALAXY BEND');
  expect(name(1, 0, { faced: 2 })).toBe('CLEAN-UP PROTOCOL');
  expect(name(0, 0, { strikes: 2 })).toBe('FORBIDDEN ART: TEN PIN ECLIPSE');
  expect(new Set(Array.from({ length: 12 }, (_, seed) => name(1, 0, { seed }))).size).toBeGreaterThan(2);
});

it('has a card for the start of a game and for the last frame', () => {
  const at = (rolls: number[], game = 1) => titleFor({ ...state, phase: 'playing', game, config: { ...state.config, frames: 3 }, rolls: [rolls, []] }, state.lanes[0]!);
  expect(at([])).toEqual({ small: 'EPISODE 1', big: 'THE PINS MUST FALL' });
  expect(at([], 2)?.small).toBe('EPISODE 2');
  expect(at([4])).toBeNull();
  expect(at([4, 4])).toBeNull();
  expect(at([4, 4, 10])?.big).toBe('FINAL FRAME');
  expect(at([4, 4, 10, 3])).toBeNull();
});

it('watches a pin that leans, once the ball is gone and few are left', () => {
  const pins = state.lanes[0]!.pins;
  const gone = { ...throwBall(1, 0, 0), gone: true };
  const few = pins.map((p) => ({ ...p, down: p.id > 1, tx: p.id === 1 ? -0.1 : 0 }));
  const rolling: Lane = { ...state.lanes[0]!, phase: 'rolling', ball: gone, pins: few };
  expect(wobbling(rolling)).toEqual({ id: 1, lean: -0.1 });
  expect(wobbling({ ...rolling, ball: { ...gone, gone: false } })).toBeNull();
  expect(wobbling({ ...rolling, pins })).toBeNull();
  expect(wobbling({ ...rolling, pins: few.map((p) => ({ ...p, tx: 0 })) })).toBeNull();
});
