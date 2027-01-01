import { describe, expect, it } from 'vitest';
import { Director, GRACE, LEAD } from './director.ts';
import { ticksOf, USUAL } from './feel.ts';
import { Match, packDrawn, readDrawn } from './match.ts';
import { Deck, FLASH_EVERY_MS, reelOf, STAGINGS, type Reel } from './reel.ts';
import { plan, SKILLS, strokeOf, type Skill } from './rival.ts';
import { readKept } from './settings.ts';
import { Recorder, Sketch } from './sketch.ts';
import { invent, LESSONS, ME, rivalsAt, spoil } from './spoilers.ts';
import { awards } from './text.ts';
import { isComic, pieces, readToPad, viewOf } from './wire.ts';

/** The same luck every time. */
function luck(seed: number): () => number {
  let n = seed >>> 0;
  return () => {
    n = (n + 0x6d2b79f5) >>> 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function of(coms: readonly Skill[], seed: number, rounds = 1): Match {
  const match = new Match({ rounds }, luck(seed));
  coms.forEach((skill, seat) => match.enter(seat, skill));
  return match;
}
function playOut(match: Match, seen?: (match: Match) => void): Match {
  match.newRound();
  for (let n = 0; match.phase !== 'over' && n < 500; n++) {
    if (match.phase === 'tally') match.turn();
    else {
      match.draw();
      match.act();
      seen?.(match);
      match.settle();
    }
  }
  return match;
}

describe('a match', () => {
  it('always ends, with a winner for every page, and never goes on for ever', () => {
    for (const players of [2, 3, 5, 8]) {
      const beats: number[] = [];
      const m = playOut(of(Array.from({ length: players }, () => 'easy'), players, 3), (at) => beats.push(at.beat));
      expect(m.phase).toBe('over');
      expect(m.round).toBeLessThanOrEqual(5);
      expect(Math.max(...beats)).toBeLessThan(25);
      expect(m.winners.length).toBeGreaterThan(0);
      expect(m.moments.length).toBeGreaterThan(0);
      const most = Math.max(...m.seats.map((s) => m.players[s]!.points));
      for (const s of m.winners) expect(m.players[s]!.points).toBe(most);
    }
  });
  it('takes one drawing from each, and only what they can draw', () => {
    const m = new Match({ rounds: 1 }, luck(1));
    m.enter(0);
    m.enter(1);
    m.newRound();
    expect(m.put(0, { stroke: [] })).toBe(false);
    m.draw();
    expect(m.put(0, { thump: { x: 0, y: 0, tick: 0 } })).toBe(false);
    expect(m.put(0, { stroke: [] })).toBe(true);
    expect(m.put(0, { stroke: [] })).toBe(false);
    expect(m.missing).toEqual([1]);
  });
  it('lets somebody in from the next page, and leaves the page as it is meanwhile', () => {
    const m = new Match({ rounds: 3 }, luck(2));
    m.enter(0);
    m.enter(1);
    m.newRound();
    const { paper } = m;
    for (let seat = 2; seat < 8; seat++) m.enter(seat);
    expect(m.fighters[4]!.on).toBe(false);
    expect(m.reach).toBeCloseTo(Math.max(...paper.flat().map((p) => p.x)));
    m.newRound();
    expect(m.left).toHaveLength(8);
  });
  it('goes on without somebody who left', () => {
    const m = new Match({ rounds: 1 }, luck(3));
    for (const seat of [0, 1, 2]) m.enter(seat);
    m.newRound();
    m.leave(2);
    expect(m.seats).toEqual([0, 1]);
    m.leave(1);
    m.draw();
    m.act();
    m.settle();
    expect(m.phase).toBe('tally');
    expect(m.last).toBe(0);
  });
  it('checks what a phone sends', () => {
    const stroke = [{ x: 1.234, y: 2 }, null, { x: 0, y: -3 }];
    expect(readDrawn(JSON.parse(JSON.stringify(packDrawn({ stroke }))), USUAL)).toEqual({ stroke: [{ x: 1.23, y: 2 }, null, { x: 0, y: -3 }] });
    expect(readDrawn(packDrawn({ thump: { x: 1, y: 2, tick: 9 } }), USUAL)).toEqual({ thump: { x: 1, y: 2, tick: 9 } });
    for (const bad of [null, 7, {}, { stroke: [1] }, { stroke: [1, null] }, { stroke: [1e9, 0] }, { stroke: Array(ticksOf(USUAL) * 2 + 2).fill(0) }, { thump: { x: 0, y: 0, tick: 0.5 } }, { thump: { x: 0, y: 0, tick: 1e6 } }, { thump: { x: 'a', y: 0, tick: 1 } }])
      expect(readDrawn(bad, USUAL)).toBeNull();
  });
  it('has something to say about everybody, and nothing twice', () => {
    const m = playOut(of(['hard', 'normal', 'easy', 'easy'], 9, 3));
    const given = awards(m.players, m.seats, m.winners);
    expect(given.map((a) => a.seat)).toEqual([0, 1, 2, 3]);
    const titles = given.map((a) => a.title).filter((t) => t !== 'Was also there' && t !== 'The last word');
    expect(new Set(titles).size).toBe(titles.length);
  });
});

describe('computer players', () => {
  it('take a better one for a better one', () => {
    let won = 0;
    for (let seed = 0; seed < 12; seed++) won += playOut(of(seed % 2 ? ['hard', 'easy'] : ['easy', 'hard'], seed)).last === seed % 2 ? 0 : 1;
    expect(won).toBeGreaterThanOrEqual(8);
  });
  it('draw what a finger could draw in the time there is', () => {
    const roll = luck(5);
    const m = of(['easy', 'easy', 'easy'], 5);
    m.newRound();
    for (const skill of SKILLS) expect(plan(0, m.fighters, m.paper, USUAL, skill, roll).stroke.length).toBeLessThanOrEqual(ticksOf(USUAL));
  });
});

describe('the clock', () => {
  function watch(people: number, step = 50) {
    const m = new Match({ rounds: 1 }, luck(7));
    for (let seat = 0; seat < 3; seat++) m.enter(seat, seat < people ? undefined : 'easy');
    const seen: string[] = [];
    const cues: number[] = [];
    const d = new Director(m, { began: (p) => seen.push(p), cue: (c) => cues.push(c.at) }, luck(8));
    d.begin();
    const until = (phase: string, most = 400) => {
      let n = 0;
      while (m.phase !== phase && n++ < most) d.step(step);
      return n * step;
    };
    return { m, d, seen, cues, until };
  }
  it('runs a match to its end by itself, and tells every cue once', () => {
    const { m, d, seen, cues } = watch(0);
    let told = 0;
    for (let n = 0; n < 6000 && m.phase !== 'over'; n++) {
      if (m.phase === 'roll' && d.at === 0) told += d.reel!.cues.length;
      d.step(50);
    }
    expect(m.phase).toBe('over');
    expect(seen.slice(0, 3)).toEqual(['look', 'draw', 'roll']);
    expect(cues.length).toBe(told);
  });
  it('doesn’t mind when nobody listens', () => {
    const m = of(['easy', 'easy'], 4);
    const d = new Director(m, {}, luck(1));
    d.begin();
    for (let n = 0; n < 6000 && m.phase !== 'over'; n++) d.step(50);
    expect(m.phase).toBe('over');
  });
  it('gives a slow phone a moment, and then goes on without it', () => {
    const { m, until } = watch(1);
    until('draw');
    const took = until('roll');
    expect(took).toBeGreaterThan(USUAL.seconds * 1000 + GRACE - 1);
    expect(took).toBeLessThan(USUAL.seconds * 1000 + GRACE + 200);
    expect(m.tracks[0]).toBeNull();
  });
  it('waits for the first touch of somebody alone', () => {
    const { m, d, until } = watch(1);
    d.waits = () => true;
    until('draw');
    for (let n = 0; n < 500; n++) d.step(50);
    expect(d.holding).toBe(true);
    d.touch();
    until('roll');
    expect(m.phase).toBe('roll');
  });
});

describe('the playback', () => {
  function reels(count: number): Reel[] {
    const deck = new Deck(luck(3));
    const all: Reel[] = [];
    for (let seed = 0; all.length < count; seed++) playOut(of(['easy', 'normal', 'easy', 'normal', 'easy'], seed), (m) => all.push(reelOf(m.take!, USUAL, deck)));
    return all;
  }
  const all = reels(60);
  it('never goes back in time, and shows everything that happened when it happened', () => {
    for (const reel of all.slice(0, 15)) {
      let was = 0;
      for (let ms = 0; ms < reel.length; ms += 16) {
        const tick = reel.tickAt(ms);
        expect(tick).toBeGreaterThanOrEqual(was);
        was = tick;
      }
      for (const cue of reel.cues) expect(Math.floor(reel.tickAt(cue.at + cue.hold + 1))).toBe(cue.tick);
    }
  });
  it('is never so long that people look at their phones', () => {
    for (const reel of all) expect(reel.length).toBeLessThan(USUAL.seconds * 1000 + 6500 + LEAD);
  });
  it('leaves time between two flashes', () => {
    for (const reel of all) {
      const at = reel.cues.filter((c) => c.big === 'negative').map((c) => c.at);
      for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(FLASH_EVERY_MS);
    }
  });
  it('uses every staging sooner or later, and never the same one twice in a row', () => {
    const shown = all.flatMap((r) => r.cues.flatMap((c) => (c.big ? [c.big] : [])));
    expect(new Set(shown)).toEqual(new Set(STAGINGS));
    for (let i = 1; i < shown.length; i++) expect(shown[i]).not.toBe(shown[i - 1]);
  });
});

describe('spoilers', () => {
  const does = (n: number, what: Parameters<typeof strokeOf>[0]) => {
    const s = LESSONS[n]!(USUAL);
    return spoil(s, strokeOf(what, s.fighters[ME]!, USUAL), USUAL).cleared;
  };
  const still = (n: number) => {
    const s = LESSONS[n]!(USUAL);
    return spoil(s, Array.from({ length: ticksOf(USUAL) }, () => s.fighters[ME]!), USUAL).cleared;
  };
  it('teaches a drag, a tap and a hold, each where it does it', () => {
    expect(does(0, [{ wait: 0, how: 'run', to: { x: 7, y: 0 } }])).toBe(true);
    expect(does(1, [{ wait: 0, how: 'run', to: { x: 7, y: 0 } }])).toBe(false);
    expect(does(1, [{ wait: 0, how: 'leap', to: { x: 5, y: 0 } }])).toBe(true);
    expect(still(0)).toBe(false);
    expect(still(1)).toBe(false);
    expect(still(2)).toBe(true);
  });
  it('makes up pages that can’t be left to themselves, with more people on them later', () => {
    expect([1, 4, 30].map(rivalsAt)).toEqual([1, 2, 4]);
    for (const level of [1, 6]) {
      const made = invent(level, USUAL, luck(level));
      let step = made.next();
      while (!step.done) step = made.next();
      const page = step.value;
      expect(page.fighters).toHaveLength(rivalsAt(level) + 1);
      expect(spoil(page, [], USUAL).cleared).toBe(false);
    }
  });
});

describe('a finger on the glass', () => {
  it('is never missed, however short the tap', () => {
    const r = new Recorder();
    r.down({ x: 1, y: 1 });
    r.up();
    expect([r.next(), r.next(), r.next()]).toEqual([{ x: 1, y: 1 }, null, null]);
  });
  it('is lifted for at least a moment between two touches', () => {
    const r = new Recorder();
    r.down({ x: 1, y: 1 });
    r.next();
    r.up();
    r.down({ x: 5, y: 5 });
    r.move({ x: 6, y: 5 });
    expect([r.next(), r.next(), r.next()]).toEqual([null, { x: 6, y: 5 }, { x: 6, y: 5 }]);
  });
  it('draws the same whether frames are quick or slow', () => {
    const draw = (step: number) => {
      const s = new Sketch({ x: -5, y: 0 }, [[{ x: -10, y: -10 }, { x: 10, y: -10 }, { x: 10, y: 10 }, { x: -10, y: 10 }]], USUAL);
      s.finger.down({ x: 3, y: 0 });
      for (let ms = step; !s.done; ms += step) s.until(ms);
      return s.pen.track;
    };
    expect(draw(100)).toEqual(draw(5));
  });
});

describe('between the screen and a phone', () => {
  const m = of(['easy', 'easy', 'easy'], 1);
  m.newRound();
  const view = viewOf({ phase: 'draw', title: 'Draw!', text: '', paper: m.paper, next: m.next, reach: m.reach, fighters: m.fighters, feel: USUAL });
  it('says everything a phone has to know', () => {
    expect(readToPad(JSON.parse(JSON.stringify(view)))).toEqual(view);
    expect(readToPad({ k: 'jolt', force: 0.5 })).toEqual({ k: 'jolt', force: 0.5 });
  });
  it('is checked', () => {
    for (const bad of [null, {}, { ...view, phase: 'x' }, { ...view, paper: [[{ x: 1 }]] }, { ...view, fighters: [{}] }, { ...view, feel: { ...USUAL, ink: 1e9 } }, { ...view, reach: 0 }, { k: 'jolt', force: 3 }, { k: 'comic', at: 3, of: 2, data: '' }]) expect(readToPad(bad)).toBeNull();
  });
  it('sends a picture in pieces that fit', () => {
    const url = `data:image/jpeg;base64,${'A'.repeat(130_000)}`;
    const all = pieces(url);
    expect(all.length).toBeGreaterThan(2);
    for (const p of all) expect(JSON.stringify(p).length).toBeLessThan(60_000);
    expect(all.map((p) => p.data).join('')).toBe(url);
    expect(isComic(url)).toBe(true);
    expect(isComic('javascript:alert(1)')).toBe(false);
  });
});

describe('what a browser remembers', () => {
  it('can be anything, and there is always somebody to fight', () => {
    for (const text of [null, '', 'null', '[]', '{"choices":{"people":99,"computers":-1,"skill":"x","pages":2},"best":"no"}']) expect(readKept(text)).toMatchObject({ best: 0, choices: { people: 1, computers: 3, skill: 'easy', pages: 3 } });
    expect(readKept('{"choices":{"people":1,"computers":0}}').choices.computers).toBe(3);
    expect(readKept('{"choices":{"people":2,"computers":0}}').choices.computers).toBe(0);
  });
});
