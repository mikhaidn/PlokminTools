/** Level 1: one thing at a time. */
import { ensure, made, tells, type Make, type Suite } from '../sandbox/kit.ts';
import { same, show } from '../sandbox/world.ts';

export const queue: Suite = {
  needs: ['createQueue'],
  checks: [
    {
      name: 'First in, first out',
      run({ start }) {
        const q = made(start().code.createQueue!(10), 'createQueue', ['push', 'shift', 'size']);
        for (const x of ['a', 'b', 'c']) q.push(x);
        const got = [q.shift(), q.shift(), q.shift()];
        ensure(same(got, ['a', 'b', 'c']), `a, b and c went in, and ${show(got)} came out.`);
      },
    },
    {
      name: 'Says no when it’s full, and yes again after a shift',
      run({ start }) {
        const q = made(start().code.createQueue!(2), 'createQueue', ['push', 'shift', 'size']);
        const said = [q.push(1), q.push(2), q.push(3)];
        ensure(same(said, [true, true, false]), `With room for two, three pushes returned ${show(said)}. Wanted [true, true, false].`);
        ensure(q.size() === 2, `size() is ${show(q.size())} with two items waiting.`);
        q.shift();
        ensure(q.push(4) === true, 'After a shift there was room again, but push returned something else than true.');
        const rest = [q.shift(), q.shift()];
        ensure(same(rest, [2, 4]), `2 and 4 should be left, and ${show(rest)} came out.`);
      },
    },
    {
      name: 'Knows an empty queue from an item like 0 or false',
      run({ start }) {
        const q = made(start().code.createQueue!(5), 'createQueue', ['push', 'shift', 'size']);
        ensure(q.shift() === undefined && q.size() === 0, 'An empty queue should give undefined and have size 0.');
        for (const x of [0, '', false, null]) q.push(x);
        const got = [q.shift(), q.shift(), q.shift(), q.shift()];
        ensure(same(got, [0, '', false, null]), `0, '', false and null went in, and ${show(got)} came out.`);
        ensure(q.size() === 0 && q.shift() === undefined, 'After taking everything out, it should be empty again.');
      },
    },
    {
      name: 'Keeps its order through a long, busy day',
      tries: 20,
      run({ start, env }) {
        const room = 1 + Math.floor(env.random() * 6);
        const q = made(start().code.createQueue!(room), 'createQueue', ['push', 'shift', 'size']);
        const model: number[] = [];
        for (let i = 0; i < 2000; i++) {
          if (env.random() < 0.55) {
            const took = q.push(i);
            ensure(took === model.length < room, `With ${model.length} of ${room} places taken, push returned ${show(took)}.`);
            if (took) model.push(i);
          } else {
            const got = q.shift();
            const want = model.shift();
            ensure(got === want, `Step ${i}: shift gave ${show(got)}, and ${show(want)} was next.`);
          }
          ensure(q.size() === model.length, `Step ${i}: size() is ${show(q.size())}, and ${model.length} are waiting.`);
        }
      },
    },
    {
      name: 'Stays quick with 100,000 waiting',
      run({ start }) {
        const many = 100_000;
        const q = made(start().code.createQueue!(many), 'createQueue', ['push', 'shift', 'size']);
        const began = performance.now();
        for (let i = 0; i < many; i++) q.push(i);
        for (let i = 0; i < many; i++) {
          const got = q.shift();
          if (got !== i) ensure(false, `Item ${i} was next, and ${show(got)} came out.`);
          if (i % 500 === 0 && performance.now() - began > 400) {
            ensure(false, `After ${Math.round(performance.now() - began)} ms only ${i.toLocaleString('en')} of 100,000 were out. Taking one out gets slower the longer the queue is.`);
          }
        }
      },
    },
  ],
};

// ---------- Break: paginate ----------

type Cut = (items: any[], size: number) => any[][];
const cutter =
  (fn: Cut): Make =>
  () =>
    fn;

export const pages: Suite = {
  needs: ['test'],
  checks: tells(
    cutter((items, size) => {
      const out = [];
      for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
      return out;
    }),
    [
      cutter((items, size) => {
        const out = [];
        for (let i = 0; i <= items.length; i += size) out.push(items.slice(i, i + size));
        return items.length ? out : [];
      }),
      cutter((items, size) => {
        const out = [];
        for (let i = 0; i + size <= items.length; i += size) out.push(items.slice(i, i + size));
        return out;
      }),
      cutter((items, size) => {
        const out: any[][] = [[]];
        for (const x of items) {
          if (out.at(-1)!.length === size) out.push([]);
          out.at(-1)!.push(x);
        }
        return out;
      }),
      cutter((items, size) => {
        if (items.length && items.length <= size) return items;
        const out = [];
        for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
        return out;
      }),
      cutter((items, size) => {
        const out = [];
        while (items.length) out.push(items.splice(0, size));
        return out;
      }),
    ],
  ),
};

// ---------- Trace: streak ----------

const days = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const streak: Suite = {
  needs: ['streak'],
  checks: [
    {
      name: 'Counts the first nine days',
      run({ start }) {
        const { streak } = start().code;
        for (let d = 1; d <= 9; d++) ensure(streak!(days(1, d), d) === d, `Solved days 1 to ${d}, and the streak on day ${d} is ${show(streak!(days(1, d), d))}.`);
      },
    },
    {
      name: 'Still counts on day 10',
      run({ start }) {
        const got = start().code.streak!(days(1, 10), 10);
        ensure(got === 10, `Solved days 1 to 10, and the streak on day 10 is ${show(got)}.`);
      },
    },
    {
      name: 'Counts on day 100 and beyond, whatever the order',
      tries: 15,
      run({ start, env }) {
        const last = 90 + Math.floor(env.random() * 60);
        const first = last - Math.floor(env.random() * 60);
        const shuffled = days(first, last).sort(() => env.random() - 0.5);
        const got = start().code.streak!(shuffled, last);
        ensure(got === last - first + 1, `Solved days ${first} to ${last}, and the streak on day ${last} is ${show(got)}. Wanted ${last - first + 1}.`);
      },
    },
    {
      name: 'Handles gaps, repeats, no days, and days after today',
      run({ start }) {
        const { streak } = start().code;
        const cases: [number[], number, number][] = [
          [[1, 2, 4, 5], 5, 2],
          [[3, 3, 2, 2], 3, 2],
          [[1, 2, 3], 5, 0],
          [[], 4, 0],
          [[8, 9, 10, 11, 12], 10, 3],
        ];
        for (const [solved, today, want] of cases) {
          const got = streak!(solved, today);
          ensure(got === want, `streak(${show(solved)}, ${today}) is ${show(got)}. Wanted ${want}.`);
        }
      },
    },
  ],
};

// ---------- Model: one result per player per day ----------

const holds = (rows: [string, unknown][], ms: number) => JSON.stringify(rows).includes(String(ms));

export const results: Suite = {
  needs: ['submit', 'players'],
  checks: [
    {
      name: 'Counts the players of a day',
      async run({ start }) {
        const { code, db } = start('server');
        await code.submit!(db, { player: 'ana', day: 12, ms: 48200 });
        await code.submit!(db, { player: 'bo', day: 12, ms: 51900 });
        const got = await code.players!(db, 12);
        ensure(got === 2, `Ana and Bo finished day 12, and players(db, 12) gave ${show(got)}.`);
        const none = await code.players!(db, 13);
        ensure(none === 0, `Nobody finished day 13, and players(db, 13) gave ${show(none)}.`);
      },
    },
    {
      name: 'Sending it again changes nothing',
      async run({ start, store }) {
        const { code, db } = start('server');
        await code.submit!(db, { player: 'ana', day: 12, ms: 48200 });
        await code.submit!(db, { player: 'ana', day: 12, ms: 48200 });
        const got = await code.players!(db, 12);
        ensure(got === 1, `Ana sent the same result twice, and day 12 now has ${show(got)} players.`);
        await code.submit!(db, { player: 'ana', day: 12, ms: 99999 });
        ensure(holds(store.everything(), 48200) && !holds(store.everything(), 99999), 'A second, different time for Ana replaced her first one. The first result counts.');
      },
    },
    {
      name: 'Keeps players and days apart',
      async run({ start }) {
        const { code, db } = start('server');
        await code.submit!(db, { player: 'ana', day: 12, ms: 48200 });
        await code.submit!(db, { player: 'ana', day: 13, ms: 40100 });
        await code.submit!(db, { player: 'ana1', day: 2, ms: 60300 });
        await code.submit!(db, { player: 'ana', day: 1, ms: 70400 });
        const got = [await code.players!(db, 12), await code.players!(db, 13), await code.players!(db, 2), await code.players!(db, 1)];
        ensure(same(got, [1, 1, 1, 1]), `ana finished days 1, 12 and 13, and ana1 finished day 2. Players on days 12, 13, 2 and 1: ${show(got)}. Wanted one each.`);
      },
    },
    {
      name: 'Two copies at the same moment still count once',
      tries: 80,
      async run({ start, store, world }) {
        world.note('checker', 'the same result reaches two servers at once');
        const [a, b] = [start('server A'), start('server B')];
        await Promise.all([a, b].map((s) => s.code.submit!(s.db, { player: 'ana', day: 12, ms: s === a ? 48200 : 48201 })));
        const got = await a.code.players!(a.db, 12);
        ensure(got === 1, `The same result arrived at two servers at once, and day 12 now has ${show(got)} players.`);
        const first = [48200, 48201].find((ms) => JSON.stringify(store.history[0]?.row ?? null).includes(String(ms)));
        ensure(first === undefined || holds(store.everything(), first), 'Both servers found nothing stored yet, so both wrote, and the second replaced the first.');
      },
    },
  ],
};
