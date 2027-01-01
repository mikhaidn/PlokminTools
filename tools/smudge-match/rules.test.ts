import { describe, expect, it } from 'vitest';
import { DIALS, feelText, readFeel, ticksOf, USUAL } from './feel.ts';
import { fight, type Fighter, type Happening } from './fight.ts';
import { keepAnywhere, LAYOUTS, paperIn, room, starts, type Paper } from './paper.ts';
import { GRAB, Pen, trace, type Stroke } from './pen.ts';

const PAGE = LAYOUTS[0]!.panels;
const at = (x: number, y: number, hurt = 0): Fighter => ({ x, y, hurt, on: true });
const nobody = (n: number) => Array.from({ length: n }, () => null);
/** Drags from one place to another as fast as anybody runs, after a while. */
const drag = (from: [number, number], to: [number, number], wait = 0): Stroke => [...Array.from({ length: wait }, () => null), ...Array.from({ length: 30 }, (_, i) => ({ x: from[0] + ((to[0] - from[0]) * (i + 1)) / 30, y: from[1] + ((to[1] - from[1]) * (i + 1)) / 30 }))];
const tap = (x: number, y: number, wait = 0): Stroke => [...Array.from({ length: wait }, () => null), { x, y }];
const hold = (x: number, y: number): Stroke => Array.from({ length: ticksOf(USUAL) }, () => ({ x, y }));
function play(fighters: Fighter[], strokes: Stroke[], paper: Paper = PAGE) {
  const tracks = strokes.map((s, i) => trace(fighters[i]!, s, paper, USUAL));
  return fight(fighters, tracks, nobody(fighters.length), paper, USUAL);
}
const kinds = (all: readonly Happening[]) => all.map((h) => h.kind);

describe('the feel', () => {
  it('is written as text that reads back, and only what is unusual', () => {
    expect(feelText(USUAL)).toBe('');
    const feel = readFeel('knock=22, ink: 40');
    expect(feelText(feel)).toBe('ink=40 knock=22');
    expect(readFeel(feelText(feel))).toEqual(feel);
  });
  it('stays within its sliders, whatever is pasted', () => {
    expect(readFeel('knock=9999 seconds=0 nonsense=3 ink=').knock).toBe(DIALS.find((d) => d.id === 'knock')!.to);
    expect(readFeel('seconds=0').seconds).toBe(1.5);
    expect(readFeel('what is this')).toEqual(USUAL);
  });
  it('has a slider for everything, and what is usual is on all of them', () => {
    expect(DIALS.map((d) => d.id).sort()).toEqual(Object.keys(USUAL).sort());
    for (const d of DIALS) expect(USUAL[d.id] >= d.from && USUAL[d.id] <= d.to, d.id).toBe(true);
  });
});

describe('the page', () => {
  it('gets smaller with every beat, until there is hardly any, and everybody starts on it', () => {
    for (const layout of LAYOUTS)
      for (const players of [2, 3, 4, 8]) {
        if (players < layout.fewest) continue;
        const sizes = Array.from({ length: 12 }, (_, beat) => paperIn(layout, beat, players).reduce((sum, panel) => sum + Math.max(0, room([panel], panel.reduce((a, p) => a + p.x, 0) / panel.length, panel.reduce((a, p) => a + p.y, 0) / panel.length)), 0));
        for (let i = 1; i < sizes.length; i++) expect(sizes[i]!).toBeLessThanOrEqual(sizes[i - 1]! + 1e-9);
        expect(sizes.at(-1)!).toBeGreaterThan(0);
        for (const s of starts(layout, players, 0.3)) expect(room(layout.panels, s.x, s.y)).toBeGreaterThan(1);
      }
  });
  it('finds the closest place on it for anybody who isn’t', () => {
    const to = keepAnywhere(PAGE, 40, 2, 0.5);
    expect(to.x).toBeCloseTo(9.5);
    expect(to.y).toBeCloseTo(2);
  });
});

describe('a finger', () => {
  it('runs them to where it goes, no faster than they can, until the ink is gone', () => {
    const pen = new Pen({ x: -9, y: 0 }, PAGE, USUAL);
    for (let i = 0; i < ticksOf(USUAL); i++) pen.step({ x: i < 5 ? -9 : i % 100 < 50 ? 9 : -9, y: 0 });
    const far = pen.track.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - pen.track[i]!.x, p.y - pen.track[i]!.y), 0);
    expect(far).toBeLessThanOrEqual(USUAL.ink + 0.01);
    expect(far).toBeGreaterThan(USUAL.ink * 0.8);
    for (const [i, p] of pen.track.slice(1).entries()) expect(Math.hypot(p.x - pen.track[i]!.x, p.y - pen.track[i]!.y)).toBeLessThanOrEqual(USUAL.speed / 60 + 1e-9);
  });
  it('never takes them off the page by itself', () => {
    for (const p of trace({ x: 5, y: 0 }, drag([5, 0], [30, 9]), PAGE, USUAL)) expect(room(PAGE, p.x, p.y)).toBeGreaterThan(0.4);
  });
  it('makes them leap with a tap somewhere else, once', () => {
    const twice: Stroke = [...tap(0, 0), ...tap(8, 8, 80)];
    const track = trace({ x: -6, y: 0 }, twice, PAGE, USUAL);
    expect(track.filter((p) => p.lands)).toHaveLength(1);
    expect(track.at(-1)).toMatchObject({ x: 0, y: 0 });
  });
  it('takes hold of them with a tap close by', () => {
    expect(trace({ x: 0, y: 0 }, tap(GRAB * 0.7, 0), PAGE, USUAL).some((p) => p.z > 0)).toBe(false);
  });
  it('has them brace while it is still, for as long as there is ink', () => {
    const track = trace({ x: 0, y: 0 }, hold(0.1, 0), PAGE, USUAL);
    expect(track[3]!.braced).toBeUndefined();
    expect(track[60]!.braced).toBe(true);
    const dry = trace({ x: 0, y: 0 }, hold(0, 0), PAGE, { ...USUAL, ink: 4 });
    expect(dry[20]!.braced).toBe(true);
    expect(dry.at(-1)!.braced).toBeUndefined();
  });
});

describe('a fight', () => {
  it('sends whoever is run into flying, and further the more often they were hit', () => {
    const shove = (hurt: number) => play([at(-9, 0), at(-6, 0, hurt)], [drag([-9, 0], [-4, 0]), []]);
    expect(kinds(shove(0).happenings)).toContain('hit');
    expect(shove(1).after[1]!.x).toBeGreaterThan(shove(0).after[1]!.x);
    expect(shove(9).after[1]!.on).toBe(false);
    expect(shove(9).happenings.find((h) => h.kind === 'out')).toMatchObject({ by: 0, who: 1, walked: false });
  });
  it('has a brace beat a run', () => {
    const take = play([at(-5, 0), at(0, 0)], [drag([-5, 0], [6, 0]), hold(0, 0)]);
    expect(kinds(take.happenings)).toContain('block');
    expect(take.after[1]).toMatchObject({ hurt: 0, on: true });
    expect(take.after[0]!.x).toBeLessThan(-2);
  });
  it('has a leap beat a brace', () => {
    const take = play([at(-5, 0), at(0, 0)], [tap(0.5, 0), hold(0, 0)]);
    expect(take.happenings.find((h) => h.kind === 'slam')).toMatchObject({ by: 0, on: [1] });
    expect(take.after[1]!.hurt).toBeGreaterThan(0);
  });
  it('has a run beat a leap, when it comes just after the landing', () => {
    const take = play([at(-6, 0), at(6, 4)], [tap(0, 0), drag([6, 4], [-4, -2], 15)]);
    expect(take.happenings.find((h) => h.kind === 'hit')).toMatchObject({ by: 1, who: 0 });
  });
  it('lets people run under somebody who is in the air', () => {
    const take = play([at(-6, 0), at(6, 0)], [tap(6, 0), drag([6, 0], [-8, 0])]);
    expect(take.happenings.filter((h) => h.kind === 'hit')).toHaveLength(0);
  });
  it('has them go on with their plan wherever they end up, also off the page', () => {
    // Alone they would stop at the edge. But somebody shoves them along first.
    const plan = drag([0, 0], [9.5, 0], 90);
    expect(play([at(0, 0)], [plan]).after[0]!.on).toBe(true);
    const take = play([at(0, 0), at(-6, 0)], [plan, drag([-6, 0], [-1, 0])]);
    expect(take.happenings.find((h) => h.kind === 'out')).toMatchObject({ who: 0, walked: true });
  });
  it('lets somebody who is out thump the page', () => {
    const out = { ...at(0, 0), on: false };
    const take = fight([out, at(8, 0, 3)], [null, trace(at(8, 0), [], PAGE, USUAL)], [{ x: 6.5, y: 0, tick: 30 }, null], PAGE, USUAL);
    expect(take.happenings[0]).toMatchObject({ kind: 'slam', ghost: true, by: 0, on: [1] });
    expect(take.after[1]!.on).toBe(false);
  });
  it('comes out the same every time', () => {
    const go = () => play([at(-5, 0), at(5, 1), at(0, 6)], [drag([-5, 0], [6, 2]), tap(-3, 0, 10), hold(0, 6)]);
    expect(go()).toEqual(go());
  });
});
