import { describe, expect, it } from 'vitest';
import { bit, FIGHTERS, REST, type FighterKind, type Pad } from '../topping-out/rules.ts';
import { DEAD, hookAt, initialClimb, PLANS, RIDE, riggerOf, stepClimb, SUMMIT, type Climb, type Input } from './climb.ts';
import { FLOORS } from './floors.ts';
import { HIGH } from './plan.ts';
import { padOf, STEP } from './route.ts';
import { ROUTES } from './routes.ts';

const on = (floor: number, who: FighterKind = 'rigger'): Climb => stepClimb(initialClimb(0, who), [{ k: 'floor', floor }]);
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

describe.each(FIGHTERS)('the tower, for the %s', (who) => {
  it.each(PLANS[who].map(({ floor }, i) => [i + 1, floor.name] as const))('floor %i, %s, can be climbed', (n) => {
    const c = walk(on(n - 1, who), ROUTES[who][n - 1]!);
    expect(c.phase).toBe('up');
    expect(c.tries).toBe(0);
  });

  it('can be climbed from the bottom to the top in one go', () => {
    let c = on(0, who);
    for (const route of ROUTES[who]) c = run(walk(c, route), RIDE, [pad({})]);
    expect(c.phase).toBe('top');
    expect(c.streak).toBe(FLOORS.length);
    expect(c.falls).toBe(0);
    expect(riggerOf(c)).toMatchObject({ ...SUMMIT, kind: who });
  });

  it('takes more than running, on every floor', () => {
    for (const i of FLOORS.keys()) expect(until(stepClimb(on(i, who), [RIGHT]), (c) => c.phase !== 'play').phase, FLOORS[i]!.name).not.toBe('up');
  });

  it('lets nobody be killed for standing still, unless it is filling up', () => {
    for (const [i, { floor }] of PLANS[who].entries()) expect(run(on(i, who), 600).falls > 0, floor.name).toBe(floor.flood !== undefined);
  });

  it('keeps people out of walls', () => {
    for (const [i, route] of ROUTES[who].entries()) {
      let c = on(i, who);
      for (const key of route) {
        c = walk(c, key);
        const { x, y, act } = riggerOf(c);
        if (c.phase !== 'play' || act === 'climb') continue;
        expect(PLANS[who][i]!.solids.some((b) => x > b.x0 && x < b.x1 && y + 8 > b.y0 && y + 8 < b.y1), `${PLANS[who][i]!.floor.name} at ${x}, ${y}`).toBe(false);
      }
    }
  });
});

describe('the Glazier', () => {
  const at = (c: Climb, more: object): Climb => ({ ...c, fight: { ...c.fight, fighters: [{ ...riggerOf(c), ...more }] } });
  const heard = (c: Climb, kind: string) => c.fight.events.some((e) => e.kind === kind);
  const offTheWall = floorCalled('Mind your head');

  it('is who they were between floors and after an accident, whatever Grab does elsewhere', () => {
    let c = run(stepClimb(on(0, 'glazier'), [{ k: 'retry' }]), 4, [pad({ b: bit('grab') })]);
    expect(riggerOf(c).kind).toBe('glazier');
    c = run(c, DEAD);
    expect(c).toMatchObject({ phase: 'play', who: 'glazier' });
    expect(riggerOf(c).kind).toBe('glazier');
  });

  it('is chosen between climbs, and not in the middle of one', () => {
    expect(stepClimb(initialClimb(2), [{ k: 'who', who: 'glazier' }])).toMatchObject({ phase: 'idle', floor: 2, who: 'glazier' });
    expect(stepClimb(on(2), [{ k: 'who', who: 'glazier' }]).who).toBe('rigger');
  });

  it('has floors of their own where the others don’t suit them', () => {
    expect(PLANS.glazier[offTheWall]!.floor.name).toBe('Off the wall');
    expect(PLANS.rigger[offTheWall]!.floor.name).toBe('Mind your head');
  });

  it('kicks off a wall, once until they land, and the Rigger doesn’t', () => {
    // Beside the left wall of the first shaft.
    const beside = { x: 42.5, y: 70, vx: 0, vy: 0, floor: null, act: 'air', jumps: 0 };
    const jump = [pad({ x: 1, b: bit('jump') })];
    const kicked = stepClimb(at(run(on(offTheWall, 'glazier'), 5), beside), jump);
    expect(heard(kicked, 'wall')).toBe(true);
    expect(riggerOf(kicked)).toMatchObject({ walled: true, face: 1 });
    expect(riggerOf(kicked).vy).toBeGreaterThan(3);
    const again = stepClimb(at(stepClimb(kicked, [pad({})]), { ...beside, x: 42.5 }), jump);
    expect(riggerOf(again).vy).toBeLessThan(0);
    expect(heard(stepClimb(at(run(on(offTheWall), 5), { ...beside, x: 3 }), jump), 'wall')).toBe(false);
  });

  const slip = (c: Climb) => run(c, 24, [pad({ x: 1, b: bit('special') })]);
  it('doesn’t slip through a wall', () => {
    // The gate of target practice is one letter thick, which is less than a tick of slipping.
    const floor = floorCalled('Target practice');
    const c = slip(at(run(on(floor, 'glazier'), 5), { x: 140, y: 64, floor: null, act: 'air' }));
    expect(c.phase).toBe('play');
    expect(riggerOf(c).x).toBeLessThan(168);
    expect(riggerOf(c).x).toBeGreaterThan(150);
  });

  it('doesn’t slip past a live wire', () => {
    expect(slip(at(run(on(floorCalled('Live wires'), 'glazier'), 5), { x: 30 }))).toMatchObject({ phase: 'dead', how: 'wire' });
  });
});

it('has one floor that is taller than the screen', () => {
  const { high, start, spots } = PLANS.rigger[floorCalled('The long way up')]!;
  expect(high).toBe(3 * HIGH);
  expect(spots[0]!.y - start.y).toBeGreaterThan(2.5 * HIGH);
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
    const twice = until(stepClimb(stepClimb(again, [pad({})]), [RIGHT]), (c) => c.phase === 'dead');
    expect(twice).toMatchObject({ how: 'bucket', falls: 2 });
  });

  it('lets whoever only held on walk, and whoever pushed again in between run', () => {
    const held = run(lost, DEAD + 3);
    expect(riggerOf(held)).toMatchObject({ act: 'walk', face: 1 });
    const again = run(stepClimb(run(lost, 5), [pad({})]), DEAD - 6 + 3, [RIGHT]);
    expect(again.phase).toBe('play');
    expect(riggerOf(again).act).toBe('dash');
  });

  it('ends a row of floors without one', () => {
    const second = run(walk(on(0), ROUTES.rigger[0]!), RIDE, [pad({})]);
    expect(second).toMatchObject({ phase: 'play', floor: 1, streak: 1 });
    expect(stepClimb(second, [{ k: 'retry' }])).toMatchObject({ phase: 'dead', streak: 0, falls: 1, how: null });
  });
});

describe('what a floor is made of', () => {
  it('drops loose planks behind whoever crosses them, and what only looks like concrete at once', () => {
    const plan = PLANS.rigger[floorCalled('Loose ends')]!;
    const c = walk(on(floorCalled('Loose ends')), ROUTES.rigger[1]!);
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

  it('opens the gate once both boards are broken', () => {
    const floor = floorCalled('Target practice');
    const c = walk(on(floor), ROUTES.rigger[floor]!);
    expect(c.broken).toHaveLength(2);
    expect(c.opened).toBeGreaterThan(0);
  });

  it('shows glass once it has been touched, and still after an accident', () => {
    const floor = floorCalled('Fresh glazing');
    let c = on(floor);
    for (const key of ROUTES.rigger[floor]!) if (!c.smudged.length) c = walk(c, key);
    expect(c.smudged.length).toBeGreaterThan(0);
    c = run(stepClimb(c, [{ k: 'retry' }]), DEAD);
    expect(c.phase).toBe('play');
    expect(c.smudged.length).toBeGreaterThan(0);
  });

  it('has a hook that gets away, but only so many times', () => {
    const floor = floorCalled('Topping out');
    const c = walk(on(floor), ROUTES.rigger[floor]!);
    expect(c.spot).toBe(PLANS.rigger[floor]!.spots.length - 1);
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
  const c = walk(on(6), ROUTES.rigger[6]!.slice(0, 20));
  const before = structuredClone(c);
  stepClimb(c, [RIGHT]);
  expect(c).toEqual(before);
});
