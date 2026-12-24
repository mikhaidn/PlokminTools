import { describe, expect, it } from 'vitest';
import { failure } from './kit.ts';
import { Store, type Db } from './store.ts';
import { Process, World } from './world.ts';

function setUp(seed = 1) {
  const world = new World(seed);
  const store = new Store(world);
  const server = (name: string) => {
    const proc = new Process(world, name);
    return { proc, db: store.as(proc) };
  };
  return { world, store, server };
}
const add = (db: Db, n: number) =>
  db.tx(async (t) => {
    const row = (await t.lock('n', 'a')) as { v: number };
    await t.put('n', 'a', { v: row.v + n });
  });

describe('store', () => {
  it('reads, writes, lists and removes rows, and hands out copies', async () => {
    const { world, store, server } = setUp();
    const { db } = server('a');
    await world.play(
      (async () => {
        const row = { v: 1 };
        await db.put('n', 'b', row);
        row.v = 9;
        await db.add('n', 'a', { v: 2 });
        expect(await db.list('n')).toEqual([['a', { v: 2 }], ['b', { v: 1 }]]);
        ((await db.get('n', 'a')) as { v: number }).v = 9;
        await db.del('n', 'b');
        expect(await db.get('n', 'b')).toBeUndefined();
      })(),
    );
    expect(store.all('n')).toEqual([['a', { v: 2 }]]);
  });

  it('refuses to add a key that is taken', async () => {
    const { world, server } = setUp();
    const { db } = server('a');
    const err = await world.play(db.add('n', 'a', {}).then(() => failure(() => db.add('n', 'a', {}))));
    expect(err).toMatchObject({ code: 'taken' });
  });

  it('a transaction happens completely or not at all', async () => {
    const { world, store, server } = setUp();
    const { db } = server('a');
    const err = await world.play(
      failure(() =>
        db.tx(async (t) => {
          await t.put('n', 'a', { v: 1 });
          expect(await t.get('n', 'a')).toEqual({ v: 1 });
          expect(await db.get('n', 'a')).toBeUndefined();
          throw new Error('stop');
        }),
      ),
    );
    expect(err).toMatchObject({ message: 'stop' });
    expect(store.everything()).toEqual([]);
    expect(store.open.size).toBe(0);
  });

  it('a lock makes others wait, so no update gets lost', async () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { world, store, server } = setUp(seed);
      store.set('n', 'a', { v: 0 });
      await world.play(Promise.all([1, 2, 3, 4].map((n) => add(server(`s${n}`).db, n))));
      expect(store.peek('n', 'a')).toEqual({ v: 10 });
    }
  });

  it('adding a key somebody else is adding waits to see how that ends', async () => {
    const { world, store, server } = setUp();
    const [a, b] = [server('a'), server('b')];
    const first = a.db.tx(async (t) => {
      await t.add('n', 'x', { by: 'a' });
      await a.proc.env().sleep(100);
    });
    const second = a.proc
      .env()
      .sleep(30)
      .then(() => failure(() => b.db.add('n', 'x', { by: 'b' })));
    const [, err] = await world.play(Promise.all([first, second]));
    expect(err).toMatchObject({ code: 'taken' });
    expect(world.time).toBeGreaterThanOrEqual(100);
    expect(store.peek('n', 'x')).toEqual({ by: 'a' });
  });

  it('a row that is not there cannot be locked', async () => {
    const { world, server } = setUp();
    const { db } = server('a');
    const other = server('b');
    await world.play(
      db.tx(async (t) => {
        expect(await t.lock('n', 'x')).toBeUndefined();
        await other.db.add('n', 'x', { by: 'b' });
        expect(await t.get('n', 'x')).toEqual({ by: 'b' });
      }),
    );
  });

  it('ends one of two transactions that wait for each other', async () => {
    const { world, store, server } = setUp();
    for (const k of ['a', 'b']) store.set('n', k, { v: 0 });
    const both = ([x, y]: [string, string], who: string) => {
      const { db, proc } = server(who);
      return failure(() =>
        db.tx(async (t) => {
          await t.lock('n', x);
          await proc.env().sleep(50);
          await t.lock('n', y);
        }),
      );
    };
    const errs = await world.play(Promise.all([both(['a', 'b'], 'ana'), both(['b', 'a'], 'bo')]));
    expect(errs.filter(Boolean)).toHaveLength(1);
    expect(errs.find(Boolean)).toMatchObject({ code: 'deadlock' });
    expect([store.deadlocks, store.open.size]).toEqual([1, 0]);
  });

  it('rolls back what a dying process had open, and lets the others go on', async () => {
    const { world, store, server } = setUp();
    store.set('n', 'a', { v: 1 });
    const { proc, db } = server('dying');
    void db.tx(async (t) => {
      await t.put('n', 'a', { v: 99 });
      await proc.env().sleep(1000);
    });
    world.after(50, () => proc.die());
    const next = proc.env().sleep(20).then(() => add(server('next').db, 1));
    await world.play(next);
    expect(store.peek('n', 'a')).toEqual({ v: 2 });
  });

  it('says so when a call comes after its transaction, which usually means a missing await', async () => {
    const { world, server } = setUp();
    const { db } = server('a');
    let late: Promise<unknown> | undefined;
    await world.play(
      db.tx(async (t) => {
        late = failure(async () => {
          await t.get('n', 'a');
          await t.get('n', 'b');
          await t.put('n', 'a', {});
          await t.put('n', 'b', {});
        });
      }),
    );
    expect(await world.play(late!)).toMatchObject({ code: 'finished', message: expect.stringContaining('await') });
  });
});
