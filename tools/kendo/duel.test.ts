import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import type { Cut, Guard } from './blade.ts';
import { CLASH, initialDuel, isOpen, matchOver, OPEN, stepDuel, TRAVEL, WIN_AT, type DuelState } from './duel.ts';
import type { Config, Input, Player } from './rules.ts';

const versus: Config = { mode: 'versus', level: 'keen' };
const cut = (player: Player, way: Cut, peak = 0): Input => ({ k: 'cut', player, cut: way, power: 0.5, peak });
const guard = (player: Player, g: Guard | null): Input => ({ k: 'guard', player, guard: g });

function run(s: DuelState, ticks: number, inputs: Record<number, Input[]> = {}): DuelState {
  for (let i = 0; i < ticks; i++) s = stepDuel(s, inputs[i] ?? []);
  return s;
}
function begun(config = versus, seed = 1): DuelState {
  let s = stepDuel(initialDuel(seed, config), [{ k: 'start' }]);
  while (s.phase !== 'fight') s = stepDuel(s, []);
  return s;
}

describe('a duel for two', () => {
  it('scores a cut nobody stops, when it lands', () => {
    const s = run(begun(), TRAVEL - 1, { 0: [cut(0, 'down')] });
    expect(s.score).toEqual([0, 0]);
    expect(stepDuel(s, [])).toMatchObject({ phase: 'point', score: [1, 0], last: { kind: 'hit', by: 0, cut: 'down', gap: null } });
  });

  it('ignores cuts made before "begin"', () => {
    const early = stepDuel(stepDuel(initialDuel(1, versus), [{ k: 'start' }]), [cut(0, 'down')]);
    expect(early.fighters[0].cut).toBeNull();
  });

  it.each([
    ['down', 'head'],
    ['left', 'left'],
    ['right', 'right'],
  ] as const)('stops a cut %s with the guard on that line, even one raised after it began', (way, g) => {
    const s = run(begun(), TRAVEL, { 0: [cut(1, way)], 20: [guard(0, g)] });
    expect(s).toMatchObject({ phase: 'fight', score: [0, 0], last: { kind: 'block', by: 1 } });
    expect(isOpen(s, 1)).toBe(true);
    const wrong = run(begun(), TRAVEL, { 0: [cut(1, way)], 20: [guard(0, g === 'head' ? 'left' : 'head')] });
    expect(wrong.score).toEqual([0, 1]);
  });

  it('leaves a blocked attacker open to a strike back, but not for ever', () => {
    const blocked = run(begun(), TRAVEL, { 0: [guard(0, 'head'), cut(1, 'down')] });
    // Neither cutting again nor guarding helps while open.
    expect(run(blocked, 40, { 1: [cut(1, 'down'), guard(1, 'left')], 2: [cut(0, 'left')] }).score).toEqual([1, 0]);
    const later = run(blocked, OPEN + 1);
    expect(isOpen(later, 1)).toBe(false);
    expect(run(later, 40, { 0: [guard(1, 'left')], 1: [cut(0, 'left')] }).score).toEqual([0, 0]);
  });

  it('clashes when both cut together, and nobody scores', () => {
    const s0 = begun();
    const s = run(s0, 60, { 0: [cut(0, 'down', s0.tick + 0.5)], [CLASH]: [cut(1, 'left', s0.tick + CLASH + 0.5)] });
    expect(s).toMatchObject({ phase: 'fight', score: [0, 0], last: { kind: 'clash', by: 0, cut: 'down' } });
    expect(s.last!.gap).toBeCloseTo((CLASH * 1000) / 120);
  });

  it('gives it to whoever was clearly first, and says by how much', () => {
    const s0 = begun();
    const s = run(s0, 60, { 0: [guard(0, 'head'), cut(1, 'down', s0.tick)], 18: [cut(0, 'left', s0.tick + 18)] });
    // Player 1 had the right guard, but gave it up to cut.
    expect(s).toMatchObject({ score: [0, 1], last: { kind: 'hit', by: 1 } });
    expect(s.last!.gap).toBeCloseTo(150);
  });

  it('is over at two points', () => {
    let s = begun();
    for (let n = 1; n <= WIN_AT; n++) {
      while (s.phase !== 'fight') s = stepDuel(s, []);
      s = run(s, TRAVEL, { 0: [cut(1, 'right')] });
      expect(s.score).toEqual([0, n]);
    }
    expect(matchOver(s)).toBe(true);
    s = run(s, 400);
    expect(s).toMatchObject({ phase: 'idle', score: [0, 2] });
  });
});

describe('who was first', () => {
  /** Two phones' cuts reach the screen `lag` ticks late, in the given order. */
  function play(moves: { player: Player; tick: number; arrives: number; way: Cut }[]): DuelState {
    const s0 = begun();
    const sim = new Rollback<DuelState, Input>(s0, stepDuel, 90);
    for (let t = 0; t < 200; t++) {
      moves.forEach((m, seq) => m.arrives === t && sim.add({ tick: m.tick, source: `phone-${m.player}`, seq, data: cut(m.player, m.way, s0.tick + m.tick) }));
      sim.advance();
    }
    return sim.state;
  }

  it('depends on when each cut was made, not on when it arrived', () => {
    const onTime = play([{ player: 0, tick: 50, arrives: 50, way: 'down' }, { player: 1, tick: 65, arrives: 65, way: 'left' }]);
    const slowPhone = play([{ player: 0, tick: 50, arrives: 110, way: 'down' }, { player: 1, tick: 65, arrives: 66, way: 'left' }]);
    expect(onTime.score).toEqual([1, 0]);
    expect(slowPhone).toEqual(onTime); // even though player 2's cut had already landed on screen
  });

  it('turns a point back into a clash when the other cut turns up late', () => {
    expect(play([{ player: 0, tick: 50, arrives: 50, way: 'down' }, { player: 1, tick: 55, arrives: 100, way: 'left' }])).toMatchObject({ score: [0, 0], last: { kind: 'clash' } });
  });
});

describe('the practice opponent', () => {
  const practice = (level: Config['level']): Config => ({ mode: 'practice', level });

  it('attacks someone who does nothing, after raising its sword where they can see it', () => {
    let s = begun(practice('calm'));
    let raisedFor = 0;
    while (s.phase === 'fight') {
      if (s.bot.raised) raisedFor = s.tick - s.bot.raised.at;
      s = stepDuel(s, []);
    }
    expect(s.last).toMatchObject({ kind: 'hit', by: 1 });
    expect(raisedFor).toBeGreaterThan(70);
  });

  it('can be beaten by cutting as it raises its sword', () => {
    let s = begun(practice('calm'));
    while (!s.bot.raised) s = stepDuel(s, []);
    expect(run(s, 40, { 0: [cut(0, 'left')] }).score).toEqual([1, 0]);
  });

  /** How often it scores first against someone who cuts every second or so and never guards. */
  function lossRate(level: Config['level']): number {
    let lost = 0;
    for (let seed = 0; seed < 300; seed++) {
      let s = begun(practice(level), seed * 7919);
      let next = s.tick + 60 + (seed % 90);
      while (s.phase === 'fight' && s.tick < 20_000) {
        const go = s.tick >= next;
        if (go) next = s.tick + 110 + ((seed * 31 + s.tick) % 90);
        s = stepDuel(s, go ? [cut(0, (['down', 'left', 'right'] as const)[(seed + s.tick) % 3]!)] : []);
      }
      if (s.last?.by === 1) lost++;
    }
    return lost / 300;
  }

  it('gets harder by level', () => {
    const [calm, keen, fierce] = [lossRate('calm'), lossRate('keen'), lossRate('fierce')];
    expect(calm).toBeLessThan(keen);
    expect(keen).toBeLessThan(fierce);
    expect(calm).toBeLessThan(0.4);
  });
});
