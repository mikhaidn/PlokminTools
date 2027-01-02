/** Lines that do the job, more or less: for trying out the numbers, and for showing somebody alone how it could be done. Pure. */
import { LINE, type JobId, type Setup } from './jobs.ts';
import { lengthOf, Pen, pointsOf, Walls, type Line } from './line.ts';
import type { Spot } from './world.ts';

type Roll = () => number;
const p = (x: number, y: number): Spot => ({ x, y });
/** Part of a circle, from one angle to another, clockwise from the right. */
export const arc = (x: number, y: number, r: number, from: number, to: number, tall = r): Spot[] => Array.from({ length: 15 }, (_, i) => {
  const a = from + ((to - from) * i) / 14;
  return p(x + r * Math.cos(a), y + tall * Math.sin(a));
});

/** What somebody would draw who has thought about it, as strokes that hang together. Not turned round. */
const IDEAS: Record<JobId, (s: Setup) => Spot[][]> = {
  bridge: (s) => {
    const [left, right] = [s.rails[1]!.b, s.rails[2]!.a];
    return [[p(left.x - 0.7, left.y - 0.5), p(left.x + 0.2, left.y - 0.3), p(right.x - 0.2, right.y - 0.35), p(right.x + 1, right.y - 0.25)], [p(0, (left.y + right.y) / 2), p(0, -0.2)]];
  },
  roof: () => [[p(-3, -0.2), p(-2.2, -3), p(0, -4.3), p(2.2, -3), p(3, -0.2)], [p(-2.6, -1), p(-0.5, -1)], [p(2.6, -1), p(0.5, -1)]],
  table: () => [[p(-0.95, -4.1), ...arc(0, -3.2, 0.95, Math.PI, 0, -0.66).reverse().reverse(), p(0.95, -4.1)], [p(-0.9, -3.4), p(-3, -3.3), p(-3, -2)], [p(0.9, -3.4), p(3, -3.3), p(3, -2)]],
  catch: () => [[p(-1.5, -3.6), p(0, -0.4), p(3.4, -0.4), p(4.7, -6.5)], [p(-0.6, -2), p(-3.3, -0.2)], [p(4, -3), p(4.8, -0.2)]],
  hook: () => [[p(-2.6, -8.5), p(0.9, -8.5), p(0.9, -7.2), p(0.1, -4.6), p(-0.6, -3.3), p(-2.4, -3.3), p(-2.8, -4.6)]],
  stand: (s) => {
    const { x, y } = s.eggs[0]!;
    return [[p(x - 0.9, y - 0.3), p(x - 0.5, y + 0.75), p(x + 0.5, y + 0.75), p(x + 0.9, y - 0.3)], [p(x - 0.4, y + 0.9), p(x - 2, -0.2)], [p(x + 0.4, y + 0.9), p(x + 2, -0.2)], [p(x - 1.6, -1.4), p(x + 1.6, -1.4)]];
  },
  hill: (s) => {
    const { x, y } = s.eggs[0]!;
    return [arc(x, y, 1.75, 0, 2 * Math.PI), [p(x - 1.7, y + 0.8), p(x + 1.7, y + 0.8)]];
  },
  fall: (s) => {
    const { x, y } = s.eggs[0]!;
    return [arc(x, y - 0.4, 4, Math.PI + 0.3, 2 * Math.PI - 0.3, 3.6), [p(x - 2.6, y - 3), p(x - 0.8, y), p(x - 0.5, y + 0.7), p(x + 0.5, y + 0.7), p(x + 0.8, y), p(x + 2.6, y - 3)]];
  },
  twins: (s) => s.eggs.flatMap(({ x, y }) => [[p(x - 0.95, y + 1.1), p(x - 0.8, y + 1.75), p(x + 0.8, y + 1.75), p(x + 0.95, y + 1.1)], [p(x - 0.7, y + 1.9), p(x - 1.1, -0.2)], [p(x + 0.7, y + 1.9), p(x + 1.1, -0.2)]]),
  half: () => [[p(-4.7, -3.4), p(-3.6, -0.25), p(3.6, -0.25), p(4.7, -3.4)]],
  belt: (s) => {
    const { x, y } = s.rails[1]!.b;
    return [[p(x + 0.5, y + 1.2), p(x + 0.5, -0.25), p(4.6, -0.25), p(4.8, y - 0.6)]];
  },
  melon: (s) => {
    const { x, y } = s.eggs[0]!;
    // Up, over, and a strut against the stove.
    return [[p(x - 3.1, y + 0.3), p(x - 0.9, y - 1), p(x + 0.7, y - 1), p(4.8, -0.2)]];
  },
  draught: (s) => {
    const { y } = s.eggs[0]!;
    return [[p(0, y - 0.85), p(-0.8, y - 0.7), p(-1.75, y + 0.4), p(-1.7, y + 1.1), p(1.7, y + 1.1), p(1.75, y + 0.4), p(0.8, y - 0.7), p(0, y - 0.85)]];
  },
  boat: () => [[p(-3, -2.35), p(3, -2.35)], [p(-2.6, -2.5), p(-1, -3.9), p(-0.6, -3.35), p(0.6, -3.35), p(1, -3.9), p(2.6, -2.5)], [p(-2.5, -2), p(2.5, -2)]],
};
const around = (s: Spot, flip: boolean): Spot => (flip ? p(-s.x, s.y) : s);

/** `slip` is how far somebody is off, in units. Each stroke is a line of somebody's, and is as long as the ink lets it be. */
export function ideaFor(setup: Setup, ink: number, slip = 0, roll: Roll = Math.random): Line[] {
  // Ideas are for the way round that it isn't.
  const plain: Setup = setup.flip ? { ...setup, rails: setup.rails.map((r) => ({ ...r, a: around(r.a, true), b: around(r.b, true) })), eggs: setup.eggs.map((e) => ({ ...e, x: -e.x })) } : setup;
  const walls = new Walls(setup);
  const lines: Line[] = [];
  let left = ink;
  for (const stroke of IDEAS[setup.id](plain)) {
    const pen = new Pen(walls, left);
    const off = () => (roll() + roll() - 1) * slip;
    const [ox, oy] = [off(), off()];
    stroke.forEach((s, i) => {
      const to = around(p(s.x + ox + off() * 0.5, s.y + oy + off() * 0.5), setup.flip);
      if (i) pen.move(to);
      else pen.down(to);
    });
    if (pointsOf(pen.line).length < 2) continue;
    lines.push(pen.line);
    left -= lengthOf(pen.line);
    if (left < LINE * 4) break;
  }
  return lines;
}
