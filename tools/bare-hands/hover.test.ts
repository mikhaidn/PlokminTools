import { describe, expect, it } from 'vitest';
import { HOLD_MS, Hover, type Dot, type Target } from './hover.ts';

const A: Target = { id: 'a', left: 0, top: 0, right: 100, bottom: 100 };
const B: Target = { id: 'b', left: 200, top: 0, right: 300, bottom: 100 };
const [onA, onB, off]: Dot[] = [{ x: 50, y: 50 }, { x: 250, y: 50 }, { x: 150, y: 50 }];

/** Thirty times a second, from `from` for `ms`. Everything that was chosen. */
function hold(hover: Hover, hands: readonly Dot[], from: number, ms: number): string[] {
  const chosen: string[] = [];
  for (let t = from; t < from + ms; t += 33) chosen.push(...[hover.feed(hands, [A, B], t) ?? []].flat());
  return chosen;
}

describe('Hover', () => {
  it('chooses what a hand stays on, and nothing it only passes', () => {
    const hover = new Hover();
    hold(hover, [off!], 0, 200);
    expect(hold(hover, [onB!], 200, HOLD_MS / 2)).toEqual([]);
    expect(hover.part('b')).toBeGreaterThan(0.3);
    expect(hold(hover, [onA!], 200 + HOLD_MS / 2, HOLD_MS + 100)).toEqual(['a']);
    expect(hover.part('b')).toBe(0);
  });

  it('takes no notice of a hand that was there already, until it has been away', () => {
    const hover = new Hover();
    expect(hold(hover, [onA!], 0, 3 * HOLD_MS)).toEqual([]);
    hold(hover, [off!], 4000, 100);
    expect(hold(hover, [onA!], 4100, HOLD_MS + 100)).toEqual(['a']);
    // The next screen has something in the same place.
    hover.renew();
    expect(hold(hover, [onA!], 6000, 3 * HOLD_MS)).toEqual([]);
  });

  it('can take a hand that stays where it was for meant', () => {
    const hover = new Hover();
    hover.renew(true);
    expect(hold(hover, [onA!], 0, HOLD_MS + 300)).toEqual([]);
    expect(hold(hover, [onA!], HOLD_MS + 300, HOLD_MS + 300)).toEqual(['a']);
  });

  it('forgives a hand that is lost for a moment', () => {
    const hover = new Hover();
    hold(hover, [off!], 0, 100);
    hold(hover, [onA!], 100, HOLD_MS * 0.7);
    hold(hover, [], 100 + HOLD_MS * 0.7, 70);
    expect(hold(hover, [onA!], 1000, HOLD_MS * 0.6)).toEqual(['a']);
  });

  it('chooses again and again for a hand that stays, so a setting goes round', () => {
    const hover = new Hover();
    hold(hover, [off!], 0, 100);
    expect(hold(hover, [onA!], 100, HOLD_MS * 2.3)).toEqual(['a', 'a']);
  });

  it('doesn’t jump when it hears nothing for a while', () => {
    const hover = new Hover();
    hover.feed([off!], [A], 0);
    hover.feed([onA!], [A], 30);
    expect(hover.feed([onA!], [A], 9000)).toBeNull();
  });
});
