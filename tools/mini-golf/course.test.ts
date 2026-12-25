import { describe, expect, it } from 'vitest';
import { ballAt, putt, rollBall, speedOf, type Ball } from './ball.ts';
import { facing, gateShut, HOLES, inside, slopeAt, type Hole, type P2 } from './course.ts';

/** Rolls a putt until it is over. `since` is the course's time when it is struck. */
function roll(hole: Hole, from: P2, power: number, degrees: number, since = 0): { ball: Ball; seconds: number; fastest: number; bumps: string[] } {
  let ball = putt(ballAt(from), power, (degrees * Math.PI) / 180);
  let [seconds, fastest] = [0, 0];
  const bumps: string[] = [];
  while (ball.state === 'rolling' && seconds < 25) {
    const next = rollBall(ball, hole, since + seconds, 1 / 120);
    ball = next.ball;
    bumps.push(...next.bumps.map((b) => b.kind));
    fastest = Math.max(fastest, speedOf(ball));
    seconds += 1 / 120;
  }
  return { ball, seconds, fastest, bumps };
}
const byName = (name: string) => HOLES.find((h) => h.name === name)!;

/** A putt from the tee that goes in, found by trying: how hard, which way in degrees, and when. */
const IN: Record<string, [power: number, degrees: number, since: number]> = {
  'The Welcome Mat': [0.5, 0, 0],
  'The Elbow': [0.85, 3, 0],
  'The Upstairs': [0.85, 10, 0],
  'The Windmill': [0.55, 2, 0],
  'The Soup Bowl': [0.55, 0, 0],
  'The Duck Pond': [0.55, 9, 0],
  'The Lean': [0.85, 32, 0],
  'The Pinball': [0.6, -30, 0],
  'The Volcano': [0.65, 0, 0],
};

describe.each(HOLES.map((h) => [h.name, h] as const))('%s', (name, hole) => {
  it('starts and ends on its own green, on level enough ground', () => {
    for (const p of [hole.tee, hole.cup]) {
      expect(inside(hole.outline, ...p)).toBe(true);
      expect(Math.hypot(...slopeAt(hole, ...p))).toBeLessThan(0.05);
      expect(hole.water?.(...p) ?? false).toBe(false);
    }
  });

  it('can be done in one', () => {
    const [power, degrees, since] = IN[name]!;
    expect(roll(hole, hole.tee, power, degrees, since).ball.state).toBe('in');
  });

  it('never loses a ball, however hard it is hit', () => {
    for (let degrees = -180; degrees < 180; degrees += 24) {
      const { ball, seconds } = roll(hole, hole.tee, 1, degrees, degrees / 50);
      expect(seconds).toBeLessThan(20);
      if (ball.state === 'still') expect(inside(hole.outline, ball.x, ball.z)).toBe(true);
      else expect(ball.state === 'in' || hole.water?.(ball.x, ball.z)).toBe(true);
    }
  });
});

describe('the ball', () => {
  const flat: Hole = { ...HOLES[0]!, height: () => 0, cup: [0.7, 5.9] };

  it('goes four times as far for twice the speed', () => {
    const far = (power: number) => roll(flat, [0, 0.2], power, 0).ball.z - 0.2;
    expect(far(0.4) / far(0.2)).toBeCloseTo(4, 1);
    expect(far(0.45)).toBeGreaterThan(3.5);
  });

  it('comes back down a slope it can’t climb, and stays up when it gets there', () => {
    const upstairs = byName('The Upstairs');
    expect(roll(upstairs, upstairs.tee, 0.55, 0).ball.z).toBeLessThan(2.6);
    expect(roll(upstairs, upstairs.tee, 0.72, -5).ball.z).toBeGreaterThan(3.8);
  });

  it('drops in when it is slow, and runs over the cup when it is fast', () => {
    const cup: Hole = { ...flat, cup: [0, 3] };
    const slow = roll(cup, [0, 2], 0.3, 0);
    expect(slow.ball.state).toBe('in');
    expect(slow.bumps).toEqual(['cup']);
    const fast = roll(cup, [0, 2], 1, 0);
    expect(fast.bumps[0]).not.toBe('cup');
    // Over the edge of the cup, it bends or spins out.
    expect(roll(cup, [0.06, 2], 0.45, 0).bumps).toContain('lip');
  });

  it('is slowed by sand, sprung by a post and stopped by water', () => {
    const lean = byName('The Lean');
    expect(roll({ ...lean, height: () => 0 }, [-0.85, 2.5], 0.45, 0).ball.z).toBeLessThan(4.2);
    const pinball = byName('The Pinball');
    expect(roll(pinball, pinball.tee, 0.5, 0).bumps).toContain('post');
    const pond = byName('The Duck Pond');
    expect(roll(pond, [-0.6, 1], 0.6, 0)).toMatchObject({ ball: { state: 'wet' }, bumps: ['splash'] });
  });

  it('gets through the windmill between two blades, and not into one', () => {
    const mill = byName('The Windmill');
    const through = [0, 0.3, 0.6, 0.9, 1.2, 1.5].map((since) => roll(mill, mill.tee, 0.6, 0, since).ball.z > 4);
    expect(through).toContain(true);
    expect(through).toContain(false);
    expect(gateShut(0)).toBe(true);
    expect(gateShut(0.9)).toBe(false);
  });
});

describe('which way to face', () => {
  it('is at the cup when nothing is in between', () => expect(facing(HOLES[0]!, HOLES[0]!.tee)).toBeCloseTo(0));
  it('is at the corner when the cup is around it, and then at the cup', () => {
    const elbow = byName('The Elbow');
    expect(facing(elbow, elbow.tee)).toBeCloseTo(0);
    expect(facing(elbow, [0.2, 4])).toBeCloseTo(Math.PI / 2, 1);
  });
  it('is at the bridge from beside the pond', () => {
    const pond = byName('The Duck Pond');
    expect(facing(pond, [-1, 1.5])).toBeGreaterThan(0.6);
  });
});
