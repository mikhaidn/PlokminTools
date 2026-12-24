/** Level 2: things overlap. */
import { ensure, failure, made, tells, type Make, type Scene, type Suite } from '../sandbox/kit.ts';
import { show } from '../sandbox/world.ts';

/** A promise that opens when you say so. */
function gate(): { opened: Promise<void>; open: () => void } {
  let open = () => {};
  const opened = new Promise<void>((r) => (open = r));
  return { opened, open };
}

// ---------- Build: worker pool ----------

/** A pool with jobs that keep count of themselves. */
function poolScene({ start, env, world }: Scene, size: { workers: number; room: number }) {
  const pool = made(start().code.createPool!(size), 'createPool', ['submit', 'close']);
  const tally = { started: new Map<number, number>(), ended: 0, done: new Set<number>(), running: 0, peak: 0 };
  const job = (id: number, ms: number | Promise<void>, fail = false) => async () => {
    tally.started.set(id, (tally.started.get(id) ?? 0) + 1);
    tally.peak = Math.max(tally.peak, ++tally.running);
    world.note(`job ${id}`, 'starts');
    await (typeof ms === 'number' ? env.sleep(ms) : ms);
    tally.running--;
    tally.ended++;
    tally.done.add(id);
    world.note(`job ${id}`, fail ? 'fails' : 'is done');
    if (fail) throw new Error(`job ${id} failed`);
  };
  return { pool, tally, job };
}

export const pool: Suite = {
  needs: ['createPool'],
  checks: [
    {
      name: 'One worker runs one job',
      async run(scene) {
        const { pool, tally, job } = poolScene(scene, { workers: 1, room: 1 });
        await pool.submit(job(1, 10));
        await scene.env.sleep(50);
        ensure(tally.ended === 1, tally.started.size ? 'The job started, and 50 ms later it still wasn’t done.' : 'The job was accepted, and it never started.');
      },
    },
    {
      name: 'Four workers run 100 jobs, each exactly once',
      tries: 15,
      async run(scene) {
        const { pool, tally, job } = poolScene(scene, { workers: 4, room: 8 });
        for (let i = 1; i <= 100; i++) await pool.submit(job(i, scene.world.latency()));
        await scene.world.idle();
        const runs = Array.from({ length: 100 }, (_, i) => tally.started.get(i + 1) ?? 0);
        const off = runs.findIndex((r) => r !== 1);
        ensure(off < 0, `Job ${off + 1} ran ${runs[off]} times.`);
      },
    },
    {
      name: 'Four at a time, never five',
      tries: 15,
      async run(scene) {
        const { pool, tally, job } = poolScene(scene, { workers: 4, room: 20 });
        const began = scene.env.now();
        for (let i = 1; i <= 16; i++) await pool.submit(job(i, 100));
        await scene.world.idle();
        ensure(tally.peak <= 4, `${tally.peak} jobs ran at the same time. The limit is 4.`);
        ensure(tally.peak === 4, `Only ${tally.peak} ran at the same time, so some workers had nothing to do while jobs were waiting.`);
        ensure(tally.ended === 16, `${tally.ended} of 16 jobs finished.`);
        const took = scene.env.now() - began;
        ensure(took <= 460, `Sixteen jobs of 100 ms took ${took} ms with four workers. Around 400 is possible.`);
      },
    },
    {
      name: 'When it’s full, submit waits for room',
      async run(scene) {
        const { pool, tally, job } = poolScene(scene, { workers: 2, room: 3 });
        const { opened, open } = gate();
        let accepted = 0 as number;
        for (let i = 1; i <= 7; i++) {
          void Promise.resolve(pool.submit(job(i, opened))).then(() => {
            accepted++;
            scene.world.note('pool', `accepts job ${i}`);
          });
        }
        await scene.env.sleep(50);
        ensure(tally.running === 2, `7 jobs are there for 2 workers, and ${tally.running} are running.`);
        ensure(accepted === 5, `2 are running and 3 more fit, so 5 of the 7 jobs should be accepted by now. It was ${accepted}.`);
        scene.world.note('checker', 'lets the jobs finish');
        open();
        await scene.world.idle();
        const inside = Number(accepted);
        ensure(inside === 7 && tally.ended === 7, `Once there was room, all 7 should get in and run. ${inside} got in and ${tally.ended} ran.`);
      },
    },
    {
      name: 'A job that fails doesn’t take its worker along',
      async run(scene) {
        const { pool, tally, job } = poolScene(scene, { workers: 2, room: 10 });
        for (let i = 1; i <= 8; i++) await pool.submit(job(i, 10, i <= 4));
        await scene.world.idle();
        const later = [5, 6, 7, 8].filter((id) => tally.done.has(id)).length;
        ensure(later === 4, `Of eight jobs the first four fail. Of the four after them, ${later} ran.`);
      },
    },
    {
      name: 'close() finishes what was accepted, then takes no more',
      async run(scene) {
        const { pool, tally, job } = poolScene(scene, { workers: 2, room: 10 });
        for (let i = 1; i <= 6; i++) await pool.submit(job(i, 20));
        scene.world.note('checker', 'calls close()');
        const closing = Promise.resolve(pool.close());
        ensure(await failure(() => pool.submit(job(7, 20))), 'A job was submitted after close() was called, and submit didn’t reject.');
        await closing;
        scene.world.note('pool', 'close() is done');
        ensure(tally.ended === 6, `close() was done when only ${tally.ended} of the 6 accepted jobs were.`);
        const { pool: idle } = poolScene(scene, { workers: 2, room: 2 });
        const began = scene.env.now();
        await idle.close();
        ensure(scene.env.now() - began < 1000, 'Closing a pool with nothing to do should be quick.');
      },
    },
    {
      name: 'close() while others are still submitting',
      tries: 150,
      async run(scene) {
        const { env, world } = scene;
        const { pool, tally, job } = poolScene(scene, { workers: 2, room: 2 });
        let accepted = 0;
        let waiting = 0;
        world.explain.push(() => (waiting ? `${waiting} calls to submit never got an answer.` : 'close() never finished.'));
        const senders = Array.from({ length: 6 }, async (_, s) => {
          for (let i = 1; i <= 4; i++) {
            const id = s * 4 + i;
            waiting++;
            const no = await failure(() => pool.submit(job(id, world.latency())));
            waiting--;
            if (!no) accepted++;
            world.note('pool', no ? `turns job ${id} away` : `accepts job ${id}`);
            await env.sleep(world.latency());
          }
        });
        await env.sleep(Math.floor(env.random() * 60));
        world.note('checker', 'calls close()');
        await pool.close();
        world.note('pool', 'close() is done');
        const ended = tally.ended;
        ensure(tally.running === 0, `close() was done while ${tally.running} jobs were still running.`);
        await Promise.all(senders);
        await world.idle();
        ensure(tally.ended === ended, `${tally.ended - ended} jobs ran after close() was done.`);
        ensure(accepted === tally.ended, `submit accepted ${accepted} jobs, and ${tally.ended} ran.`);
      },
    },
  ],
};

// ---------- Break: load it once ----------

type Loader = (load: (key: string) => Promise<unknown>) => (key: string) => Promise<unknown>;
const loaderOf =
  (fn: Loader): Make =>
  () =>
    fn;

export const loader: Suite = {
  needs: ['test'],
  checks: tells(
    loaderOf((load) => {
      const known = new Map<string, Promise<unknown>>();
      return (key) => {
        const have = known.get(key);
        if (have) return have;
        const coming = Promise.resolve().then(() => load(key));
        known.set(key, coming);
        coming.catch(() => known.delete(key));
        return coming;
      };
    }),
    [
      loaderOf((load) => {
        const known = new Map<string, unknown>();
        return async (key) => {
          if (!known.has(key)) known.set(key, await load(key));
          return known.get(key);
        };
      }),
      loaderOf((load) => {
        const busy = new Map<string, Promise<unknown>>();
        return (key) => {
          const have = busy.get(key);
          if (have) return have;
          const coming = Promise.resolve()
            .then(() => load(key))
            .finally(() => busy.delete(key));
          busy.set(key, coming);
          return coming;
        };
      }),
      loaderOf((load) => {
        const known = new Map<string, Promise<unknown>>();
        return (key) => {
          if (!known.has(key)) known.set(key, Promise.resolve().then(() => load(key)));
          return known.get(key)!;
        };
      }),
      loaderOf((load) => {
        const known = new Map<string, Promise<unknown>>();
        let last: Promise<unknown> = Promise.resolve();
        return (key) => {
          const have = known.get(key);
          if (have) return have;
          const coming = last.catch(() => {}).then(() => load(key));
          last = coming;
          known.set(key, coming);
          coming.catch(() => known.delete(key));
          return coming;
        };
      }),
      loaderOf((load) => {
        const known = new Map<string, unknown>();
        const waiting = new Map<string, ((v: unknown) => void)[]>();
        return async (key) => {
          if (known.has(key)) return known.get(key);
          const line = waiting.get(key);
          if (line) return new Promise((r) => line.push(r));
          waiting.set(key, []);
          try {
            const value = await load(key);
            known.set(key, value);
            for (const tell of waiting.get(key)!) tell(value);
            return value;
          } finally {
            waiting.delete(key);
          }
        };
      }),
    ],
  ),
};

// ---------- Trace: three tickets for two seats ----------

/** Buyers who each land on a different server, and a card machine that takes two seconds. */
function boxOffice({ start, store, world }: Scene, seats: number, declined: string[] = []) {
  store.set('shows', 'friday', { left: seats });
  const charged: string[] = [];
  const buy = async (user: string) => {
    const { code, db, proc } = start(user);
    const pay = () =>
      proc.call<void>(
        'pay',
        (done, fail) => {
          if (declined.includes(user)) return fail(new Error('card declined'));
          charged.push(user);
          done();
        },
        2000 + world.latency(),
      );
    return (await code.buy!(db, pay, user)) as unknown;
  };
  return { buy, charged, left: () => store.peek('shows', 'friday')?.left as unknown };
}

const buyers = ['Ana', 'Bo', 'Cy', 'Di', 'Ed'];

export const tickets: Suite = {
  needs: ['buy'],
  checks: [
    {
      name: 'One buyer gets one seat',
      async run(scene) {
        const { buy, charged, left } = boxOffice(scene, 2);
        const said = await buy('Ana');
        ensure(said === 'sold', `Ana bought a seat, and buy returned ${show(said)}. Wanted 'sold'.`);
        ensure(charged.length === 1 && left() === 1, `Afterwards ${show(left())} seats were left of 2, and ${charged.length} cards were charged.`);
      },
    },
    {
      name: 'Two seats, five buyers, all at once',
      tries: 120,
      async run(scene) {
        const { buy, charged, left } = boxOffice(scene, 2);
        const said = await Promise.all(buyers.map(buy));
        const sold = buyers.filter((_, i) => said[i] === 'sold');
        ensure(sold.length <= 2, `Two seats, and ${sold.join(', ')} all heard 'sold'.`);
        ensure(sold.length === 2, `Two seats were free, and only ${sold.length} of five buyers got one.`);
        const robbed = charged.filter((u) => !sold.includes(u));
        ensure(!robbed.length, `${robbed.join(' and ')} paid and still didn’t get a seat.`);
        ensure(left() === 0, `Both seats are sold, and the database says ${show(left())} are left.`);
      },
    },
    {
      name: 'A declined card gives the seat back',
      tries: 40,
      async run(scene) {
        const { buy, left } = boxOffice(scene, 1, ['Ana']);
        const err = await failure(() => buy('Ana'));
        ensure(err instanceof Error && err.message === 'card declined', 'Ana’s card was declined. buy should pass that error on.');
        ensure(left() === 1, `Ana’s card was declined, and now ${show(left())} seats are left. Hers should be free again.`);
        const said = await buy('Bo');
        ensure(said === 'sold', `Ana’s card was declined, so Bo should get the seat. He heard ${show(said)}.`);
      },
    },
    {
      name: 'Nobody waits for someone else’s payment',
      tries: 20,
      async run(scene) {
        const { buy } = boxOffice(scene, 5);
        await Promise.all(buyers.map(buy));
        const took = scene.env.now();
        ensure(took < 3500, `A payment takes 2 seconds. Five buyers at once took ${(took / 1000).toFixed(1)} seconds, so they queued behind each other.`);
      },
    },
  ],
};

// ---------- Model: money both ways ----------

function bank({ start, store, world }: Scene, balances: Record<string, number>) {
  for (const [who, balance] of Object.entries(balances)) store.set('accounts', who, { balance });
  const total = Object.values(balances).reduce((a, b) => a + b, 0);
  let servers = 0;
  return {
    transfer: async (id: string, from: string, to: string, amount: number) => {
      const { code, db } = start(`server ${++servers}`);
      return (await code.transfer!(db, id, from, to, amount)) as unknown;
    },
    of: (who: string) => store.peek('accounts', who)?.balance as number,
    audit() {
      const now = Object.keys(balances).map((who) => [who, store.peek('accounts', who)?.balance as number] as const);
      const sum = now.reduce((a, [, b]) => a + b, 0);
      ensure(sum === total, `There was ${total} in all accounts together, and now there’s ${show(sum)}.`);
      const red = now.find(([, b]) => b < 0);
      ensure(!red, `${red?.[0]} is at ${red?.[1]}.`);
      ensure(store.deadlocks === 0, 'Two transfers each held a row the other one needed, and the database had to end one of them.');
      ensure(store.open.size === 0, 'A transaction was left open.');
      world.note('checker', `total is still ${total}`);
    },
  };
}

export const transfer: Suite = {
  needs: ['transfer'],
  checks: [
    {
      name: 'Moves the money, or says there isn’t enough',
      async run(scene) {
        const { transfer, of, audit } = bank(scene, { ana: 100, bo: 20 });
        const yes = await transfer('t1', 'ana', 'bo', 30);
        ensure(yes === true && of('ana') === 70 && of('bo') === 50, `30 went from ana (100) to bo (20). It returned ${show(yes)}, and they have ${show(of('ana'))} and ${show(of('bo'))}.`);
        const no = await transfer('t2', 'bo', 'ana', 51);
        ensure(no === false && of('ana') === 70 && of('bo') === 50, `bo has 50 and sends 51. It returned ${show(no)}, and they have ${show(of('ana'))} and ${show(of('bo'))}.`);
        audit();
      },
    },
    {
      name: 'Paying yourself changes nothing',
      async run(scene) {
        const { transfer, of, audit } = bank(scene, { ana: 100 });
        await transfer('t1', 'ana', 'ana', 40);
        ensure(of('ana') === 100, `ana sent herself 40 and went from 100 to ${show(of('ana'))}.`);
        audit();
      },
    },
    {
      name: 'The same transfer twice moves the money once',
      tries: 60,
      async run(scene) {
        const { transfer, of, audit } = bank(scene, { ana: 100, bo: 0 });
        const said = await Promise.all([transfer('t1', 'ana', 'bo', 30), transfer('t1', 'ana', 'bo', 30)]);
        said.push(await transfer('t1', 'ana', 'bo', 30));
        ensure(of('bo') === 30, `Transfer t1 (30 to bo) arrived three times, and bo got ${show(of('bo'))}.`);
        ensure(said.every((s) => s === true), `Transfer t1 went through, and its three calls returned ${show(said)}. Wanted true each time.`);
        audit();
      },
    },
    {
      name: 'ana pays bo while bo pays ana',
      tries: 120,
      async run(scene) {
        const { transfer, of, audit } = bank(scene, { ana: 100, bo: 100 });
        await Promise.all([transfer('t1', 'ana', 'bo', 30), transfer('t2', 'bo', 'ana', 10)]);
        audit();
        ensure(of('ana') === 80 && of('bo') === 120, `ana should have 80 and bo 120. They have ${show(of('ana'))} and ${show(of('bo'))}.`);
      },
    },
    {
      name: 'Twenty random transfers at once',
      tries: 60,
      async run(scene) {
        const names = ['ana', 'bo', 'cy', 'di'];
        const { transfer, audit } = bank(scene, { ana: 50, bo: 50, cy: 50, di: 50 });
        const pick = () => names[Math.floor(scene.env.random() * names.length)]!;
        await Promise.all(Array.from({ length: 20 }, (_, i) => transfer(`t${i}`, pick(), pick(), 1 + Math.floor(scene.env.random() * 40))));
        audit();
      },
    },
  ],
};
