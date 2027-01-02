import { describe, expect, it } from 'vitest';
import { ideaFor } from './cook.ts';
import { DIALS, feelText, readFeel, USUAL } from './feel.ts';
import { dice, JOBS, setUp, type JobId } from './jobs.ts';
import { lengthOf } from './line.ts';
import { readKept } from './settings.ts';
import { agenda, CARTON, COUNT, JOBS_A_DAY, SET, Shift, TRIES, type Phase, type ShiftSettings } from './shift.ts';
import { awards, ending, JOB_TEXT, tallyText, verdict } from './text.ts';
import { pieces, readFromPad, readToPad, type PadView } from './wire.ts';

function shiftOf(people: number, settings: Partial<ShiftSettings> = {}, seed = 4) {
  const phases: Phase[] = [];
  const shift = new Shift({ feel: USUAL, ...settings }, { began: (p) => phases.push(p) }, dice(seed));
  for (let i = 0; i < people; i++) shift.enter(i);
  shift.begin();
  const until = (to: Phase) => {
    for (let i = 0; i < 4000 && shift.phase !== to; i++) shift.step(16);
    expect(shift.phase).toBe(to);
  };
  return { shift, phases, until };
}
/** Everybody draws a part of what works, no longer than their ink. */
function doIt(shift: Shift): void {
  const parts: number[][] = [];
  for (const line of ideaFor(shift.setup, shift.setup.ink, 0)) {
    let part: number[] = [];
    for (let i = 0; i < line.length; i += 2) {
      part.push(line[i]!, line[i + 1]!);
      if (lengthOf(part) < shift.ink) continue;
      parts.push(part);
      part = part.slice(-2);
    }
    if (lengthOf(part) > 0.3) parts.push(part);
  }
  shift.seats.forEach((seat, i) => shift.put(seat, parts[i] ?? [-4, -9.5, -3.5, -9.5], true));
}

describe('a session', () => {
  it('has six different jobs, and the hard ones last', () => {
    for (let i = 0; i < 20; i++) {
      const jobs = agenda(dice(i));
      expect(new Set(jobs).size).toBe(JOBS_A_DAY);
      expect(['hook', 'fall', 'draught', 'boat']).toContain(jobs.at(-1));
    }
  });
  it('brings what they haven’t had, until they have had everything', () => {
    let seen: JobId[] = [];
    for (let i = 0; i < 2; i++) {
      const jobs = agenda(dice(i), seen);
      // Six easy ones and four of each other kind, so twice nothing comes again.
      expect(jobs.filter((j) => seen.includes(j))).toEqual([]);
      seen = [...seen, ...jobs];
    }
    expect(agenda(dice(9), seen).slice(0, 3).sort()).toEqual(seen.slice(0, 3).sort());
  });
  it('counts down before anything falls, and not at all for whoever can’t wait', () => {
    for (const [count, expected] of [[3, [3, 2, 1]], [0, []]] as const) {
      const heard: number[] = [];
      const shift = new Shift({ feel: { ...USUAL, count } }, { counted: (n) => heard.push(n) }, dice(4));
      shift.enter(0);
      shift.begin();
      while (shift.phase !== 'draw') shift.step(16);
      shift.put(0, [0, -9, 1, -9], true);
      while ((shift.phase as Phase) !== 'set') shift.step(16);
      let ms = 0;
      for (; (shift.phase as Phase) === 'set'; ms += 16) shift.step(16);
      expect(heard).toEqual(expected);
      expect(ms).toBeGreaterThanOrEqual(count ? 3 * COUNT : SET);
      expect(ms).toBeLessThan(count ? 3 * COUNT + 400 : SET + 400);
    }
  });
  it('waits for everybody, and then goes on by itself', () => {
    const { shift, until } = shiftOf(2);
    until('draw');
    expect(shift.put(0, [0, -9, 1, -9], true)).toBe(true);
    for (let i = 0; i < 150; i++) shift.step(16);
    expect(shift.phase).toBe('draw');
    shift.put(1, [0, -8, 1, -8], false);
    for (let i = 0; i < 100; i++) shift.step(16);
    expect(shift.phase).toBe('draw');
    shift.put(1, [0, -8, 1, -8], true);
    for (let i = 0; i < 80; i++) shift.step(16);
    expect(shift.phase).toBe('set');
  });
  it('takes what there is when time is up', () => {
    const { shift, until } = shiftOf(2);
    until('draw');
    shift.put(0, [0, -9, 1, -9], false);
    until('roll');
    expect(shift.take!.lines).toHaveLength(1);
  });
  it('takes no more than somebody has ink for, and nothing from anybody who isn’t in it', () => {
    const { shift, until } = shiftOf(2);
    until('draw');
    shift.enter(5);
    expect(shift.put(0, [-4.5, -9, 4.5, -9, -4.5, -8.8, 4.5, -8.6], true)).toBe(false);
    expect(shift.put(5, [0, -9, 1, -9], true)).toBe(false);
  });
  it('costs an egg when it goes wrong, and shows the same job with the last lines', () => {
    const { shift, until } = shiftOf(1);
    const { seed, id } = shift.setup;
    until('draw');
    shift.put(0, [-4, -9.8, -3, -9.8], true);
    until('tally');
    expect(shift.eggs).toBe(CARTON - 1);
    until('look');
    expect([shift.setup.seed, shift.setup.id, shift.go]).toEqual([seed, id, 2]);
    expect(shift.ghosts).toHaveLength(1);
  });
  it('gives up on a job after a few eggs, and ends with the last egg', () => {
    const { shift, until } = shiftOf(1);
    const jobs = new Map<number, number>();
    while ((shift.phase as Phase) !== 'over') {
      jobs.set(shift.no, (jobs.get(shift.no) ?? 0) + 1);
      until('draw');
      shift.put(0, [-4, -9.8, -3, -9.8], true);
      until('tally');
      while (shift.phase === 'tally') shift.step(50);
    }
    expect([...jobs.values()]).toEqual([TRIES, CARTON - TRIES]);
    expect(shift.eggs).toBe(0);
    expect(ending(shift)).toEqual({ title: 'Breakfast for everybody', text: '0 of 6 jobs done, 6 eggs fried.' });
  });
  it('can be done by four people with a plan, in well under five minutes', () => {
    const { shift, until } = shiftOf(4, {}, 2);
    let ms = 0;
    for (; shift.phase !== 'over' && ms < 600_000; ms += 16) {
      if (shift.phase === 'draw' && !shift.drawn.size) doIt(shift);
      shift.step(16);
    }
    until('over');
    expect(shift.saved).toBeGreaterThanOrEqual(4);
    expect(ms).toBeLessThan(300_000);
    expect(shift.done.every((d) => d.seats.length === 4)).toBe(true);
    const given = awards(shift.records);
    expect(given.map((a) => a.seat)).toEqual([0, 1, 2, 3]);
  });
  it('goes on for ever when practising', () => {
    const { shift, until } = shiftOf(1, { practice: 'table', level: 3 });
    const first = shift.setup.seed;
    for (let i = 0; i < 2; i++) {
      until('draw');
      shift.put(0, [-4, -9.8, -3, -9.8], true);
      until('tally');
      until('look');
      expect(shift.setup.seed).toBe(first);
    }
    expect(shift.eggs).toBe(CARTON);
  });
  it('goes on without somebody who leaves, and keeps what they drew', () => {
    const { shift, until } = shiftOf(3);
    until('draw');
    shift.put(1, [0, -9, 1, -9], false);
    shift.leave(1);
    shift.leave(2);
    shift.put(0, [0, -8, 1, -8], true);
    until('roll');
    expect(shift.seats).toEqual([0, 1]);
  });
});

describe('what it says', () => {
  it('has words for every job', () => {
    for (const id of JOBS) expect(JOB_TEXT[id].short.length).toBeLessThanOrEqual(30);
  });
  it('says something after every try', () => {
    const { shift, until } = shiftOf(1);
    until('draw');
    shift.put(0, [-4, -9.8, -3, -9.8], true);
    until('tally');
    expect(verdict(shift)).toBeTruthy();
    expect(tallyText(shift)).toBe('Once more, all together. 5 eggs left.');
  });
  it('gives everybody something else, and nothing to somebody alone', () => {
    const of = (carried: number, ink: number, stuck: number) => ({ drew: 6, carried, fair: 1.5, ink, stuck, saved: 4 });
    const given = awards(new Map([[0, of(3.6, 6, 6)], [2, of(0.2, 5.5, 6)], [3, of(1.2, 2, 6)], [6, of(1, 6, 0)]]));
    expect(given.map((a) => a.title)).toEqual(['Load-bearing', 'Mostly decorative', 'Straight to the point', 'Independent']);
    expect(given[0]!.why).toBe('carried 2.4 times their share');
    expect(awards(new Map([[0, of(6, 6, 0)]]))).toEqual([]);
  });
});

describe('between the big screen and a phone', () => {
  const view: PadView = { k: 'view', phase: 'draw', turn: 3, title: 'Draw!', text: '', job: 'hook', level: 2, seed: 99, on: true, ink: 5.5, at: 0, ghosts: [[0, 1, 2, 3]], feel: USUAL };
  it('passes on what it knows, and nothing else', () => {
    expect(readToPad(JSON.parse(JSON.stringify(view)))).toEqual(view);
    expect(readToPad({ k: 'lines', turn: 3, lines: [[1, [0, 0, 1, 1]]] })).toBeTruthy();
    for (const bad of [null, 'hi', { ...view, job: 'dance' }, { ...view, ghosts: [[1]] }, { ...view, feel: { ...USUAL, ink: 99 } }, { k: 'lines', turn: 3, lines: [[1, ['x', 2]]] }, { k: 'jolt', force: 7 }]) expect(readToPad(bad)).toBeNull();
  });
  it('takes a line from a phone, if it is one', () => {
    const line = { k: 'line', turn: 1, n: 4, line: [0, -1, 2, -1], up: false };
    expect(readFromPad(line)).toEqual(line);
    for (const bad of [{ ...line, line: [1, 2, 3] }, { ...line, line: [1, Infinity] }, { ...line, n: -1 }, { ...line, up: 1 }]) expect(readFromPad(bad)).toBeNull();
  });
  it('cuts a picture up, and nothing is lost', () => {
    const url = 'x'.repeat(100_001);
    expect(pieces(url).map((p) => p.data).join('')).toBe(url);
  });
  it('shows the phone the same job', () => {
    expect(JSON.stringify(setUp(view.job, view.level, view.seed, 1))).toBe(JSON.stringify(setUp('hook', 2, 99, 1)));
  });
});

describe('what is remembered', () => {
  it('takes whatever was kept', () => {
    expect(readKept(null)).toEqual({ feel: '', people: 1, job: 'bridge', level: 2, best: null, seen: [] });
    expect(readKept('{"seen":["boat","x","roof"]}').seen).toEqual(['boat', 'roof']);
    expect(readKept('{"people":9,"job":"x","best":{"jobs":99}}')).toEqual(readKept('nonsense'));
    expect(readKept('{"people":3,"best":{"jobs":4,"eggs":0}}')).toMatchObject({ people: 3, best: { jobs: 4, eggs: 0 } });
  });
  it('reads and writes the feel as text', () => {
    const feel = readFeel('ink=1.5 glue=99 nonsense=3');
    expect(feelText(feel)).toBe('ink=1.5 glue=1.5');
    expect(feelText(USUAL)).toBe('');
    for (const d of DIALS) expect(USUAL[d.id]).toBeGreaterThanOrEqual(d.from);
  });
});
