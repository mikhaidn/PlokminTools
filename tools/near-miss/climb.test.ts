import { describe, expect, it } from 'vitest';
import { bit, REST, type Pad } from '../topping-out/rules.ts';
import { DEAD, hookAt, initialClimb, PLANS, RIDE, riggerOf, stepClimb, SUMMIT, type Climb, type Input } from './climb.ts';
import { FLOORS } from './floors.ts';
import { padOf, STEP } from './route.ts';
import { ROUTES } from './routes.ts';

const on = (floor: number): Climb => stepClimb(initialClimb(), [{ k: 'floor', floor }]);
const pad = (p: Partial<Pad>): Input => ({ k: 'pad', pad: { ...REST, ...p } });
const RIGHT = pad({ x: 1 });
function run(c: Climb, ticks: number, inputs: readonly Input[] = []): Climb {
  for (let i = 0; i < ticks; i++) c = stepClimb(c, i ? [] : inputs);
  return c;
}
function walk(c: Climb, route: string): Climb {
  for (const key of route) for (let i = 0; i < STEP && c.phase === 'play'; i++) c = stepClimb(c, i ? [] : [{ k: 'pad', pad: padOf(key) }]);
  return c;
}
const until = (c: Climb, done: (c: Climb) => boolean, most = 600): Climb => {
  for (let i = 0; i < most && !done(c); i++) c = stepClimb(c, []);
  return c;
};
const floorCalled = (name: string) => FLOORS.findIndex((f) => f.name === name);

describe('the tower', () => {
  it.each(FLOORS.map((f, i) => [i + 1, f.name] as const))('floor %i, %s, can be climbed', (n) => {
    const c = walk(on(n - 1), ROUTES[n - 1]!);
    expect(c.phase).toBe('up');
    expect(c.tries).toBe(0);
  });

  it('can be climbed from the bottom to the top in one go', () => {
    let c = on(0);
    for (const route of ROUTES) c = run(walk(c, route), RIDE, [pad({})]);
    expect(c.phase).toBe('top');
    expect(c.streak).toBe(FLOORS.length);
    expect(c.falls).toBe(0);
    expect(riggerOf(c)).toMatchObject(SUMMIT);
  });

  it('takes more than running, on every floor', () => {
    for (const i of FLOORS.keys()) expect(until(stepClimb(on(i), [RIGHT]), (c) => c.phase !== 'play').phase, FLOORS[i]!.name).not.toBe('up');
  });

  it('lets nobody be killed for standing still, unless it is filling up', () => {
    for (const [i, f] of FLOORS.entries()) expect(run(on(i), 600).falls > 0, f.name).toBe(f.flood !== undefined);
  });
});

describe('an accident', () => {
  const lost = until(stepClimb(on(0), [RIGHT]), (c) => c.phase === 'dead');

  it('says what it was, counts it, and leaves a hat', () => {
    expect(lost).toMatchObject({ how: 'bucket', falls: 1, tries: 1, streak: 0 });
    expect(lost.hats).toHaveLength(1);
    expect(riggerOf(lost).act).toBe('out');
  });

  it('is over in half a second, and at once with a press', () => {
    expect(run(lost, DEAD).phase).toBe('play');
    expect(run(lost, 12).phase).toBe('dead');
    expect(stepClimb(run(lost, 12), [pad({ b: bit('jump') })]).phase).toBe('play');
  });

  it('puts every trap back, so the same steps end the same way', () => {
    const again = run(lost, DEAD);
    expect(again.t).toBe(0);
    expect(again.trips.every((t) => t === -1)).toBe(true);
    // The thumb is still over to the right.
    const twice = until(again, (c) => c.phase === 'dead');
    expect(twice).toMatchObject({ how: 'bucket', falls: 2 });
    expect(twice.hats[1]).toEqual(lost.hats[0]);
  });

  it('ends a row of floors without one', () => {
    const second = run(walk(on(0), ROUTES[0]!), RIDE, [pad({})]);
    expect(second).toMatchObject({ phase: 'play', floor: 1, streak: 1 });
    expect(stepClimb(second, [{ k: 'retry' }])).toMatchObject({ phase: 'dead', streak: 0, falls: 1, how: null });
  });
});

describe('what a floor is made of', () => {
  it('drops loose planks behind whoever crosses them, and what only looks like concrete at once', () => {
    const plan = PLANS[floorCalled('Loose ends')]!;
    const c = walk(on(floorCalled('Loose ends')), ROUTES[1]!);
    expect(c.gone.some((t, i) => t >= 0 && !plan.loose[i]!.fake)).toBe(true);
  });

  it('is solid from below even where it only looks like concrete', () => {
    const floor = floorCalled('Night hoist');
    let c = on(floor);
    c = stepClimb({ ...c, fight: { ...c.fight, fighters: [{ ...riggerOf(c), x: 24, y: 40, vy: 0, floor: null, act: 'air' }] } }, [pad({ b: bit('jump') })]);
    c = until(c, (s) => riggerOf(s).floor !== null, 200);
    expect(riggerOf(c).y).toBe(16);
    expect(c.gone.every((t) => t < 0)).toBe(true);
  });

  it('keeps people out of walls', () => {
    for (const [i, route] of ROUTES.entries()) {
      let c = on(i);
      for (const key of route) {
        c = walk(c, key);
        const { x, y, act } = riggerOf(c);
        if (c.phase !== 'play' || act === 'climb') continue;
        expect(PLANS[i]!.solids.some((b) => x > b.x0 && x < b.x1 && y + 8 > b.y0 && y + 8 < b.y1), `${FLOORS[i]!.name} at ${x}, ${y}`).toBe(false);
      }
    }
  });

  it('opens the gate once both boards are broken', () => {
    const floor = floorCalled('Target practice');
    const c = walk(on(floor), ROUTES[floor]!);
    expect(c.broken).toHaveLength(2);
    expect(c.opened).toBeGreaterThan(0);
  });

  it('shows glass once it has been touched, and still after an accident', () => {
    const floor = floorCalled('Fresh glazing');
    let c = on(floor);
    for (const key of ROUTES[floor]!) if (!c.smudged.length) c = walk(c, key);
    expect(c.smudged.length).toBeGreaterThan(0);
    c = run(stepClimb(c, [{ k: 'retry' }]), DEAD);
    expect(c.phase).toBe('play');
    expect(c.smudged.length).toBeGreaterThan(0);
  });

  it('has a hook that gets away, but only so many times', () => {
    const floor = floorCalled('Topping out');
    const c = walk(on(floor), ROUTES[floor]!);
    expect(c.spot).toBe(PLANS[floor]!.spots.length - 1);
    expect(hookAt(c, c.t).moving).toBe(false);
  });

  it('has no Special before the winch has come', () => {
    expect(riggerOf(run(on(0), 6, [pad({ y: 1, b: bit('special') })])).move).toBeNull();
    expect(riggerOf(run(on(4), 6, [pad({ y: 1, b: bit('special') })])).move).toBe('winch');
  });

  it('lets a dodge through a live wire', () => {
    const floor = floorCalled('Live wires');
    const near = (inputs: readonly Input[]) => {
      let c = run(on(floor), 6);
      c = { ...c, fight: { ...c.fight, fighters: [{ ...riggerOf(c), x: 42 }] } };
      return run(c, 24, inputs);
    };
    expect(near([RIGHT])).toMatchObject({ phase: 'dead', how: 'wire' });
    const through = near([pad({ x: 1, b: bit('shield') })]);
    expect(through.phase).toBe('play');
    expect(riggerOf(through).x).toBeGreaterThan(56);
  });
});

it('never changes the state it is given', () => {
  const c = walk(on(6), ROUTES[6]!.slice(0, 20));
  const before = structuredClone(c);
  stepClimb(c, [RIGHT]);
  expect(c).toEqual(before);
});
