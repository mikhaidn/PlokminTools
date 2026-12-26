import { beforeEach, describe, expect, it } from 'vitest';
import { BLADE, BladeThumb, FEET, FeetThumb, LEAP } from './gestures.ts';
import { bit, HIGH, LOW, MID, REST, WALKS, type Hand, type Pad } from './rules.ts';

let said: { hand: Hand; pad: Pad; at: number }[] = [];
const tell = (hand: Hand, pad: Pad, at: number) => void said.push({ hand, pad, at });
beforeEach(() => void (said = []));

const FRAME = 1000 / 60;
const START = 1000;
function slide(dx: number, dy: number, frames: number, thumb = new FeetThumb(tell), from = START): FeetThumb {
  thumb.down(100, 300, from);
  for (let i = 1; i <= frames; i++) thumb.move(100 + (dx * i) / frames, 300 + (dy * i) / frames, from + i * FRAME);
  return thumb;
}
const pressed = (hand: Hand) => said.filter((s) => s.hand === hand && s.pad.b);
const feet = () => said.filter((s) => s.hand === FEET).map((s) => s.pad.x);

describe('the thumb that is the feet', () => {
  it('rests, walks and runs, the further it slides', () => {
    slide(12, 0, 10);
    expect(new Set(feet())).toEqual(new Set([0]));
    slide(28, 0, 10);
    expect(feet().at(-1)).toBe(WALKS);
    slide(-60, 0, 10);
    expect(feet().at(-1)).toBe(-1);
  });

  it('a thumb that trembles at the edge of a run doesn’t change it', () => {
    const thumb = slide(39, 0, 10);
    said = [];
    for (let i = 1; i <= 20; i++) thumb.move(139 - (i % 2) * 4, 300, 1600 + i * FRAME);
    expect(new Set(feet())).toEqual(new Set([1]));
  });

  it('stops when it comes back a little, and turns round before it is all the way back', () => {
    const thumb = slide(90, 0, 30);
    expect(feet().at(-1)).toBe(1);
    const back = (by: number) => thumb.move(190 - by, 300, 1600 + by * 4);
    back(38);
    expect(feet().at(-1)).toBe(0);
    back(66);
    expect(feet().at(-1)).toBe(-WALKS);
    back(86);
    expect(feet().at(-1)).toBe(-1);
    thumb.lift(2000);
    expect(feet().at(-1)).toBe(0);
    expect(pressed(LEAP)).toEqual([]);
  });

  it('jumps with a swipe up, from when it began, also while walking', () => {
    const thumb = slide(30, -60, 6);
    expect(pressed(LEAP)).toHaveLength(1);
    expect(pressed(LEAP)[0]!.pad.b).toBe(bit('jump'));
    expect(pressed(LEAP)[0]!.at).toBe(START);
    expect(feet().at(-1)).toBe(WALKS);
    thumb.wait(START + 200);
    expect(said.findLast((s) => s.hand === LEAP)!.pad).toEqual(REST);
  });

  it('ducks for as long as it stays down', () => {
    const thumb = slide(0, 50, 5);
    expect(pressed(LEAP)[0]!.pad.b).toBe(bit('duck'));
    thumb.wait(3000);
    expect(said.filter((s) => s.hand === LEAP)).toHaveLength(1);
    thumb.move(100, 320, 3100);
    expect(said.at(-1)).toMatchObject({ hand: LEAP, pad: REST });
  });

  it('stays down while it slides sideways, to crawl', () => {
    const thumb = slide(0, 50, 5);
    for (let i = 1; i <= 20; i++) thumb.move(100 + i * 2, 350 - i * 0.8, START + 300 + i * FRAME);
    expect(feet().at(-1)).not.toBe(0);
    expect(said.filter((s) => s.hand === LEAP)).toHaveLength(1);
  });

  it('doesn’t jump when it only wanders', () => {
    slide(5, -40, 60);
    expect(pressed(LEAP)).toEqual([]);
  });
});

describe('the thumb that is the blade', () => {
  const blade = () => new BladeThumb(tell);
  const guards = () => said.filter((s) => s.hand === BLADE).map((s) => s.pad.g);

  it('holds the blade where it is', () => {
    const thumb = blade();
    thumb.down(1, 300, 100, 0.2, START);
    thumb.move(1, 300, 200, 0.5, START + 300);
    thumb.move(1, 300, 230, 0.68, START + 320); // hardly past the line
    thumb.move(1, 300, 260, 0.8, START + 340);
    thumb.lift(1, START + 600);
    expect(guards()).toEqual([HIGH, MID, LOW]);
    expect(pressed(BLADE)).toEqual([]);
  });

  it('lunges at the height of a tap, from when it landed', () => {
    const thumb = blade();
    thumb.down(1, 300, 100, 0.9, START);
    thumb.lift(1, START + 80);
    expect(pressed(BLADE)).toEqual([{ hand: BLADE, pad: { ...REST, g: LOW, b: bit('lunge') }, at: START }]);
    thumb.wait(START + 200);
    // Again straight away is another one.
    thumb.down(1, 300, 100, 0.9, START + 210);
    thumb.lift(1, START + 260);
    expect(pressed(BLADE)).toHaveLength(2);
  });

  it('throws with a flick to either side, once', () => {
    const thumb = blade();
    thumb.down(1, 300, 100, 0.1, START);
    for (let i = 1; i <= 6; i++) thumb.move(1, 300 - i * 14, 100 + i, 0.1, START + i * FRAME);
    thumb.lift(1, START + 120);
    expect(pressed(BLADE).map((s) => s.pad)).toEqual([{ ...REST, g: HIGH, b: bit('throw') }]);
  });

  it('throws with a flick that a thumb bends', () => {
    const thumb = blade();
    thumb.down(1, 300, 100, 0.5, START);
    for (let i = 1; i <= 4; i++) thumb.move(1, 300 - i * 10, 100 - i * 7, 0.45, START + i * FRAME);
    expect(pressed(BLADE).map((s) => s.pad.b)).toEqual([bit('throw')]);
  });

  it('throws with the button, at the height the blade is held', () => {
    const thumb = blade();
    thumb.down(1, 300, 100, 0.1, START);
    thumb.lift(1, START + 500);
    thumb.toss(START + 900);
    expect(pressed(BLADE)).toEqual([{ hand: BLADE, pad: { ...REST, g: HIGH, b: bit('throw') }, at: START + 900 }]);
  });

  it('lets a second finger tap while the first rests', () => {
    const thumb = blade();
    thumb.down(1, 300, 100, 0.5, START);
    thumb.down(2, 320, 20, 0.1, START + 500);
    thumb.lift(2, START + 560);
    thumb.lift(1, START + 900);
    expect(pressed(BLADE).map((s) => s.pad.g)).toEqual([HIGH]);
  });
});
