/** Level 4: things die. */
import { ensure, failure, made, tells, type Make, type Scene, type Suite } from '../sandbox/kit.ts';
import { Store, type Db, type TxRows } from '../sandbox/store.ts';
import { Process, show } from '../sandbox/world.ts';

// ---------- Build: a queue that forgives ----------

interface Lease {
  key: string;
  payload: unknown;
  token: number;
}
const newQueue = ({ start }: Scene) => made(start().code.createJobQueue!(), 'createJobQueue', ['add', 'lease', 'ack', 'aside']);

export const jobqueue: Suite = {
  needs: ['createJobQueue'],
  checks: [
    {
      name: 'In and out',
      run(scene) {
        const q = newQueue(scene);
        ensure(q.lease(100) === undefined, 'An empty queue should have nothing to lease.');
        ensure(q.add('a', { n: 1 }) === true, 'add returned something else than true for a new key.');
        const job: Lease = q.lease(100);
        ensure(job?.key === 'a' && show(job.payload) === '{ n: 1 }', `Job a went in with { n: 1 }, and lease gave ${show(job)}.`);
        ensure(q.ack('a', job.token) === true, 'ack with the right token should return true.');
        ensure(q.lease(100) === undefined, 'Job a is done, and lease handed it out again.');
      },
    },
    {
      name: 'The same key twice is one job, even when it’s done',
      run(scene) {
        const q = newQueue(scene);
        q.add('a', 1);
        ensure(q.add('a', 2) === false, 'Job a was still waiting, and adding it again returned something else than false.');
        const job: Lease = q.lease(100);
        ensure(job.payload === 1, `The second add changed the payload to ${show(job.payload)}.`);
        ensure(q.lease(100) === undefined, 'Job a went in twice, and came out twice.');
        q.ack('a', job.token);
        ensure(q.add('a', 3) === false && q.lease(100) === undefined, 'Job a was done, and adding it again started it again.');
      },
    },
    {
      name: 'A lease that runs out goes to someone else',
      async run(scene) {
        const q = newQueue(scene);
        q.add('a', 1);
        const first: Lease = q.lease(100);
        await scene.env.sleep(90);
        ensure(q.lease(100) === undefined, 'Job a is leased for 100 ms, and after 90 it was handed out again.');
        await scene.env.sleep(20);
        const second: Lease = q.lease(100);
        ensure(second?.key === 'a', 'The lease ran out after 100 ms, and job a wasn’t handed out again.');
        ensure(second.token > first.token, `The first lease had token ${show(first.token)}, and the second ${show(second.token)}. It should go up.`);
      },
    },
    {
      name: 'Only the one who holds it can finish it',
      async run(scene) {
        const q = newQueue(scene);
        q.add('a', 1);
        const first: Lease = q.lease(100);
        await scene.env.sleep(110);
        ensure(q.ack('a', first.token) === false, 'The lease had run out, and ack still said true.');
        const second: Lease = q.lease(100);
        ensure(q.ack('a', first.token) === false, 'The first worker finished a job that now belongs to the second.');
        ensure(q.ack('a', second.token) === true, 'The second worker holds the job, and its ack was refused.');
        ensure(q.ack('nobody', 1) === false, 'ack for a key that doesn’t exist should be false.');
        q.add('b', 1);
        ensure([undefined, 0, 1].every((t) => q.ack('b', t) === false), 'Nobody holds job b yet, and an ack for it was accepted.');
      },
    },
    {
      name: 'After five leases without an ack, it’s set aside',
      async run(scene) {
        const q = newQueue(scene);
        q.add('poison', 1);
        q.add('fine', 2);
        let times = 0;
        for (let i = 0; i < 40; i++) {
          const job: Lease | undefined = q.lease(10);
          if (job?.key === 'fine') q.ack('fine', job.token);
          if (job?.key === 'poison') times++;
          await scene.env.sleep(20);
        }
        ensure(times === 5, `poison never gets finished, and it was handed out ${times} times. After five it should be set aside.`);
        ensure(show(q.aside()) === "['poison']", `poison was leased five times and never finished, and aside() gives ${show(q.aside())}. Wanted ['poison'].`);
        const r = newQueue(scene);
        r.add('slow', 1);
        for (let i = 0; i < 4; i++) {
          ensure(r.lease(10), `slow was set aside after ${i} leases. It gets five.`);
          await scene.env.sleep(20);
        }
        const fifth: Lease = r.lease(10);
        ensure(fifth && r.ack('slow', fifth.token) === true && r.aside().length === 0, 'slow was finished on its fifth lease, so it shouldn’t be aside.');
      },
    },
    {
      name: 'Twenty workers, 200 jobs, and some workers die',
      tries: 25,
      async run(scene) {
        const { env, world } = scene;
        const q = newQueue(scene);
        for (let i = 1; i <= 200; i++) q.add(`job-${i}`, i);
        const finished = new Map<string, number>();
        await Promise.all(
          Array.from({ length: 20 }, async () => {
            for (let idle = 0; idle < 30; ) {
              const job: Lease | undefined = q.lease(50);
              if (!job) {
                idle++;
                await env.sleep(10);
                continue;
              }
              idle = 0;
              const luck = env.random();
              await env.sleep(luck < 0.05 ? 80 : world.latency()); // now and then one is too slow
              if (luck > 0.95) continue; // and now and then one dies
              if (q.ack(job.key, job.token)) finished.set(job.key, (finished.get(job.key) ?? 0) + 1);
            }
          }),
        );
        const again = [...finished].find(([, n]) => n > 1);
        ensure(!again, `${again?.[0]} was finished ${again?.[1]} times.`);
        const all = finished.size + q.aside().length;
        ensure(all === 200, `200 jobs went in. ${finished.size} were finished and ${q.aside().length} set aside, so ${200 - all} got lost.`);
      },
    },
  ],
};

// ---------- Break: pull the plug ----------

interface Row {
  id: string;
  amount: number;
}
type Import = (db: Db, rows: Row[]) => Promise<void>;
const addUp = async (t: TxRows, amount: number) => {
  const total = (await t.lock('totals', 'all')) as { amount: number } | undefined;
  await t.put('totals', 'all', { amount: (total?.amount ?? 0) + amount });
};
const plug =
  (work: Import): Make =>
  () =>
    work;

/** What the player's test gets as `lab`: databases, and processes that die on cue. */
function lab({ world }: Scene) {
  let runs = 0;
  return {
    db: () => {
      const store = new Store(world);
      const db = store.as(new Process(world, 'test'));
      return Object.assign(db, { store });
    },
    run: async (db: Db & { store: Store }, work: (db: Db) => Promise<unknown>, dieAfter = Infinity): Promise<'finished' | 'died'> => {
      const proc = new Process(world, `run ${++runs}`);
      proc.dieAfter = dieAfter;
      return new Promise((resolve, reject) => {
        proc.onDeath.push(() => resolve('died'));
        if (dieAfter <= 0) return proc.die();
        work(db.store.as(proc)).then(() => resolve('finished'), reject);
      });
    },
  };
}

export const importer: Suite = {
  needs: ['test'],
  checks: tells(
    plug(async (db, rows) => {
      for (const row of rows) {
        await db.tx(async (t) => {
          if (await t.get('rows', row.id)) return;
          await t.add('rows', row.id, { amount: row.amount });
          await addUp(t, row.amount);
        });
      }
    }),
    [
      // Adds up in memory, and writes the total at the end.
      plug(async (db, rows) => {
        let sum = 0;
        for (const row of rows) {
          if (await db.get('rows', row.id)) continue;
          await db.put('rows', row.id, { amount: row.amount });
          sum += row.amount;
        }
        await db.tx((t) => addUp(t, sum));
      }),
      // The row first, then the total.
      plug(async (db, rows) => {
        for (const row of rows) {
          if (await db.get('rows', row.id)) continue;
          await db.put('rows', row.id, { amount: row.amount });
          await db.tx((t) => addUp(t, row.amount));
        }
      }),
      // The total first, then the row.
      plug(async (db, rows) => {
        for (const row of rows) {
          if (await db.get('rows', row.id)) continue;
          await db.tx((t) => addUp(t, row.amount));
          await db.put('rows', row.id, { amount: row.amount });
        }
      }),
      // Remembers how far it got, a moment too early.
      plug(async (db, rows) => {
        const from = ((await db.get('progress', 'import')) as { next: number } | undefined)?.next ?? 0;
        for (let i = from; i < rows.length; i++) {
          await db.put('progress', 'import', { next: i + 1 });
          await db.tx(async (t) => {
            await t.put('rows', rows[i]!.id, { amount: rows[i]!.amount });
            await addUp(t, rows[i]!.amount);
          });
        }
      }),
      // Repairs itself after a crash, unless it crashes again while repairing.
      plug(async (db, rows) => {
        if (await db.get('flags', 'dirty')) {
          await db.del('flags', 'dirty');
          const sum = (await db.list('rows')).reduce((a, [, r]) => a + (r.amount as number), 0);
          await db.put('totals', 'all', { amount: sum });
        }
        await db.put('flags', 'dirty', {});
        for (const row of rows) {
          if (await db.get('rows', row.id)) continue;
          await db.put('rows', row.id, { amount: row.amount });
          await db.tx((t) => addUp(t, row.amount));
        }
        await db.del('flags', 'dirty');
      }),
    ],
    lab,
  ),
};

// ---------- Trace: the report that went back in time ----------

/** Workers that build reports. A build takes a while, and sometimes the machine freezes in it. */
function office({ start, store, world }: Scene, jobs: string[]) {
  for (const id of jobs) store.set('jobs', id, { state: 'waiting' });
  let builds = 0;
  return {
    /** One round of `work` on a machine of its own. */
    work(me: string, takes: number, dies = false) {
      const { proc, code, db } = start(me);
      const build = async (job: { id?: string }) => {
        const nr = ++builds;
        world.note(me, `starts building ${job.id ?? 'a report'}${takes > 1000 ? ', and freezes' : ''}`);
        await new Promise<void>((r) => void world.after(takes, r));
        if (dies) {
          proc.die();
          return new Promise<never>(() => {});
        }
        if (takes > 1000) world.note(me, 'wakes up');
        return `version ${nr}`;
      };
      const work = Promise.resolve(code.work!(db, build, me) as Promise<unknown>);
      // A process that died never answers, and one that was too late may throw.
      return Promise.race([work.catch(() => 'threw'), new Promise((r) => proc.onDeath.push(() => r('died')))]);
    },
    check() {
      for (const id of jobs) {
        const written = store.history.filter((h) => h.key === `reports/${id}`);
        ensure(written.length > 0, `Nobody wrote the ${id} report.`);
        ensure(written.length === 1, `The ${id} report was written ${written.length} times: ${written.map((w) => `${show(w.row?.text)} by ${show(w.row?.by)}`).join(', then ')}.`);
        ensure(store.peek('jobs', id)?.state === 'done', `The ${id} report is written, and its job says ${show(store.peek('jobs', id)?.state)}.`);
      }
      ensure(store.open.size === 0, 'A transaction was left open.');
    },
  };
}

export const frozen: Suite = {
  needs: ['work'],
  checks: [
    {
      name: 'One worker, one report',
      async run(scene) {
        const o = office(scene, ['may']);
        const did = await o.work('Ana', 100);
        ensure(did === true, `work built a report, and returned ${show(did)}. Wanted true.`);
        o.check();
        const more = await o.work('Ana', 100);
        ensure(more === false, `There was nothing left to do, and work returned ${show(more)}. Wanted false.`);
      },
    },
    {
      name: 'When a worker dies, another one takes over',
      async run(scene) {
        const o = office(scene, ['may']);
        await o.work('Ana', 100, true);
        await scene.env.sleep(1500);
        await o.work('Bo', 100);
        o.check();
      },
    },
    {
      name: 'A worker that froze leaves its replacement’s report alone',
      tries: 40,
      async run(scene) {
        const o = office(scene, ['may']);
        const slow = o.work('Ana', 5000);
        await scene.env.sleep(1500);
        await o.work('Bo', 100);
        await slow;
        o.check();
      },
    },
    {
      name: 'It wakes up while the replacement is still building',
      tries: 40,
      async run(scene) {
        const o = office(scene, ['may']);
        const slow = o.work('Ana', 1800);
        await scene.env.sleep(1500);
        await Promise.all([o.work('Bo', 900), slow]);
        o.check();
      },
    },
    {
      name: 'It wakes up just as someone takes over',
      tries: 200,
      async run(scene) {
        const { env } = scene;
        const o = office(scene, ['may']);
        const slow = o.work('Ana', 960 + Math.floor(env.random() * 50));
        await env.sleep(990);
        for (let i = 0; i < 8 && (await o.work('Bo', 1)) !== true; i++) await env.sleep(3);
        await slow;
        await scene.world.idle(5000);
        o.check();
      },
    },
    {
      name: 'The replacement has the same name',
      tries: 40,
      async run(scene) {
        const o = office(scene, ['may']);
        const slow = o.work('Ana', 5000);
        await scene.env.sleep(1500);
        scene.world.note('checker', 'Ana’s machine was replaced by a new one, also called Ana');
        await o.work('Ana', 100);
        await slow;
        o.check();
      },
    },
    {
      name: 'Four workers, six reports, and a lot of freezing',
      tries: 80,
      async run(scene) {
        const { env } = scene;
        const o = office(scene, ['jan', 'feb', 'mar', 'apr', 'may', 'jun']);
        const stragglers: Promise<unknown>[] = [];
        await Promise.all(
          ['Ana', 'Bo', 'Cy', 'Di'].map(async (me) => {
            for (let quiet = 0; quiet < 6; ) {
              const freezes = env.random() < 0.3;
              const round = o.work(me, freezes ? 1100 + Math.floor(env.random() * 4000) : 50 + Math.floor(env.random() * 700));
              if (freezes) stragglers.push(round);
              const did = freezes ? await env.sleep(1200).then(() => true) : await round;
              quiet = did === false ? quiet + 1 : 0;
              await env.sleep(300);
            }
          }),
        );
        await Promise.all(stragglers);
        o.check();
      },
    },
  ],
};

// ---------- Model: close the account ----------

type Place = 'billing' | 'access' | 'data';

/** Three services, and a server that can be killed and booted again. */
function company({ start, world }: Scene, down: (place: Place, account: string) => boolean = () => false) {
  const did: { place: Place; account: string }[] = [];
  const boot = (dieAfter = Infinity) => {
    const { proc, code, db } = start('server');
    proc.dieAfter = dieAfter;
    const service = (place: Place, verb: string) => ({
      [verb]: (account: string) =>
        proc.call<void>(
          `${place}.${verb} ${account}`,
          (done, fail) => {
            if (down(place, account)) return fail(Object.assign(new Error(`${place} is unavailable`), { code: 'unavailable' }));
            did.push({ place, account });
            done();
          },
          10 * world.latency(),
        ),
    });
    const services = { billing: service('billing', 'cancel'), access: service('access', 'revoke'), data: service('data', 'erase') };
    const died = new Promise<'died'>((r) => proc.onDeath.push(() => r('died')));
    if (dieAfter <= 0) proc.die();
    /** Runs one of the player's functions until it's done or the server dies. */
    const go = (work: () => unknown) => Promise.race([died, proc.alive ? Promise.resolve(work()).then(() => 'done' as const) : died]);
    return {
      proc,
      resume: () => go(() => code.resume!(db, services)),
      close: (account: string) => go(() => code.close!(db, services, account)),
    };
  };
  const state = (account: string) => {
    const mine = did.filter((d) => d.account === account).map((d) => d.place);
    const missing = (['billing', 'access', 'data'] as const).filter((p) => !mine.includes(p));
    const erased = mine.indexOf('data');
    ensure(erased < 0 || (mine.slice(0, erased).includes('billing') && mine.slice(0, erased).includes('access')), `${account}’s data was erased before ${mine.slice(0, erased).includes('billing') ? 'access was revoked' : 'billing was cancelled'}. That can’t be undone, so it comes last.`);
    return { missing, none: missing.length === 3, all: missing.length === 0 };
  };
  return { boot, state };
}

export const closing: Suite = {
  needs: ['close', 'resume'],
  checks: [
    {
      name: 'Closes the account in all three places, data last',
      async run(scene) {
        const { boot, state } = company(scene);
        const s = boot();
        await s.resume();
        await s.close('ana');
        await s.resume();
        await s.close('ana');
        await s.resume();
        const { missing } = state('ana');
        ensure(!missing.length, `ana asked to be closed, and nothing happened in ${missing.join(' and ')}.`);
        ensure(state('bo').none, 'bo never asked to be closed.');
      },
    },
    {
      name: 'A service is down for a while',
      async run(scene) {
        let out = true;
        const { boot, state } = company(scene, (place) => out && place === 'access');
        const s = boot();
        const err = await failure(() => s.close('ana'));
        ensure(!err, 'One service was down, and close threw. It should make sure the account gets closed later, and say yes.');
        for (let i = 0; i < 3; i++) await s.resume();
        out = false;
        scene.world.note('access', 'is back');
        await s.resume();
        const { missing } = state('ana');
        ensure(!missing.length, `Access was down and came back. Then resume ran, and nothing happened in ${missing.join(' and ')}.`);
      },
    },
    {
      name: 'One stuck account doesn’t hold up the others',
      async run(scene) {
        const { boot, state } = company(scene, (place, account) => place === 'billing' && account === 'ana');
        const s = boot();
        await failure(() => s.close('ana'));
        await failure(() => s.close('bo'));
        await failure(() => boot(5).close('cy'));
        await failure(() => boot().resume());
        for (const who of ['bo', 'cy']) ensure(state(who).all || (who === 'cy' && state(who).none), `Billing never works for ana. ${who} was left half done because of that: nothing happened in ${state(who).missing.join(' and ')}.`);
      },
    },
    {
      name: 'Pull the plug at every single moment',
      tries: 40,
      async run(scene) {
        const { boot, state } = company(scene);
        const said = await boot(scene.n - 1).close('ana');
        const s = boot();
        await s.resume();
        const { missing, none } = state('ana');
        if (said === 'done') ensure(!missing.length, `close said yes, then the server died. After the restart, nothing had happened in ${missing.join(' and ')}.`);
        else ensure(none || !missing.length, `The server died during close. After the restart the account was half closed: nothing happened in ${missing.join(' and ')}.`);
      },
    },
    {
      name: 'Pull it again during the restart',
      tries: 150,
      async run(scene) {
        const { env } = scene;
        const { boot, state } = company(scene);
        const said = await boot(Math.floor(env.random() * 8)).close('ana');
        for (let i = 0; i < 3; i++) await boot(Math.floor(env.random() * 7)).resume();
        await boot().resume();
        const { missing, none } = state('ana');
        ensure(!missing.length || (none && said === 'died'), `The server died again and again. In the end, nothing had happened in ${missing.join(' and ')}${said === 'done' ? ', although close had said yes' : ''}.`);
      },
    },
  ],
};
