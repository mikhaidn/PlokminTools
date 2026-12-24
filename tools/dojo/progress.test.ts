import { describe, expect, it } from 'vitest';
import { challenges } from './challenges.ts';
import { bringBack, codeFor, edited, empty, forReview, hasPassed, minutes, nextUp, parseProgress, pass, startOver, workOn } from './progress.ts';

const [first, second] = challenges as [(typeof challenges)[0], (typeof challenges)[0]];
const MIN = 60_000;

describe('progress', () => {
  it('starts empty, also when what was stored is broken', () => {
    for (const raw of [null, '', '{', '[]', '{"v":2}', '{"v":1}', 'null']) expect(parseProgress(raw)).toEqual(empty());
    const p = empty();
    edited(workOn(p, first.id), 'x', 1);
    expect(parseProgress(JSON.stringify(p))).toEqual(p);
  });

  it('knows what comes next', () => {
    const p = empty();
    expect(nextUp(p)).toBe(first);
    pass(workOn(p, first.id), 1);
    expect([hasPassed(p, first.id), nextUp(p)]).toEqual([true, second]);
    for (const c of challenges) pass(workOn(p, c.id), 1);
    expect(nextUp(p)).toBeUndefined();
  });

  it('times a pass from the first keystroke, and keeps the best', () => {
    const w = workOn(empty(), first.id);
    edited(w, 'a', 0);
    edited(w, 'ab', 5 * MIN);
    expect(pass(w, 30 * MIN)).toBe(30 * MIN);
    startOver(w, first);
    edited(w, 'b', 100 * MIN);
    expect(pass(w, 112 * MIN)).toBe(12 * MIN);
    expect(w).toMatchObject({ passes: 2, best: 12 * MIN, passed: new Date(30 * MIN).toISOString() });
  });

  it('keeps no time when it took more than one sitting', () => {
    const w = workOn(empty(), first.id);
    edited(w, 'a', 0);
    expect(pass(w, 600 * MIN)).toBeUndefined();
    expect(w.best).toBeUndefined();
  });

  it('starting over keeps your code, and you can get it back', () => {
    const p = empty();
    const w = workOn(p, first.id);
    startOver(w, first);
    expect(bringBack(w)).toBe(false);
    edited(w, 'mine', 1);
    startOver(w, first);
    expect(codeFor(p, first)).toBe(first.start);
    expect(bringBack(w)).toBe(true);
    expect(codeFor(p, first)).toBe('mine');
  });

  it('says how long in words', () => {
    expect([10_000, MIN, 24.4 * MIN].map(minutes)).toEqual(['under a minute', '1 minute', '24 minutes']);
  });

  it('asks a reviewer to point at problems, with the rules and the code', () => {
    const text = forReview(first, 'const x = 1;\n');
    expect(text).toContain("don't rewrite it");
    expect(text).toContain(first.rules[0]);
    expect(text).toContain('```js\nconst x = 1;\n```');
  });
});
