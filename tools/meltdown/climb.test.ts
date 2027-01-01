import { describe, expect, it } from 'vitest';
import { clockText, heightOf, newClimb, stepClimb, type Climb } from './climb.ts';
import { follow, type Move } from './follow.ts';
import { MOUNTAINS } from './mountains.ts';
import { NURSERY } from './nursery.ts';
import { PEAK } from './peak.ts';
import { arrived, climbOf, fresh, read, withClimb } from './progress.ts';
import { ROUTE as NURSERY_ROUTE } from './route-nursery.ts';
import { ROUTE as PEAK_ROUTE } from './route-peak.ts';
import { ROUTE as TIMBER_ROUTE } from './route-timber.ts';
import { standing } from './swing.ts';

const ROUTES: Record<string, readonly Move[]> = { nursery: NURSERY_ROUTE, timber: TIMBER_ROUTE, peak: PEAK_ROUTE };
const wait = (c: Climb, ticks: number) => {
  const all = [c];
  for (let i = 0; i < ticks; i++) all.push((c = stepClimb(c, { x: 0.5, y: 0.8 }, PEAK)));
  return all;
};

describe('the mountains', () => {
  it.each(MOUNTAINS)('$name can be climbed, by the way that the solver found', (on) => {
    let c = newClimb(on);
    let hand = { x: c.s.hx - c.s.x, y: c.s.hy - c.s.y };
    for (const move of ROUTES[on.id]!)
      for (let i = 0; i < move[2] && !c.top; i++) {
        hand = follow(hand, move);
        c = stepClimb(c, hand, on);
      }
    for (let i = 0; i < 120 && !c.top; i++) c = stepClimb(c, hand, on);
    expect(c.top).toBe(true);
    expect(c.best).toBeGreaterThan(on.top.y - 0.3);
    // The clock stops there.
    expect(stepClimb(c, hand, on).ticks).toBe(c.ticks);
  });

  it.each(MOUNTAINS)('on $name eight people stand still at the start', (on) => {
    for (let seat = 0; seat < 8; seat++) {
      const start = newClimb(on, seat);
      let c = start;
      for (let i = 0; i < 240; i++) c = stepClimb(c, { x: 0.9, y: 0.7 }, on);
      expect(Math.hypot(c.s.x - start.s.x, c.s.y - start.s.y)).toBeLessThan(0.1);
    }
  });

  it.each(NURSERY.way.slice(1, -1))('on the easy one, somebody who lets go stays at $name', ({ at }) => {
    let c: Climb = { ...newClimb(NURSERY), s: standing(at[0], at[1]) };
    for (let i = 0; i < 600; i++) c = stepClimb(c, { x: 0, y: 0.5 }, NURSERY);
    expect(heightOf(c.s)).toBeGreaterThan(at[1] - 0.82 - 1);
  });

  it('counts a fall when it is over, once', () => {
    const c = { ...newClimb(PEAK), s: standing(8.7, 13), rest: 12.1, best: 12.1 };
    expect(wait(c, 240).at(-1)!.falls).toBe(0);
    const falling = wait({ ...c, s: standing(-2, 12) }, 600);
    expect(falling.filter((n) => n.fell > 0)).toHaveLength(1);
    expect(falling.find((n) => n.fell)!.fell).toBeCloseTo(12.1, 0);
    expect(falling.at(-1)).toMatchObject({ falls: 1, best: 12.1 });
    expect(heightOf(falling.at(-1)!.s)).toBeLessThan(0.2);
  });

  it('tells the time', () => {
    expect(clockText(120 * 65)).toBe('1:05');
    expect(clockText(120 * 3723)).toBe('1:02:03');
  });
});

describe('what is kept', () => {
  const onPeak = { ...fresh(), mountain: 'peak' };
  const high: Climb = { ...newClimb(PEAK), s: standing(-2, 12), rest: 12, best: 12 };

  it('puts him back exactly where he was, in the middle of a fall too', () => {
    const c = wait(high, 60).at(-1)!;
    const back = read(JSON.stringify({ ...withClimb(onPeak, c), controls: 'point', sensitivity: 1.5 }));
    expect(back).toMatchObject({ mountain: 'peak', controls: 'point', sensitivity: 1.5 });
    expect(wait(climbOf(back), 300).at(-1)).toEqual(wait(c, 300).at(-1));
  });

  it('keeps his place on each mountain', () => {
    const kept = read(JSON.stringify({ ...withClimb(onPeak, high), mountain: 'nursery' }));
    expect(climbOf(kept)).toEqual(newClimb(NURSERY));
    expect(climbOf({ ...kept, mountain: 'peak' }).best).toBe(12);
  });

  it('takes over a climb from when there was only one mountain', () => {
    const old = { climb: high, record: { ticks: 900, falls: 4 }, controls: 'tilt', sensitivity: 1 };
    const kept = read(JSON.stringify(old));
    expect(kept).toMatchObject({ mountain: 'peak', controls: 'tilt', records: { peak: { ticks: 900, falls: 4 } } });
    expect(climbOf(kept).best).toBe(12);
    // Somebody who only looked at it gets the easy one, like everybody who is new.
    expect(read(JSON.stringify({ climb: newClimb(PEAK), record: null })).mountain).toBe('nursery');
  });

  it('starts from nothing when it makes no sense', () => {
    for (const text of [null, '', '7', '{}', '{"climb":{"s":{"x":1}}}', '{"sensitivity":"much"}', '{"mountain":"everest","climbs":7,"records":{"peak":{"ticks":-1}}}']) expect(read(text)).toEqual(fresh());
    expect(read('{"sensitivity":99}').sensitivity).toBe(2);
  });

  it('keeps the quickest way up, for each mountain', () => {
    const at = (ticks: number, falls: number): Climb => ({ ...high, top: true, ticks, falls });
    const once = arrived(onPeak, at(900, 4));
    expect(arrived(once, at(1000, 0)).records.peak).toEqual({ ticks: 900, falls: 4 });
    expect(arrived(once, at(800, 9)).records.peak).toEqual({ ticks: 800, falls: 9 });
    expect(arrived({ ...once, mountain: 'timber' }, at(5000, 1)).records).toMatchObject({ peak: { ticks: 900 }, timber: { ticks: 5000 } });
  });
});
