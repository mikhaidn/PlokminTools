import { describe, expect, it } from 'vitest';
import { Lookouts, spotOf, type Lookout, type Strip } from './lookouts.ts';
import type { Mark } from './tracker.ts';

const WIDE = 16 / 9;

interface Someone {
  x: number;
  size: number;
  /** Where the left knee is, in upper bodies from between the hips. */
  knee?: readonly [number, number];
  /** Only there while something is painted over. */
  phantom?: true;
}

function marksOf({ x, size, knee = [0.1, 0.8] }: Someone, y = 0.4): Mark[] {
  const at = (dx: number, dy: number): Mark => ({ x: (x + dx * size) / WIDE, y: y + dy * size, visibility: 1 });
  const marks = Array.from({ length: 33 }, () => at(0, 0));
  const pairs: [number, number, number][] = [[11, 0.36, 0], [13, 0.5, 0.5], [15, 0.5, 0.9], [23, 0.18, 1], [25, 0.2, 1.8], [27, 0.2, 2.6]];
  for (const [n, dx, dy] of pairs) [marks[n], marks[n + 1]] = [at(-dx, dy), at(dx, dy)];
  marks[25] = at(knee[0], 1 + knee[1]);
  return marks;
}

/** A tracker as it behaves: it stays with whoever it has found, and otherwise takes the largest it can see. */
function tracker(room: { people: Someone[] }): Lookout & { looks: number; hidden: readonly Strip[] } {
  let on: Someone | null = null;
  return {
    looks: 0,
    hidden: [],
    look(hidden) {
      this.looks++;
      this.hidden = hidden;
      const seen = room.people.filter((p) => (!p.phantom || hidden.length) && !hidden.some(([from, to]) => p.x / WIDE > from && p.x / WIDE < to));
      if (!on || !seen.includes(on)) on = seen.sort((a, b) => b.size - a.size)[0] ?? null;
      return on && marksOf(on);
    },
    forget: () => (on = null),
  };
}

function watch(people: Someone[], wanted = 2) {
  const room = { people };
  const trackers = [tracker(room), tracker(room)];
  const lookouts = new Lookouts();
  lookouts.use(trackers);
  const see = (times = 12) => {
    let found: number[] = [];
    for (let i = 0; i < times; i++) found = lookouts.see(wanted, WIDE).map((m) => Number(spotOf(m, WIDE).x.toFixed(2))).sort();
    return found;
  };
  return { room, trackers, see };
}

describe('looking for several people', () => {
  it('finds two who stand next to each other', () => {
    expect(watch([{ x: 0.7, size: 0.3 }, { x: 1.05, size: 0.3 }]).see()).toEqual([0.7, 1.05]);
  });

  it('finds somebody who comes in later, and forgets who leaves', () => {
    const { room, see } = watch([{ x: 0.7, size: 0.3 }]);
    expect(see()).toEqual([0.7]);
    room.people.push({ x: 1.2, size: 0.25 });
    expect(see()).toEqual([0.7, 1.2]);
    room.people.shift();
    expect(see()).toEqual([1.2]);
  });

  it('only looks for as many as play, and stays with the one it has', () => {
    const { room, trackers } = watch([{ x: 0.7, size: 0.3 }, { x: 1.05, size: 0.25 }], 1);
    const lookouts = new Lookouts();
    lookouts.use(trackers);
    lookouts.see(1, WIDE);
    expect(trackers[1]!.looks).toBe(0);
    for (let i = 0; i < 12; i++) lookouts.see(2, WIDE);
    room.people = room.people.slice(1);
    for (let i = 0; i < 12; i++) lookouts.see(2, WIDE);
    // The second one is following them now, and the first has nobody left.
    expect(lookouts.see(1, WIDE)).toHaveLength(1);
  });

  it('nobody is counted twice, whether it is a leg or a glimpse of nothing', () => {
    const leg = { x: 0.7, size: 0.3, knee: [-0.9, -0.95] as const };
    expect(watch([leg, { x: 0.7 - 0.9 * 0.3, size: 0.25 }]).see()).toEqual([0.7]);
    expect(watch([{ x: 0.7, size: 0.3 }, { x: 1.3, size: 0.25, phantom: true }]).see()).toEqual([0.7]);
    expect(watch([{ x: 0.7, size: 0.3 }, { x: 1.3, size: 0.1 }]).see()).toEqual([0.7]);
  });

  it('paints over the chest of the other one, unless that would hide who it follows', () => {
    const { room, trackers, see } = watch([{ x: 0.6, size: 0.3 }, { x: 1.1, size: 0.3 }]);
    see();
    const chests = trackers.map(({ hidden }) => hidden.map((strip) => strip.map((v) => (v * WIDE).toFixed(1))));
    expect(chests).toEqual([[['1.0', '1.2']], [['0.5', '0.7']]]);
    // They come closer.
    room.people[1]!.x = 0.82;
    see(2);
    expect(trackers.flatMap((t) => t.hidden)).toEqual([]);
  });

  it('looks less often for a second one while there is a first', () => {
    const { trackers, see } = watch([{ x: 0.7, size: 0.3 }]);
    see(30);
    expect(trackers[0]!.looks).toBe(30);
    expect(trackers[1]!.looks).toBeLessThan(12);
  });
});
