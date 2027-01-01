import { describe, expect, it } from 'vitest';
import { newClimb } from './climb.ts';
import { Echo } from './echo.ts';
import { TIMBER } from './timber.ts';
import { climbFrom, enter, hear, leave, newRace, noRace, OVER_MS, pass, ranking, READY_MS, reportOf, scoresOf, type Race, type Report } from './race.ts';
import { packNews, packSaid, packSpots, readSaid, readToPhone } from './wire.ts';

const at = (rest: number, more: Partial<Report> = {}): Report => ({ t: 1000, x: 1, y: rest + 0.82, hx: 2, hy: rest + 1, rest, best: rest, falls: 0, top: false, ...more });
const going = (seats: number[], minutes = 3): Race => pass(newRace(seats, minutes, 'timber'), READY_MS);
const say = (race: Race, seat: number, said: Report) => hear(race, seat, said).race;
/** As it arrives: as text. */
const sent = (data: unknown): unknown => JSON.parse(JSON.stringify(data));

describe('a race', () => {
  it('counts down first, and nothing counts before that', () => {
    const race = newRace([0, 2], 3, 'timber');
    expect(say(race, 0, at(18, { top: true }))).toBe(race);
    expect(going([0, 2])).toMatchObject({ phase: 'go', left: 180_000 });
  });

  it('is over as soon as somebody is at the top', () => {
    const race = say(say(going([0, 1]), 0, at(9)), 1, at(18, { top: true }));
    expect(race).toMatchObject({ phase: 'over', winners: [1] });
    expect(ranking(race).map((r) => r.seat)).toEqual([1, 0]);
    expect(scoresOf(race)).toEqual([9, 19]);
    expect(pass(race, OVER_MS)).toMatchObject({ phase: 'off', winners: [1] });
  });

  it('goes to whoever is highest when time runs out, and to both when they are level', () => {
    const race = say(say(say(going([0, 1, 2]), 0, at(7.51)), 1, at(7.49)), 2, at(3));
    expect(ranking(race).map((r) => r.place)).toEqual([1, 1, 3]);
    expect(pass(race, 180_000)).toMatchObject({ phase: 'over', winners: [0, 1] });
  });

  it('has no winner when nobody left the meadow, or only somebody who has gone', () => {
    expect(pass(say(going([0, 1]), 0, at(0.4)), 1e9).winners).toEqual([]);
    expect(pass(leave(say(going([0, 1]), 0, at(9)), 0), 1e9).winners).toEqual([]);
  });

  it('mentions a fall once, and not a slip', () => {
    const race = say(going([0]), 0, at(9));
    const fall = hear(race, 0, at(2, { t: 1100 }));
    expect(fall.fell).toBe(7);
    expect(hear(fall.race, 0, at(2, { t: 1200 })).fell).toBe(0);
    expect(hear(race, 0, at(7, { t: 1100 })).fell).toBe(0);
  });

  it('ignores what was overtaken on the way, but not somebody who comes back with a new clock', () => {
    const race = say(going([0]), 0, at(9, { t: 50_000 }));
    expect(say(race, 0, at(3, { t: 49_000 }))).toBe(race);
    const back = enter(leave(race, 0), 0);
    expect(back.runners[0]).toMatchObject({ rest: 9, here: true });
    expect(say(back, 0, at(10, { t: 20 })).runners[0]!.rest).toBe(10);
  });

  it('takes somebody in the middle, at the start of the mountain', () => {
    const race = enter(going([0]), 3);
    expect(climbFrom('timber', 3, race.runners[3]!)).toEqual(newClimb(TIMBER, 3));
    expect(enter(noRace, 0)).toBe(noRace);
  });
});

describe('what phones and the big screen say', () => {
  it('arrives as it was sent', () => {
    const climb = newClimb(TIMBER, 1);
    const race = say(going([0, 1]), 1, reportOf(climb, 1234.5678));
    expect(readSaid(sent(packSaid(race.runners[1]!)))).toMatchObject({ t: 1234.568, x: climb.s.x, rest: 0, top: false });
    expect(readToPhone(sent(packNews(race, true, [{ seat: 1, name: 'Ben' }], 1)))).toMatchObject({ k: 'race', mountain: 'timber', phase: 'go', held: true, people: [{ seat: 1, name: 'Ben' }], you: { x: climb.s.x } });
    expect(readToPhone(sent(packSpots(race)))).toMatchObject({ k: 'all', at: [{ seat: 0 }, { seat: 1, t: 1234.568 }] });
    expect(readToPhone(sent(packNews(noRace, false, [], 0)))).toMatchObject({ phase: 'off', you: null });
  });

  it('is dropped when it makes no sense', () => {
    const good = packSaid(at(3));
    for (const bad of [null, 7, {}, { ...good, k: 'x' }, { ...good, x: 1e9 }, { ...good, y: '3' }, { ...good, top: 1 }]) expect(readSaid(bad)).toBeNull();
    const news = packNews(going([0]), false, [], 0);
    for (const bad of [null, { k: 'all', left: 1 }, { k: 'all', left: 1, at: [[9, 0, 0, 0, 0, 0, 0]] }, { ...news, mountain: 'everest' }, { ...news, phase: 'x' }, { ...news, winners: [99] }]) expect(readToPhone(bad)).toBeNull();
  });
});

describe('somebody else’s snowman', () => {
  const spot = (t: number, x: number) => ({ t, x, y: 1, hx: x, hy: 2 });
  it('moves smoothly between the times that he is heard of', () => {
    const echo = new Echo();
    expect(echo.at(0)).toBeNull();
    for (let i = 0; i <= 10; i++) echo.hear(spot(i * 50, i * 0.1), 7000 + i * 50 + (i % 3) * 20);
    const xs = [0, 16, 32, 48, 64].map((ms) => echo.at(7400 + ms)!.x);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeCloseTo(0.032, 2);
    expect(echo.at(7400)!.vx).toBeCloseTo(2, 1);
  });
  it('waits where he was when nothing more is heard', () => {
    const echo = new Echo();
    for (let i = 0; i <= 4; i++) echo.hear(spot(i * 50, i * 0.1), i * 50);
    expect(echo.at(60_000)).toMatchObject({ vx: 0 });
    expect(echo.at(60_000)!.x).toBeLessThan(0.7);
  });
  it('is somewhere else at once after a jump, and after a reload', () => {
    const echo = new Echo();
    echo.hear(spot(90_000, 1), 100);
    echo.hear(spot(90_050, 20), 150);
    expect(echo.at(200)!.x).toBe(20);
    echo.hear(spot(10, 20.5), 5000);
    expect(echo.at(5000)!.x).toBe(20.5);
  });
});
