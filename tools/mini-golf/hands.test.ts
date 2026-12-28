import { expect, it } from 'vitest';
import { body, hide } from '../../src/camera/testing.ts';
import { reachOf } from './ball.ts';
import { aimOf, BareHands, powerOf, type Did } from './hands.ts';

const SIZE = 0.3;
function play(hands: BareHands, way: (t: number) => { angle?: number; lean?: number }, from: number, to: number): Did[] {
  const did: Did[] = [];
  for (let t = from; t < to; t += 33) {
    const { angle = 0, lean = 0 } = way(t);
    const [x, y] = [0.9 * Math.sin(angle), -0.9 * Math.cos(angle)];
    const d = hands.see(body({ x: 0.89 + lean * SIZE, size: SIZE, left: [x - 0.06, y], right: [x + 0.06, y] }), t);
    if (d) did.push(d);
  }
  return did;
}

it('a small lean aims finely, and standing about aims straight ahead', () => {
  expect(aimOf(0.04)).toBe(0);
  expect(aimOf(-0.15)).toBeLessThan(0);
  expect(aimOf(-0.15)).toBeGreaterThan(-0.12);
  expect(aimOf(2)).toBe(1);
});

it('a swing of half an arm’s way rolls most of a hole', () => {
  expect(reachOf(powerOf(0.56))).toBeGreaterThan(3);
  expect(reachOf(powerOf(0.56))).toBeLessThan(5);
  expect(powerOf(3)).toBe(1);
});

it('back and through putts where somebody leans', () => {
  const hands = new BareHands();
  expect(play(hands, (t) => ({ lean: Math.min(0.3, Math.max(0, (t - 1000) / 2000)) }), 0, 2500)).toEqual([]);
  expect(hands.are).toBe('ready');
  expect(hands.club.locked).toBe(true);
  play(hands, (t) => ({ lean: 0.3, angle: Math.min(0.6, (t - 2500) / 1000) }), 2500, 3500);
  expect(hands.are).toBe('back');
  expect(hands.power).toBeCloseTo(powerOf(0.6), 1);
  const [putt] = play(hands, (t) => ({ lean: 0.3, angle: Math.max(-0.2, 0.6 - (t - 3500) / 400) }), 3500, 4000);
  expect(putt).toMatchObject({ k: 'putt' });
  expect((putt as { aim: number }).aim).toBeCloseTo(aimOf(0.3), 1);
});

it('leaning all the way walks around the ball, one step at a time', () => {
  const hands = new BareHands();
  play(hands, () => ({}), 0, 1000);
  const did = play(hands, () => ({ lean: -0.7 }), 1000, 3300);
  expect(did).toEqual([{ k: 'turn', way: -1 }, { k: 'turn', way: -1 }]);
});

it('says what is missing', () => {
  const hands = new BareHands();
  hands.see(null, 0);
  expect(hands.are).toBe('gone');
  const b = body();
  hands.see(b, 1000);
  expect(hands.are).toBe('apart');
  hands.see({ ...b, hands: [hide(b.hands[0]), hide(b.hands[1])] }, 1033);
  expect(hands.are).toBe('unseen');
});
