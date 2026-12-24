import { describe, expect, it } from 'vitest';
import { ensure, runSuite, tells, type Load, type Suite } from './kit.ts';

const twice: Suite = {
  needs: ['twice'],
  checks: [
    { name: 'doubles', run: ({ start }) => ensure(start().code.twice!(2) === 4, 'not double') },
    { name: 'after a while', tries: 5, run: async ({ start, env }) => (await env.sleep(10), ensure(start().code.twice!(3) === 6, 'not double')) },
  ],
};

describe('runSuite', () => {
  it('passes good code and counts the tries', async () => {
    const r = await runSuite(twice, () => ({ twice: (n: number) => n * 2 }));
    expect(r.map((x) => [x.name, x.ok, x.tries])).toEqual([['doubles', true, 1], ['after a while', true, 5]]);
  });

  it('says why bad code fails, and on which try', async () => {
    const r = await runSuite(twice, ({ now }) => ({ twice: (n: number) => (now() ? n : n * 2) }));
    expect(r[0]!.ok).toBe(true);
    expect(r[1]).toMatchObject({ ok: false, why: 'not double', failedTry: 1, tries: 5 });
  });

  it('asks for a function that is missing before running anything', async () => {
    const r = await runSuite(twice, () => ({}));
    expect(r).toHaveLength(1);
    expect(r[0]!.why).toContain('twice');
  });

  it('keeps console output of a passing check, and passes on where an error came from', async () => {
    const chatty: Load = ({ console }) => ({ twice: (n: number) => (console.log('got', n), n * 2) });
    expect((await runSuite(twice, chatty))[0]!.lines).toMatchObject([{ kind: 'log', what: 'got 2' }]);
    const broken: Load = () => ({ twice: () => (undefined as any).x });
    const r = await runSuite(twice, broken, { lineOf: () => 7 });
    expect(r[0]).toMatchObject({ ok: false, line: 7, why: expect.stringContaining('TypeError') });
  });
});

describe('tells', () => {
  const add = (fn: (a: number, b: number) => unknown) => () => fn;
  const suite: Suite = { needs: ['test'], checks: tells(add((a, b) => a + b), [add((a, b) => a * b), add(() => new Promise(() => {}))]) };
  const run = async (test: (...args: any[]) => unknown) => (await runSuite(suite, () => ({ test }))).map((r) => r.ok);
  const must = (ok: boolean) => {
    if (!ok) throw new Error('wrong');
  };

  it('wants a test that accepts what works and turns down the rest', async () => {
    expect(await run(async (f) => must((await f(2, 3)) === 5))).toEqual([true, true, true]);
    expect(await run(async (f) => must((await f(2, 2)) === 4))).toEqual([true, false, true]);
    expect(await run(() => must(false))).toEqual([false, true, true]);
  });
});
