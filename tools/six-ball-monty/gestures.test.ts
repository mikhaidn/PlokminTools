import { beforeEach, describe, expect, it } from 'vitest';
import { Finger } from './gestures.ts';
import type { Act } from './table.ts';

let said: Act[];
let finger: Finger;
beforeEach(() => {
  said = [];
  // Half a ball is 20 px, and the middle is at 200.
  finger = new Finger((act) => said.push(act), () => 20, () => 200);
});
/** From one point to another in `ms`, a move every 10 ms. */
function drag([x, y]: [number, number], [dx, dy]: [number, number], ms: number, lift = true): void {
  finger.down({ t: 0, x, y });
  for (let t = 10; t < ms; t += 10) finger.move({ t, x: x + (dx * t) / ms, y: y + (dy * t) / ms });
  if (lift) finger.up({ t: ms, x: x + dx, y: y + dy });
}
const shifts = () => said.reduce((sum, a) => sum + (a.do === 'shift' ? a.by : 0), 0);

describe('one finger', () => {
  it('turns with a tap, and back on the left half', () => {
    drag([300, 300], [2, 3], 90);
    drag([100, 300], [0, 0], 90);
    expect(said).toEqual([{ do: 'turn', by: 1 }, { do: 'turn', by: -1 }]);
  });
  it('does nothing when it only rests', () => {
    drag([300, 300], [2, 3], 700);
    expect(said).toEqual([]);
  });
  it('keeps the piece under it when it slides, there and back', () => {
    drag([200, 300], [104, 6], 400);
    expect(shifts()).toBe(5);
    expect(said.every((a) => a.do === 'shift')).toBe(true);
    said = [];
    drag([200, 300], [-66, 0], 400);
    expect(shifts()).toBe(-3);
  });
  it('drops with a flick down, and doesn’t move on the way', () => {
    drag([200, 300], [12, 140], 100);
    expect(shifts()).toBe(0);
    expect(said.at(-1)).toEqual({ do: 'drop' });
  });
  it('hurries while it is pulled down, and doesn’t drop when it lets go', () => {
    drag([200, 300], [3, 90], 800, false);
    expect(said).toEqual([{ do: 'soft', on: true }]);
    finger.up({ t: 1200, x: 203, y: 390 });
    expect(said).toEqual([{ do: 'soft', on: true }, { do: 'soft', on: false }]);
  });
  it('stops hurrying when the system takes it away', () => {
    drag([200, 300], [3, 90], 800, false);
    finger.cancel();
    finger.up({ t: 900, x: 0, y: 0 });
    expect(said.at(-1)).toEqual({ do: 'soft', on: false });
    expect(said).toHaveLength(2);
  });
});
