import { describe, expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { PAD } from './pad.ts';
import { fresh, reached, read, scored } from './progress.ts';
import { readNews, readSteer, Steering } from './wire.ts';

describe('steering from a phone', () => {
  const said = (x: number, y: number, opens = 0) => ({ k: 'steer' as const, x, y, opens });
  it('loses nothing when a message gets lost', () => {
    const s = new Steering();
    s.hear(said(100, 100));
    s.hear(said(130, 90, 1));
    expect(s.take()).toEqual({ dx: 30, dy: -10, open: true });
    expect(s.take()).toEqual({ dx: 0, dy: 0, open: false });
  });
  it('doesn’t jump when a page starts counting again', () => {
    const s = new Steering();
    s.hear(said(500, 0, 4));
    s.hear(said(0, 0, 0));
    expect(s.take()).toEqual({ dx: 0, dy: 0, open: false });
  });
  it('believes nothing odd', () => {
    for (const odd of [null, 3, {}, said(NaN, 0), said(0, Infinity), said(0, 0, 1.5), { ...said(0, 0), k: 'x' }]) expect(readSteer(odd)).toBeNull();
    const news = { k: 'news', phase: 'fly', held: false, parcels: 2, cars: 1, spare: 3, down: -1, hits: 0 };
    expect(readNews(news)).toEqual(news);
    for (const odd of [{ parcels: 9 }, { phase: 'lunch' }, { held: 1 }, { down: -3 }]) expect(readNews({ ...news, ...odd })).toBeNull();
  });
  it('works from a stick too', () => {
    const script = Script.of(PAD).hold({ left: [1, 0] }, 320).press('a');
    const last = script.said.at(-1);
    const steer = last?.t === 'game' ? readSteer(last.data) : null;
    expect(steer!.x).toBeGreaterThan(50);
    expect([steer!.y, steer!.opens]).toEqual([0, 1]);
  });
});

describe('what is kept', () => {
  it('survives anything that is stored', () => {
    for (const text of [null, '', '7', '{"open":4}', '{"level":"x","reach":99,"best":{"mail":-1}}']) expect(read(text)).toEqual(fresh());
  });
  it('remembers stops and scores for each timetable', () => {
    const kept = read(JSON.stringify(scored(reached(fresh(), 'mail', 2), 'mail', 500)));
    expect([kept.open, kept.best.mail]).toEqual([{ milk: 1, mail: 3, redeye: 1 }, 500]);
    expect(scored(kept, 'mail', 20).best.mail).toBe(500);
  });
});
