/** Level 3: things fail. */
import { ensure, failure, made, tells, type Make, type Scene, type Suite } from '../sandbox/kit.ts';
import { show, type Env } from '../sandbox/world.ts';

const coded = (code: string, message = code) => Object.assign(new Error(message), { code });

// ---------- Build: rate limiter ----------

const limit = ({ start }: Scene, perSecond: number, burst: number) => made(start().code.createLimiter!({ perSecond, burst }), 'createLimiter', ['tryTake', 'take']);
const near = (got: number, want: number) => Math.abs(got - want) <= 2;

export const limiter: Suite = {
  needs: ['createLimiter'],
  checks: [
    {
      name: 'A burst, and no more',
      run(scene) {
        const l = limit(scene, 10, 3);
        const got = Array.from({ length: 5 }, () => l.tryTake());
        ensure(show(got) === '[true, true, true, false, false]', `With a burst of 3, five tries at once gave ${show(got)}.`);
      },
    },
    {
      name: 'Tokens come back on time, part by part',
      async run(scene) {
        const { env } = scene;
        const l = limit(scene, 10, 3);
        for (let i = 0; i < 3; i++) l.tryTake();
        await env.sleep(90);
        ensure(l.tryTake() === false, 'At 10 a second, the next one is due after 100 ms. It was let through after 90.');
        await env.sleep(15);
        ensure(l.tryTake() === true, 'At 10 a second, the next one is due after 100 ms. After 105 it was still refused.');
        ensure(l.tryTake() === false, 'Two were let through 105 ms after the burst.');
        const m = limit(scene, 10, 3);
        let yes = 0;
        for (let t = 0; t <= 10_000; t += 7) {
          if (m.tryTake()) yes++;
          await env.sleep(7);
        }
        ensure(yes >= 102 && yes <= 103, `Asked every 7 ms for 10 seconds at 10 a second, with a burst of 3, it let ${yes} through. Wanted 103.`);
      },
    },
    {
      name: 'A quiet hour doesn’t pile up',
      async run(scene) {
        const l = limit(scene, 10, 3);
        for (let i = 0; i < 3; i++) l.tryTake();
        await scene.env.sleep(3_600_000);
        const got = Array.from({ length: 10 }, () => l.tryTake()).filter(Boolean).length;
        ensure(got === 3, `After an hour with nothing to do, it let ${got} through at once. The burst is 3.`);
      },
    },
    {
      name: 'take() lets everyone through, in order and at the pace',
      async run(scene) {
        const { env, world } = scene;
        const l = limit(scene, 100, 1);
        const passed: [number, number][] = [];
        world.explain.push(() => `${passed.length} of 11 callers got through.`);
        await Promise.all(
          Array.from({ length: 11 }, async (_, i) => {
            await l.take();
            passed.push([i, env.now()]);
            world.note(`caller ${i}`, 'goes');
          }),
        );
        ensure(
          passed.every(([i], n) => i === n),
          `Callers 0 to 10 lined up in that order, and went through as ${passed.map(([i]) => i).join(', ')}.`,
        );
        const off = passed.find(([i, at]) => !near(at, i * 10));
        ensure(!off, `At 100 a second, caller ${off?.[0]} is due after ${(off?.[0] ?? 0) * 10} ms, and went after ${off?.[1]}.`);
      },
    },
    {
      name: 'Whoever gives up leaves no gap',
      async run(scene) {
        const { env, world } = scene;
        const l = limit(scene, 10, 1);
        await l.take();
        const quit = Array.from({ length: 5 }, async (_, i) => {
          const stop = new AbortController();
          env.setTimeout(() => {
            world.note(`caller ${i + 1}`, 'gives up');
            stop.abort();
          }, 20);
          const err = await failure(() => l.take(stop.signal));
          ensure(err, `Caller ${i + 1} gave up after 20 ms, and take() still resolved.`);
          ensure(env.now() < 60, `Caller ${i + 1} gave up after 20 ms, and heard back only after ${env.now()}.`);
        });
        const behind = Promise.resolve(l.take()).then(() => env.now());
        world.note('caller 6', 'waits behind them');
        await Promise.all(quit);
        const at: number = await behind;
        ensure(near(at, 100), `Five callers gave up. The one behind them could go after 100 ms, and went after ${at}.`);
        await l.take();
        ensure(near(env.now(), 200), `The next one after that is due at 200 ms, and went at ${env.now()}.`);
      },
    },
    {
      name: 'Whoever has already given up takes nothing',
      async run(scene) {
        const l = limit(scene, 10, 1);
        const stop = new AbortController();
        stop.abort();
        ensure(await failure(() => l.take(stop.signal)), 'take() got a signal that was already aborted, and resolved anyway.');
        ensure(l.tryTake() === true, 'A caller who had already given up used the only token.');
      },
    },
  ],
};

// ---------- Break: try again ----------

type Retry = (fn: () => Promise<unknown>, o: { tries: number; base: number; cap: number }) => Promise<unknown>;
interface Flaw {
  extraTry?: boolean;
  waitsAtTheEnd?: boolean;
  hidesError?: boolean;
  ignoresFinal?: boolean;
  fixedWait?: boolean;
  noCap?: boolean;
  noGrowth?: boolean;
}
const retryWith =
  (flaw: Flaw): Make =>
  ({ env }: { env: Env }): Retry =>
  async (fn, { tries, base, cap }) => {
    const all = tries + (flaw.extraTry ? 1 : 0);
    for (let n = 0; ; n++) {
      try {
        return await fn();
      } catch (err) {
        const last = n + 1 >= all;
        const final = !flaw.ignoresFinal && (err as { final?: boolean }).final;
        if ((last && !flaw.waitsAtTheEnd) || final) {
          if (flaw.hidesError && !final) return undefined;
          throw err;
        }
        const most = Math.min(flaw.noCap ? Infinity : cap, base * (flaw.noGrowth ? 1 : 2 ** n));
        await env.sleep(flaw.fixedWait ? most : env.random() * most);
        if (last) throw err;
      }
    }
  };

export const retry: Suite = {
  needs: ['test'],
  checks: tells(retryWith({}), [
    retryWith({ extraTry: true }),
    retryWith({ hidesError: true }),
    retryWith({ waitsAtTheEnd: true }),
    retryWith({ ignoresFinal: true }),
    retryWith({ noCap: true }),
    retryWith({ noGrowth: true }),
    retryWith({ fixedWait: true }),
  ]),
};

// ---------- Trace: charged twice ----------

/** A payment provider that knows its keys, and whose answers sometimes get lost. */
function keyedProvider({ start, world }: Scene, loses: (call: number) => boolean) {
  const charges: { id: string; key: string; amount: number }[] = [];
  let calls = 0;
  return {
    charges,
    calls: () => calls,
    server() {
      const { proc, code, db } = start('checkout');
      const provider = {
        charge: ({ key, amount }: { key: string; amount: number }) => {
          const lost = loses(++calls);
          return proc.call<{ id: string }>(
            `provider.charge ${show({ key, amount })}`,
            (done, fail) => {
              if (amount === 13) return fail(coded('declined', 'card declined'));
              let charge = charges.find((c) => c.key === key);
              if (!charge) {
                charge = { id: `ch_${charges.length + 1}`, key, amount };
                charges.push(charge);
                world.note('provider', `takes ${amount} for key ${key}`);
              }
              if (lost) return fail(coded('timeout', 'no answer'));
              done({ id: charge.id });
            },
            lost ? 1000 : 80 + world.latency(),
          );
        },
      };
      return { checkout: (order: { id: string; amount: number }) => code.checkout!(db, provider, order) as Promise<unknown> };
    },
  };
}

export const twice: Suite = {
  needs: ['checkout'],
  checks: [
    {
      name: 'A calm day',
      async run(scene) {
        const p = keyedProvider(scene, () => false);
        const got = await p.server().checkout({ id: 'o1', amount: 500 });
        ensure(got === 'ch_1' && p.charges.length === 1, `Order o1 went through, and checkout returned ${show(got)}. Wanted the charge’s id, 'ch_1'.`);
        ensure(scene.store.peek('orders', 'o1')?.paid === true, 'Order o1 was paid, and the database doesn’t say so.');
      },
    },
    {
      name: 'One answer gets lost',
      async run(scene) {
        const p = keyedProvider(scene, (n) => n === 1);
        await p.server().checkout({ id: 'o1', amount: 500 });
        ensure(p.charges.length === 1, `The first answer got lost, and the customer was charged ${p.charges.length} times.`);
      },
    },
    {
      name: 'Every answer gets lost, and the customer presses Pay again',
      async run(scene) {
        const p = keyedProvider(scene, (n) => n <= 4);
        ensure(await failure(() => p.server().checkout({ id: 'o1', amount: 500 })), 'Four answers got lost, and checkout still said it worked.');
        scene.world.note('customer', 'presses Pay again');
        await p.server().checkout({ id: 'o1', amount: 500 });
        ensure(p.charges.length === 1, `The customer pressed Pay twice for one order, and was charged ${p.charges.length} times.`);
      },
    },
    {
      name: 'Two orders are two charges',
      async run(scene) {
        const p = keyedProvider(scene, () => false);
        await Promise.all([p.server().checkout({ id: 'o1', amount: 500 }), p.server().checkout({ id: 'o2', amount: 500 })]);
        ensure(p.charges.length === 2, `Orders o1 and o2 are both for 500, and there ${p.charges.length === 1 ? 'was only one charge' : `were ${p.charges.length} charges`}.`);
      },
    },
    {
      name: 'A declined card isn’t tried again',
      async run(scene) {
        const p = keyedProvider(scene, () => false);
        const err = await failure(() => p.server().checkout({ id: 'o1', amount: 13 }));
        ensure((err as { code?: string })?.code === 'declined' && p.calls() === 1, `The card was declined. checkout should pass that error on after one call. It made ${p.calls()}.`);
      },
    },
    {
      name: 'A hundred bad days',
      tries: 100,
      async run(scene) {
        const p = keyedProvider(scene, () => scene.env.random() < 0.4);
        for (const id of ['o1', 'o2', 'o3']) await failure(() => p.server().checkout({ id, amount: 500 }));
        ensure(p.charges.length <= 3, `Three orders were charged ${p.charges.length} times.`);
      },
    },
  ],
};

// ---------- Model: pay once ----------

type Answer = { status?: string; charge?: string } | undefined;

/** A provider without keys: calling it twice takes the money twice. */
function plainProvider({ start, store, world }: Scene, loses: (call: number) => 'before' | 'after' | false) {
  const taken: { id: string; reference: string; amount: number }[] = [];
  let calls = 0;
  let servers = 0;
  let held = '';
  return {
    taken,
    calls: () => calls,
    /** Set when a transaction was open while the provider worked. */
    held: () => held,
    handle: async (request: { key: string; amount: number }): Promise<Answer> => {
      const { proc, code, db } = start(`server ${++servers}`);
      const outside = <T>(label: string, effect: (done: (v: T) => void, fail: (e: unknown) => void) => void, ms: number) => {
        if ([...store.open].some((tx) => tx.who === proc.name)) held ||= label;
        return proc.call(label, effect, ms);
      };
      const provider = {
        charge: ({ reference, amount }: { reference: string; amount: number }) => {
          const lost = loses(++calls);
          return outside<{ id: string }>(
            `provider.charge ${show({ reference, amount })}`,
            (done, fail) => {
              if (lost !== 'before') {
                taken.push({ id: `ch_${taken.length + 1}`, reference, amount });
                world.note('provider', `takes ${amount} for ${reference}`);
              }
              if (lost) return fail(coded('timeout', 'no answer'));
              done({ id: taken.at(-1)!.id });
            },
            lost ? 3000 : 200 + 10 * world.latency(),
          );
        },
        find: (reference: string) => outside<{ id: string } | undefined>(`provider.find ${reference}`, (done) => done(taken.find((c) => c.reference === reference)), 50 + world.latency()),
      };
      return (await code.handle!(db, provider, request)) as Answer;
    },
  };
}
const paid = (a: Answer, id = 'ch_1') => a?.status === 'paid' && a.charge === id;

export const charge: Suite = {
  needs: ['handle'],
  checks: [
    {
      name: 'Pays, and says so again when asked again',
      async run(scene) {
        const p = plainProvider(scene, () => false);
        const first = await p.handle({ key: 'k1', amount: 500 });
        ensure(paid(first), `The payment went through, and handle returned ${show(first)}. Wanted { status: 'paid', charge: 'ch_1' }.`);
        const again = await p.handle({ key: 'k1', amount: 500 });
        ensure(p.taken.length === 1, `The same request came twice, and the money was taken ${p.taken.length} times.`);
        ensure(paid(again) && p.calls() === 1, `The same request came again after it was paid. It got ${show(again)}, and the provider was called ${p.calls()} times.`);
      },
    },
    {
      name: 'Refuses a key that comes back with another amount',
      async run(scene) {
        const p = plainProvider(scene, () => false);
        const first = p.handle({ key: 'k1', amount: 500 });
        await scene.env.sleep(100);
        const early = await p.handle({ key: 'k1', amount: 900 });
        await first;
        const late = await p.handle({ key: 'k1', amount: 900 });
        ensure(early?.status === 'refused' && late?.status === 'refused', `Key k1 was used for 500 and came back with 900. It got ${show(early)} while the first was running, and ${show(late)} after.`);
        ensure(p.taken.length === 1, `Key k1 was used with two amounts, and the money was taken ${p.taken.length} times.`);
      },
    },
    {
      name: 'The same request at two servers at once',
      tries: 120,
      async run(scene) {
        const p = plainProvider(scene, () => false);
        const both = await Promise.all([p.handle({ key: 'k1', amount: 500 }), p.handle({ key: 'k1', amount: 500 })]);
        ensure(p.taken.length === 1, `The same request reached two servers at once, and the money was taken ${p.taken.length} times.`);
        ensure(both.some((a) => paid(a)) && both.every((a) => paid(a) || a?.status === 'pending'), `One should hear 'paid' and the other 'paid' or 'pending'. They heard ${show(both)}.`);
      },
    },
    {
      name: 'No answer from the provider, then the phone asks again',
      tries: 20,
      async run(scene) {
        const when = scene.n % 2 ? 'after' : 'before';
        scene.world.note('checker', when === 'after' ? 'the provider will take the money, but its answer gets lost' : 'the first call to the provider gets lost on the way');
        const p = plainProvider(scene, (n) => n === 1 && when);
        const first = await p.handle({ key: 'k1', amount: 500 });
        ensure(first?.status === 'pending', `The provider didn’t answer, so nobody knows yet. handle returned ${show(first)}. Wanted { status: 'pending' }.`);
        const again = await p.handle({ key: 'k1', amount: 500 });
        ensure(p.taken.length === 1, `The phone asked again after a timeout, and now the money was taken ${p.taken.length} times.`);
        ensure(paid(again), `The second request should find out what happened and finish the job. It got ${show(again)}.`);
      },
    },
    {
      name: 'After a timeout, two phones ask again at once',
      tries: 150,
      async run(scene) {
        const p = plainProvider(scene, (n) => n === 1 && 'before');
        await p.handle({ key: 'k1', amount: 500 });
        await Promise.all([p.handle({ key: 'k1', amount: 500 }), p.handle({ key: 'k1', amount: 500 })]);
        const end = await p.handle({ key: 'k1', amount: 500 });
        ensure(p.taken.length > 0, 'The payment was never finished, however often the phone asked.');
        ensure(p.taken.length === 1, `Two servers tried to finish the same payment, and the money was taken ${p.taken.length} times.`);
        ensure(paid(end), `Afterwards, the same request got ${show(end)}.`);
      },
    },
    {
      name: 'Holds no transaction open while the provider works',
      async run(scene) {
        const p = plainProvider(scene, () => false);
        await p.handle({ key: 'k1', amount: 500 });
        ensure(!p.held(), `A transaction was open during ${p.held()}. The provider can take seconds, and everyone else would wait.`);
      },
    },
  ],
};
