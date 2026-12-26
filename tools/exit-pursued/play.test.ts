import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { bladeOf, initialPlay, lastSet, NEAR, OVER, present, READY, stepPlay, type Fencer, type Play } from './play.ts';
import { bit, HIGH, LOW, MID, REST, WALKS, type Button, type EventKind, type Guard, type Input, type Length, type Pad, type Player } from './rules.ts';
import { doorOf, floorAt, WIDE } from './stage.ts';

const press = (...names: Button[]): Pad => ({ ...REST, b: names.reduce((b, n) => b | bit(n), 0) });
const pad = (player: Player, change: Partial<Pad>): Input => ({ k: 'pad', player, pad: { ...REST, ...change } });

/** Two people, playing, put where a test wants them. */
function scene(a: Partial<Fencer> = {}, b: Partial<Fencer> = {}, rest: Partial<Play> = {}, length: Length = 5): Play {
  let s = stepPlay(initialPlay(), [{ k: 'start', kinds: ['person', 'person'], length, level: 'calm' }]);
  for (let i = 0; i < READY; i++) s = stepPlay(s, []);
  return { ...s, ...rest, fencers: [{ ...s.fencers[0], x: -30, ...a }, { ...s.fencers[1], x: 30, ...b }] };
}
function run(s: Play, ticks: number, script: Record<number, Input[]> = {}): { s: Play; heard: EventKind[] } {
  const heard: EventKind[] = [];
  for (let i = 0; i < ticks; i++) {
    s = stepPlay(s, script[i] ?? []);
    heard.push(...s.events.filter((e) => e.tick === s.tick).map((e) => e.kind));
  }
  return { s, heard };
}
const until = (s: Play, done: (s: Play) => boolean, most = 2000): Play => {
  for (let i = 0; i < most && !done(s); i++) s = stepPlay(s, []);
  expect(done(s)).toBe(true);
  return s;
};

describe('blades', () => {
  const lunge = (guard: Guard, against: Guard) => run(scene({ guard, x: -25 }, { guard: against, x: 25 }), 14, { 0: [{ k: 'pad', player: 0, pad: press('lunge') }] });

  it('a lunge touches whoever holds their blade at another height', () => {
    for (const [mine, theirs] of [[HIGH, MID], [MID, LOW], [LOW, HIGH]] as const) {
      const { s, heard } = lunge(mine, theirs);
      expect(heard).toContain('touch');
      expect(s.fencers[1].act).toBe('touched');
      expect(s.fencers[0].act).not.toBe('touched');
      expect(s.touches).toEqual([1, 0]);
    }
  });

  it('the same height parries it, and leaves the one who lunged open', () => {
    const { s, heard } = lunge(MID, MID);
    expect(heard).toContain('clash');
    expect(heard).not.toContain('touch');
    expect(s.fencers[0]).toMatchObject({ act: 'stagger' });
    expect(bladeOf(s.fencers[0])).toBeNull();
    expect(present(s.fencers[1])).toBe(true);
  });

  it('nobody walks through a blade held at the same height, but they push', () => {
    const { s } = run(scene(), 200, { 0: [pad(0, { x: 1 })] });
    expect(s.fencers[1].x - s.fencers[0].x).toBeGreaterThan(38);
    expect(s.fencers[1].x).toBeGreaterThan(35);
    expect(s.fencers.map((f) => f.act)).toEqual(['stand', 'stand']);
  });

  it('walking onto a blade that is held still is a touch against the walker', () => {
    const { s } = run(scene({ guard: HIGH }, { guard: LOW }), 60, { 0: [pad(0, { x: 1 })] });
    expect(s.touches).toEqual([0, 1]);
    expect(s.lead).toBe(1);
  });

  it('moving into the other blade up close knocks it away', () => {
    const { s, heard } = run(scene({ guard: MID, x: -18 }, { guard: HIGH, x: 18 }), 4, { 0: [pad(0, { y: 1 })] });
    expect(heard).toContain('beat');
    expect(s.fencers[1].armed).toBe(false);
    expect(s.loose).toHaveLength(1);
  });

  it('two lunges at once touch both, and the right of way stays where it was', () => {
    const both = { k: 'pad', pad: press('lunge') } as const;
    const { s } = run(scene({ guard: HIGH, x: -25 }, { guard: LOW, x: 25 }, { lead: 1 }), 20, { 0: [{ ...both, player: 0 }, { ...both, player: 1 }] });
    expect(s.touches).toEqual([1, 1]);
    expect(s.lead).toBe(1);
    const back = until(s, (p) => p.fencers.every((f) => f.act === 'stand'));
    expect(Math.abs(back.fencers[0].x - back.fencers[1].x)).toBeGreaterThan(150);
  });
});

describe('getting past', () => {
  it('ducking goes under a high blade and a middle one, not under a low one', () => {
    const roll = (guard: Guard) => run(scene({}, { guard }), 24, { 0: [{ k: 'pad', player: 0, pad: { ...press('duck'), x: 1 } }], 6: [pad(0, {})] }).s;
    for (const guard of [HIGH, MID] as const) expect(roll(guard).fencers[0].x).toBeGreaterThan(roll(guard).fencers[1].x);
    expect(roll(LOW).fencers[0].act).toBe('touched');
  });

  it('crawling goes under a middle blade, slowly, and a low one stops it', () => {
    const down = { k: 'pad', player: 0, pad: press('duck') } as const;
    const crawl = { k: 'pad', player: 0, pad: { ...press('duck'), x: 1 } } as const;
    const under = (guard: Guard) => run(scene({}, { guard }), 130, { 0: [down], 10: [crawl] });
    const { s, heard } = under(MID);
    expect(heard).not.toContain('roll');
    expect(heard).not.toContain('touch');
    expect(s.fencers[0]).toMatchObject({ act: 'duck' });
    expect(s.fencers[0].x).toBeGreaterThan(s.fencers[1].x);
    expect(under(LOW).s.touches).toEqual([0, 1]);
  });

  it('somebody who walks keeps the blade up, and stops at the edge of a gap', () => {
    const { s } = run(scene({ x: WIDE - 60 }, { x: WIDE + 140 }, { lead: 0, set: 1 }), 120, { 0: [pad(0, { x: WALKS })] });
    expect(s.fencers[0]).toMatchObject({ act: 'stand', on: true });
    expect(bladeOf(s.fencers[0])).not.toBeNull();
    expect(floorAt(s.fencers[0].x + 3)).toBeNull();
  });

  it('jumping goes over a low blade', () => {
    const { s } = run(scene({ x: -45 }, { guard: LOW, x: 20 }), 45, { 0: [{ k: 'pad', player: 0, pad: { ...press('jump'), x: 1 } }] });
    expect(present(s.fencers[0])).toBe(true);
    expect(s.fencers[0].x).toBeGreaterThan(s.fencers[1].x);
  });

  it('two boots knock somebody over, and their sword out of their hand', () => {
    const { s, heard } = run(scene({ x: -45 }, { guard: LOW, x: 12 }), 40, { 0: [{ k: 'pad', player: 0, pad: { ...press('jump'), x: 1 } }], 12: [{ k: 'pad', player: 0, pad: { ...press('lunge'), x: 1 } }] });
    expect(heard).toContain('knock');
    expect(s.fencers[1].armed).toBe(false);
  });

  it('nobody can be kept on the floor', () => {
    const wall = 2 * WIDE + WIDE / 2 - 6;
    let s = scene({ x: wall - 30, y: 24, on: false, act: 'kick', vx: 3, vy: -1 }, { x: wall, face: 1 }, { set: 2 });
    const knocks: number[] = [];
    for (let i = 0; i < 400; i++) {
      s = stepPlay(s, [pad(0, { x: 1, b: i % 45 < 20 ? press('jump').b : i % 45 < 24 ? press('lunge').b : 0 })]);
      if (s.events.some((e) => e.tick === s.tick && e.kind === 'knock')) knocks.push(i);
    }
    expect(knocks.length).toBeGreaterThan(1);
    for (const [n, at] of knocks.slice(1).entries()) expect(at - knocks[n]!).toBeGreaterThan(100);
  });

  it('down lowers the blade a step at a time, and then ducks', () => {
    const tap = { 0: [pad(0, { y: -1 })], 2: [pad(0, {})], 4: [pad(0, { y: -1 })] };
    expect(run(scene({ guard: HIGH }), 6, tap).s.fencers[0]).toMatchObject({ guard: LOW, act: 'stand' });
    expect(run(scene({ guard: MID }), 6, tap).s.fencers[0]).toMatchObject({ guard: LOW, act: 'duck' });
  });
});

describe('thrown swords', () => {
  const thrown = { 0: [{ k: 'pad', player: 0, pad: press('throw') }] } satisfies Record<number, Input[]>;
  it('touch whoever doesn’t stop them', () => {
    const { s } = run(scene({ guard: HIGH, x: -60 }, { guard: LOW, x: 60 }), 40, thrown);
    expect(s.touches).toEqual([1, 0]);
    expect(s.fencers[0].armed).toBe(false);
  });
  it('bounce off a blade at their height', () => {
    const { s, heard } = run(scene({ guard: HIGH, x: -60 }, { guard: HIGH, x: 60 }), 90, thrown);
    expect(s.touches).toEqual([0, 0]);
    expect(heard).toContain('clash');
    expect(s.loose[0]!.how).toBe('lie');
  });
  it('are picked up by walking over them, and a new one comes down after a while', () => {
    const s = scene({ armed: false }, { x: 140 }, { loose: [{ id: 1, how: 'lie', owner: 1, x: -10, y: 0, vx: 0, vy: 0, t: 0 }] });
    expect(run(s, 30, { 0: [pad(0, { x: 1 })] }).s.fencers[0].armed).toBe(true);
    expect(run({ ...s, loose: [] }, 300).s.fencers[0].armed).toBe(true);
  });
});

describe('tug of war', () => {
  it('a touch gives the right of way, and only that opens the curtain at the side', () => {
    const go = { 0: [pad(0, { x: 1 })] };
    const free = scene({ x: 100 }, { x: -100 });
    expect(run(free, 200, go).s).toMatchObject({ set: 0, lead: null });
    const { s, heard } = run({ ...free, lead: 0 }, 60, go);
    expect(heard).toContain('cross');
    expect(s.set).toBe(1);
    // Not the other way, though.
    expect(run({ ...free, lead: 0 }, 300, { 0: [pad(0, { x: -1 })] }).s.set).toBe(0);
  });

  it('whoever was touched comes down again in front, and a set further on if need be', () => {
    const s = scene({ guard: HIGH, x: -25 }, { guard: LOW, x: 25 });
    const near = run(s, 30, { 0: [{ k: 'pad', player: 0, pad: press('lunge') }], 10: [pad(0, {})] }).s;
    const back = until(near, (p) => p.fencers[1].act === 'enter');
    expect(back.fencers[1].x).toBe(112);
    expect(back.fencers[1].face).toBe(-1);
    // Running on, there is no room left in this one.
    const on = until(stepPlay(near, [pad(0, { x: 1 })]), (p) => p.fencers[1].act === 'enter');
    expect(on.set).toBe(1);
    expect(on.fencers[1].x).toBe(WIDE + 112);
  });

  it('a gap costs the right of way', () => {
    const { s } = run(scene({ x: WIDE - 20 }, { x: WIDE + 100 }, { lead: 0, set: 1 }), 40, {});
    expect(s.fencers[0].act).toBe('away');
    expect(s.lead).toBe(1);
  });

  it('whoever is left far behind goes round the back and turns up in front', () => {
    const s = scene({ x: 140 }, { x: -140 }, { lead: 0 });
    const next = until(stepPlay(s, [pad(0, { x: 1 })]), (p) => p.fencers[1].act === 'enter');
    expect(next.fencers[1].x).toBeGreaterThan(next.fencers[0].x);
  });

  it.each([[3, 1], [5, 2], [7, 3]] as const)('with %i sets the exit is past the last one', (length, last) => {
    const s = scene({ x: 0 }, { x: 0 }, { lead: 1, set: -last }, length);
    expect(lastSet(s)).toBe(last);
    const door = doorOf(1, last);
    s.fencers[1].x = door + 8;
    s.fencers[0].x = door + 200;
    const { s: won, heard } = run(s, 30, { 0: [pad(1, { x: -1 })] });
    expect(heard).toContain('win');
    expect(won).toMatchObject({ phase: 'over', winner: 1 });
    const end = run(won, OVER);
    expect(end.heard).toContain('bear');
    expect(end.s).toMatchObject({ phase: 'idle', winner: 1 });
  });
});

describe('the understudy', () => {
  it.each(['calm', 'keen', 'fierce'] as const)('plays a whole %s play against its like, and nobody gets stuck', (level) => {
    const wins = [0, 0];
    for (let game = 0; game < 24; game++) {
      let s = stepPlay({ ...initialPlay(), tick: game * 7919 }, [{ k: 'start', kinds: ['understudy', 'understudy'], length: 5, level }]);
      s = until(s, (p) => p.phase === 'over', 60 * 60 * 4);
      wins[s.winner!]!++;
    }
    expect(Math.min(...wins)).toBeGreaterThan(0);
  });

  it('beats somebody who only stands there', () => {
    const s = stepPlay(initialPlay(), [{ k: 'start', kinds: ['person', 'understudy'], length: 3, level: 'calm' }]);
    expect(until(s, (p) => p.phase === 'over', 60 * 60 * 3).winner).toBe(1);
  });
});

it('late presses end up where they would have been in time', () => {
  const script: [number, Input][] = [[4, pad(0, { x: 1 })], [16, { k: 'pad', player: 0, pad: { ...press('lunge'), x: 1 } }], [18, pad(1, { y: 1 })], [30, pad(0, { x: 1 })], [52, { k: 'pad', player: 1, pad: press('jump') }]];
  const play = (late: number) => {
    const sim = new Rollback<Play, Input>(scene(), stepPlay, 30);
    for (let t = 0; t < 120; t++) {
      script.forEach(([tick, data], seq) => tick + late === t && sim.add({ tick, source: `p${data.k === 'pad' ? data.player : ''}`, seq, data }));
      sim.advance();
    }
    return sim.state;
  };
  expect(play(9)).toEqual(play(0));
  expect(NEAR).toBeGreaterThan(60);
});
