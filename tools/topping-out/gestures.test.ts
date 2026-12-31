import { beforeEach, describe, expect, it } from 'vitest';
import { FEEL, LEAP, MoveThumb, PressThumb, STICK, type Hand } from './gestures.ts';
import { Ring } from './fight-testing.ts';
import { bit, REST, type Pad } from './rules.ts';

let said: { hand: Hand; pad: Pad; at: number }[] = [];
const tell = (hand: Hand, pad: Pad, at: number) => void said.push({ hand, pad, at });
beforeEach(() => void (said = []));

const FRAME = 1000 / 60;
/** Draws a line of points, one a frame, and lets time pass afterwards. */
function draw(points: readonly (readonly [number, number])[], lift = true): MoveThumb {
  const thumb = new MoveThumb(tell);
  let t = 1000;
  thumb.down(...points[0]!, t);
  for (const [x, y] of points.slice(1)) thumb.move(x, y, (t += FRAME));
  if (lift) thumb.lift((t += FRAME));
  for (let i = 0; i < 20; i++) thumb.wait((t += FRAME));
  return thumb;
}
const line = (dx: number, dy: number, frames: number) => Array.from({ length: frames + 1 }, (_, i) => [100 + (dx * i) / frames, 400 + (dy * i) / frames] as const);
const leaps = () => said.filter((s) => s.hand === LEAP && s.pad.b);
const sticks = () => said.filter((s) => s.hand === STICK).map((s) => s.pad.x);
/** How long the jump button was held, in ticks. */
const held = () => {
  const from = said.findIndex((s) => s.hand === LEAP && s.pad.b);
  return ((said.slice(from).find((s) => s.hand === LEAP && !s.pad.b)!.at - said[from]!.at) * 60) / 1000;
};

describe('the thumb that moves', () => {
  it('walks at any speed when it goes slowly, and never jumps by itself', () => {
    draw(line(FEEL.reach * 0.4, 0, 30), false);
    expect(sticks().at(-1)).toBeCloseTo(0.4);
    expect(Math.max(...sticks())).toBeLessThan(0.45);
    draw(line(0, -40, 40));
    expect(leaps()).toEqual([]);
  });

  it('is flat out at once on a flick, and flat out the other way on a twitch back', () => {
    const out = line(24, 0, 2);
    draw([...out, ...line(24, 0, 2).reverse(), [90, 400]], false);
    expect(sticks()).toContain(1);
    expect(sticks().at(-1)).toBe(-1);
  });

  it('goes through the middle on a flick out of a walk, and not when it only slides further', () => {
    const walk = line(24, 0, 30);
    const [x] = walk.at(-1)!;
    draw([...walk, [x + 14, 400], [x + 30, 400]], false);
    const flick = sticks().lastIndexOf(0);
    expect(flick).toBeGreaterThan(20);
    expect(sticks()[flick + 1]).toBe(1);
    said = [];
    draw(line(80, 0, 40), false);
    expect(sticks().at(-1)).toBe(1);
    expect(sticks().lastIndexOf(0)).toBeLessThan(5);
  });

  it('walks for as long as it slides, at every speed below a flick, and runs on a flick', () => {
    /** What a thumb that goes 80 pixels in so many frames makes of a fighter, at their fastest. */
    const does = (points: Parameters<typeof draw>[0]) => {
      said = [];
      draw(points, false);
      const r = new Ring().put(0, { x: -60 }).put(1, { x: 66 });
      const acts = new Set<string>();
      for (let tick = 0; tick < points.length + 12; tick++) {
        r.step(...said.filter((s) => Math.floor((s.at - 1000) / FRAME + 0.01) === tick).map((s) => ({ k: 'pad' as const, player: 0, hand: s.hand, pad: s.pad })));
        acts.add(r.me.act);
      }
      return acts.has('dash') || acts.has('run') ? 'runs' : acts.has('walk') ? 'walks' : 'stands';
    };
    for (const frames of [10, 16, 30, 60]) expect(does(line(80, 0, frames)), `${frames}`).toBe('walks');
    for (const frames of [2, 4]) expect(does(line(60, 0, frames)), `${frames}`).toBe('runs');
    // Out of a walk.
    const walk = line(40, 0, 30);
    expect(does([...walk, [150, 400], [172, 400], [190, 400]])).toBe('runs');
    expect(does([...walk, ...line(40, 0, 12).map(([x, y]) => [x + 40, y] as const)])).toBe('walks');
  });

  it('hops on a short swipe up and jumps on a long one', () => {
    draw(line(4, -28, 3));
    expect(leaps()).toHaveLength(1);
    expect(held()).toBeLessThan(4);
    said = [];
    draw(line(6, -80, 5));
    expect(leaps()).toHaveLength(1);
    expect(held()).toBeGreaterThan(5);
  });

  it('takes a thumb that wanders up and down for one that goes sideways', () => {
    draw(Array.from({ length: 40 }, (_, i) => [100 + 34 * Math.sin(i * 0.5), 400 + 9 * Math.sin(i + 1)] as const));
    draw(line(34, -26, 4));
    expect(leaps()).toEqual([]);
    expect(Math.max(...said.map((s) => Math.abs(s.pad.y)))).toBeLessThan(0.4);
  });

  it('jumps out of a slide sideways that curves upwards', () => {
    const curve = Array.from({ length: 7 }, (_, i) => [100 + 40 * Math.sin((i * Math.PI) / 12), 400 - 40 * (1 - Math.cos((i * Math.PI) / 12))] as const);
    draw([...curve, [141, 345], [142, 328]]);
    expect(leaps().map((s) => s.pad.b)).toEqual([bit('jump')]);
  });

  it('jumps twice on two swipes without lifting', () => {
    draw([...line(0, -60, 4), ...line(0, -60, 8).reverse(), ...line(0, -60, 4)]);
    expect(leaps()).toHaveLength(2);
  });

  it('slides once at the angle of a swipe diagonally down', () => {
    for (const side of [1, -1])
      for (const degrees of [33, 45, 63]) {
        said = [];
        const a = (degrees * Math.PI) / 180;
        draw(line(side * 60 * Math.cos(a), 60 * Math.sin(a), 6));
        expect(leaps(), `${degrees}`).toHaveLength(1);
        expect(leaps()[0]!.pad.b).toBe(bit('slide'));
        expect(leaps()[0]!.pad.cx).toBeCloseTo(side * Math.cos(a));
        expect(leaps()[0]!.pad.cy).toBeCloseTo(-Math.sin(a));
      }
  });

  it('takes a flat swipe for a dash, a steep one for down, and a slow one for steering', () => {
    draw(line(50, 14, 4));
    draw(line(8, 60, 5));
    draw(line(50, 50, 40));
    expect(leaps()).toEqual([]);
  });

  it('neither jumps nor slides from dancing left and right', () => {
    const dance = Array.from({ length: 40 }, (_, i) => [100 + 26 * Math.sin(i * 0.9), 400 + 3 * Math.cos(i * 0.9)] as const);
    draw(dance);
    expect(leaps()).toEqual([]);
    expect(new Set(sticks())).toContain(-1);
  });
});

describe('the thumb that presses', () => {
  it('says a tap when it ends, as of when it began', () => {
    const thumb = new PressThumb(tell);
    thumb.down(1, 'hit', 0, 0, 100);
    expect(said).toEqual([]);
    thumb.lift(1, 160);
    expect(said.map((s) => [s.pad.b, s.at])).toEqual([[bit('hit'), 100], [0, 160]]);
  });

  it('says a swipe as soon as it is one, with where it went', () => {
    const thumb = new PressThumb(tell);
    thumb.down(1, 'special', 0, 0, 100);
    thumb.move(1, 1, -FEEL.swipe - 1, 130);
    expect(said.at(-1)).toMatchObject({ at: 100, pad: { cx: 0, cy: 1, b: bit('special') } });
  });

  it('grabs on a tap of Heavy, but not on a swipe', () => {
    const thumb = new PressThumb(tell);
    thumb.down(1, 'heavy', 0, 0, 100);
    thumb.lift(1, 240);
    expect(said.map((s) => [s.pad.b, s.at])).toEqual([[bit('grab'), 100], [0, 240]]);
    thumb.down(2, 'heavy', 0, 0, 300);
    thumb.move(2, 30, 0, 330);
    thumb.lift(2, 360);
    expect(said.at(-2)).toMatchObject({ at: 300, pad: { cx: 1, b: bit('heavy') } });
  });

  it('holds a press that stays still, and has the shield up at once', () => {
    const thumb = new PressThumb(tell);
    thumb.down(1, 'heavy', 0, 0, 100);
    thumb.wait(150);
    expect(said).toEqual([]);
    thumb.wait(280);
    expect(said.at(-1)).toMatchObject({ at: 100, pad: { b: bit('heavy') } });
    thumb.down(2, 'shield', 0, 0, 300);
    expect(said.at(-1)).toMatchObject({ at: 300, pad: { b: bit('heavy') | bit('shield') } });
  });

  it('hops on a tap of Jump and jumps on a hold, at once, whatever else is down', () => {
    const thumb = new PressThumb(tell);
    thumb.down(1, 'special', 0, 0, 80);
    thumb.down(2, 'jump', 0, 0, 100);
    expect(said).toEqual([{ hand: LEAP, at: 100, pad: { ...REST, b: bit('jump') } }]);
    thumb.lift(2, 180);
    // Let go of before the feet leave the ground, 4 ticks in, though the finger took longer.
    expect(said.at(-1)).toMatchObject({ hand: LEAP, pad: { b: 0 } });
    expect(((said.at(-1)!.at - 100) * 60) / 1000).toBeLessThan(4);
    thumb.down(3, 'jump', 0, 0, 300);
    thumb.move(3, 40, 0, 350);
    thumb.lift(3, 500);
    expect(said.at(-1)).toMatchObject({ hand: LEAP, at: 500, pad: { b: 0 } });
    expect(said.every((s) => s.hand === LEAP)).toBe(true);
  });

  it('makes a swiped Hit a heavy one, where there is no button for that, and a tap or a hold not', () => {
    const thumb = new PressThumb(tell);
    thumb.heavySwipe = true;
    thumb.down(1, 'hit', 0, 0, 100);
    thumb.move(1, 30, 0, 130);
    expect(said.at(-1)).toMatchObject({ at: 100, pad: { cx: 1, b: bit('heavy') } });
    expect(thumb.held).toEqual([{ button: 'hit', aim: { x: 1, y: 0 } }]);
    thumb.lift(1, 160);
    thumb.down(2, 'hit', 0, 0, 200);
    thumb.wait(330);
    expect(said.at(-1)).toMatchObject({ at: 200, pad: { b: bit('hit') } });
    // Too late to be another hit.
    thumb.move(2, 30, 0, 360);
    expect(said.at(-1)).toMatchObject({ pad: { cx: 1, b: bit('hit') } });
  });

  it('grabs at once with a button of its own, and says where to throw them', () => {
    const thumb = new PressThumb(tell);
    thumb.down(1, 'grab', 0, 0, 100);
    expect(said.at(-1)).toMatchObject({ at: 100, pad: { b: bit('grab') } });
    thumb.move(1, -30, 0, 400);
    expect(said.at(-1)).toMatchObject({ at: 400, pad: { cx: -1, b: bit('grab') } });
  });
});

it('without jumps on the left thumb, up is only up', () => {
  const thumb = new MoveThumb(tell);
  thumb.leaps = false;
  thumb.down(100, 400, 1000);
  for (let i = 1; i <= 5; i++) thumb.move(100, 400 - 18 * i, 1000 + i * FRAME);
  thumb.wait(1300);
  expect(leaps()).toEqual([]);
  expect(said.at(-1)!.pad.y).toBeGreaterThan(0.9);
});
