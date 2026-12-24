/** What the player reads: every challenge's story, rules, tools, starting code and hints. */
export type Skill = 'Build' | 'Break' | 'Trace' | 'Model';

export interface Challenge {
  /** Also the name of its checks (see checks/index.ts) and its address, e.g. #pool. */
  id: string;
  level: number;
  skill: Skill;
  title: string;
  /** Roughly how long it takes the first time. */
  minutes: number;
  story: string[];
  rules: string[];
  /** What the code can use, beyond plain JavaScript. */
  tools: [string, string][];
  start: string;
  hints: string[];
}

export interface Level {
  level: number;
  title: string;
  about: string;
}

export const skills: Record<Skill, string> = {
  Build: 'From a blank page to code that works',
  Break: 'Write the test that finds the bug',
  Trace: 'From the symptom to the cause',
  Model: 'Decide what must stay true',
};

export const levels: Level[] = [
  { level: 1, title: 'One thing at a time', about: 'Exact code and exact tests.' },
  { level: 2, title: 'Things overlap', about: 'Two requests at once. The checks try a hundred orders of events and show you the one that breaks.' },
  { level: 3, title: 'Things fail', about: 'Answers get lost, and callers try again.' },
  { level: 4, title: 'Things die', about: 'The process stops at the worst moment, and somebody has to clean up.' },
];

const CLOCK: [string, string][] = [
  ['sleep(ms)', 'waits. The clock is simulated, so an hour takes no time'],
  ['now()', 'milliseconds on that clock'],
];
const TEST: [string, string][] = [
  ['assert(ok, message)', 'throws an error unless ok is true'],
  ['same(a, b)', 'true if two lists or objects have the same contents'],
];
const ROWS: [string, string][] = [
  ['db.get(table, key)', 'the row, or undefined'],
  ['db.list(table)', 'all rows, as [key, row] pairs'],
  ['db.put(table, key, row)', 'writes a row, whether it’s there already or not'],
  ['db.add(table, key, row)', 'writes a new row. If the key is taken, it throws an error with code \'taken\''],
  ['db.del(table, key)', 'removes a row'],
];
const TX: [string, string][] = [
  ['db.tx(async (t) => { … })', 'a transaction. Everything in it happens or none of it does. Use t.get, t.put and so on inside'],
  ['t.lock(table, key)', 'like t.get, and until the transaction ends nobody else can lock or change that row. A row that isn’t there can’t be locked'],
];

export const challenges: Challenge[] = [
  // ---------- Level 1 ----------
  {
    id: 'queue',
    level: 1,
    skill: 'Build',
    title: 'A queue with a limit',
    minutes: 10,
    story: ['Write a queue that holds at most `room` items and hands them out in the order they came in.', 'It’s the smallest part of a worker pool, and it decides what happens when too much comes in.'],
    rules: ['`push(item)` returns true, or false when the queue is full', '`shift()` returns the oldest item, or undefined when it’s empty', '`size()` says how many are waiting', 'It stays quick with 100,000 items in it'],
    tools: [],
    start: `function createQueue(room) {

}
`,
    hints: ['Which line of yours has more to do when the queue is long?', '`array.shift()` moves every other item along by one. What if nothing had to move?', 'Remember where the front is, and move that number instead of the items.'],
  },
  {
    id: 'pages',
    level: 1,
    skill: 'Break',
    title: 'Page by page',
    minutes: 10,
    story: ['`paginate(items, size)` cuts a list into pages: `paginate([1, 2, 3, 4, 5], 2)` gives `[[1, 2], [3, 4], [5]]`. An empty list has no pages, so it gives `[]`. The list you pass in stays as it was.', 'Your test gets six versions of it, one at a time. One works. The other five are each wrong in their own way.'],
    rules: ['Throw an error when the `paginate` you’re given is wrong', 'Return normally when it’s right'],
    tools: TEST,
    start: `function test(paginate) {
  assert(paginate([1, 2], 1).length === 2, 'two pages of one');
}
`,
    hints: ['Which lengths are special here? Think of none, exactly one page, and one more than a page.', 'Compare the whole result, and not only how long it is.', 'One of them gives the right answer and still does harm. What did the list look like before, and after?'],
  },
  {
    id: 'streak',
    level: 1,
    skill: 'Trace',
    title: 'The streak that drops',
    minutes: 10,
    story: ['Players of a daily puzzle report that their streak falls to 0 on day 10. Up to day 9 it was fine.', 'Find out why before you change anything. What you `console.log` shows up under the checks.'],
    rules: ['`days` holds the days a player solved, in any order', 'The streak is how many days in a row end with `today`', 'The fix is one line'],
    tools: [['console.log(…)', 'prints under the checks']],
    start: `function streak(days, today) {
  const solved = [...new Set(days)].sort();
  let count = 0;
  let expected = today;
  for (let i = solved.length - 1; i >= 0; i--) {
    if (solved[i] > today) continue;
    if (solved[i] !== expected) break;
    count++;
    expected--;
  }
  return count;
}
`,
    hints: ['Print `solved` for days 1 to 10. Is that what you expected?', 'What does `sort()` compare when you don’t tell it how?', 'It compares them as text, and as text 10 comes before 2. Give it a function that compares numbers.'],
  },
  {
    id: 'results',
    level: 1,
    skill: 'Model',
    title: 'Once a day',
    minutes: 15,
    story: ['A puzzle game keeps one result per player per day. Phones lose signal and send the same result again, sometimes to another server at the same moment.', 'Servers don’t share memory. Only `db` is shared.'],
    rules: ['`submit` stores a result. The first one for a player and a day counts, and a repeat changes nothing', '`players` says how many players finished on that day', 'You choose the table and its key'],
    tools: ROWS,
    start: `// result: { player: 'ana', day: 12, ms: 48200 }
async function submit(db, result) {

}

async function players(db, day) {

}
`,
    hints: ['What makes two results the same one? Make that the key.', 'Between a `get` and a `put` there’s a gap, and two servers can both find nothing. Which call looks and writes in one step?', '`db.add` refuses a key that’s taken. Catch that error, and only that one: `err.code === \'taken\'`.'],
  },

  // ---------- Level 2 ----------
  {
    id: 'pool',
    level: 2,
    skill: 'Build',
    title: 'Worker pool',
    minutes: 40,
    story: ['Run many jobs, but only a few at a time. When too much comes in, make the sender wait.', 'A job is an async function without arguments.'],
    rules: [
      'At most `workers` jobs run at once, and at most `room` more are waiting',
      '`submit(job)` resolves when the pool has accepted the job. While the pool is full, it waits',
      'A job that throws doesn’t stop the others',
      '`close()` takes no new jobs, finishes the ones it accepted, and then resolves',
      'From then on `submit` rejects. Anyone still waiting for room gets in or gets a rejection, but never silence',
    ],
    tools: CLOCK,
    start: `function createPool({ workers, room }) {

}
`,
    hints: [
      'Three groups describe the pool at any moment: jobs that run, jobs that wait, and senders who are still being held back.',
      'When a job ends, who can move up in each group? And when a sender arrives?',
      'One small function can do all of it: while there’s a free worker and a waiting job, start it. While there’s room and a sender, let them in. Call it whenever anything changes.',
      'On `close()`, the senders who are still held back have to be told. It can wait on a promise of its own, which you resolve when the last job ends.',
    ],
  },
  {
    id: 'loader',
    level: 2,
    skill: 'Break',
    title: 'Load it once',
    minutes: 25,
    story: ['`createLoader(load)` returns `get(key)`. It calls `load(key)` and remembers the answer.', 'Your test gets six versions. One works, and five don’t.'],
    rules: [
      'Ask for one key many times at once, and `load` runs once. Everyone gets its answer',
      'Ask again later, and `load` doesn’t run again',
      'Different keys don’t wait for each other',
      'If `load` fails, everyone who was waiting hears about it, and the next call tries again',
      'Throw when the loader you’re given breaks one of these. Return normally when it doesn’t',
    ],
    tools: [...CLOCK, ...TEST],
    start: `async function test(createLoader) {
  let calls = 0;
  const get = createLoader(async (key) => {
    calls++;
    await sleep(10);
    return key.toUpperCase();
  });
  assert((await get('a')) === 'A', 'it should return what load returned');
}
`,
    hints: ['Go through the rules one at a time. Each of them is something to try.', '“At once” means starting several calls before you wait for any: `Promise.all([get(\'a\'), get(\'a\')])`. Then look at `calls`.', '`now()` tells you if two different keys waited for each other.', 'Make `load` fail once, with two callers waiting. What do both of them hear, and what does the next call do? A test that gets stuck counts as caught.'],
  },
  {
    id: 'tickets',
    level: 2,
    skill: 'Trace',
    title: 'Five tickets for two seats',
    minutes: 25,
    story: ['Two seats were left, and five people heard “sold”. It only happens when it’s busy.', 'Every buyer can land on a different server. `pay(user)` takes about two seconds, and throws if the card is declined.'],
    rules: ['`buy` returns \'sold\' or \'sold out\'', 'Never sell more seats than there are', 'Nobody pays and goes home without a ticket', 'If the card is declined, the seat is free again and `buy` throws that error', 'Nobody waits for somebody else’s payment'],
    tools: [['pay(user)', 'charges the card. Takes about 2 seconds'], ...ROWS.filter(([n]) => !n.includes('del') && !n.includes('list')), ...TX],
    start: `async function buy(db, pay, user) {
  const show = await db.get('shows', 'friday');
  if (show.left === 0) return 'sold out';
  await pay(user);
  await db.put('shows', 'friday', { left: show.left - 1 });
  await db.put('tickets', user, { show: 'friday' });
  return 'sold';
}
`,
    hints: ['Look at the trace. What number did each buyer read, and was it still true when they wrote?', 'Checking and changing have to be one step. In `db.tx`, `t.lock` makes the others wait until you’ve written the new number.', 'If you pay inside the transaction, everyone lines up behind one slow card. Take the seat first, pay after that, and put the seat back if the payment fails.'],
  },
  {
    id: 'transfer',
    level: 2,
    skill: 'Model',
    title: 'Money both ways',
    minutes: 30,
    story: ['Ana pays Bo while Bo pays Ana. Both transfers change the same two rows, and each can land on a different server.', 'Accounts are rows like `{ balance: 100 }` in the table `accounts`, under the owner’s name.'],
    rules: ['`transfer` returns true when the money has moved, and false when there isn’t enough', 'The total never changes, and nobody goes below zero', 'The same `id` twice moves the money once, and returns true both times', 'The database never has to end a deadlock'],
    tools: [...ROWS, ...TX],
    start: `async function transfer(db, id, from, to, amount) {

}
`,
    hints: ['Which rows does a transfer change? Nobody else may touch them halfway through.', 'Two transfers that lock the same two rows in opposite order wait for each other forever. Which order could everyone agree on?', 'In one transaction: add the transfer’s id (taken means it’s been done), lock both accounts in sorted order, check the balance, write both. And what if someone pays themselves?'],
  },

  // ---------- Level 3 ----------
  {
    id: 'limiter',
    level: 3,
    skill: 'Build',
    title: 'Rate limiter',
    minutes: 40,
    story: ['A partner cuts you off when you call too often. Write what keeps you under the limit: a bucket that holds up to `burst` tokens and gets `perSecond` new ones every second. One call costs one token.'],
    rules: ['`tryTake()` returns true if one may go now, and false if not. It never waits', '`take(signal)` resolves when it’s your turn, first come, first served', 'When `signal` aborts, `take` rejects at once, and those behind move up', 'The bucket starts full, and never holds more than `burst`'],
    tools: [...CLOCK, ['setTimeout, clearTimeout', 'work as usual, on the simulated clock'], ['signal', 'an AbortSignal, or undefined. It has `aborted`, and `addEventListener(\'abort\', fn)`']],
    start: `function createLimiter({ perSecond, burst }) {

}
`,
    hints: ['Nothing has to run in the background. What can you work out from the time since the last call?', 'Keep two numbers: how many tokens there are, and when you last counted. Keep the tokens as a fraction, or parts of them get lost.', 'For `take`, keep a line of callers and one timer, set for when the next token is due. When it goes off, let the first in line through.', 'Someone who gives up only has to step out of the line. Nobody behind them was promised a time.'],
  },
  {
    id: 'retry',
    level: 3,
    skill: 'Break',
    title: 'Try again',
    minutes: 30,
    story: ['`retry(fn, { tries, base, cap })` calls `fn` until it works, and returns what it returned.', 'Your test gets eight versions. One works, and seven don’t.'],
    rules: [
      'It makes at most `tries` calls, and then throws the last error straight away',
      'Before the first retry it waits a random time from 0 to `base` ms. That limit doubles with every retry, up to `cap`',
      'An error with `final: true` is thrown at once, without trying again',
      'Throw when the `retry` you’re given breaks one of these. Return normally when it doesn’t',
    ],
    tools: [...CLOCK, ...TEST],
    start: `async function test(retry) {
  let calls = 0;
  const value = await retry(
    async () => {
      calls++;
      if (calls < 3) throw new Error('not yet');
      return 'ok';
    },
    { tries: 5, base: 100, cap: 1000 },
  );
  assert(value === 'ok', 'it should return what fn returned in the end');
}
`,
    hints: ['Take the rules one at a time. For each, what would you measure: calls, errors, or `now()`?', 'Let `fn` write down `now()` every time it’s called. The gaps are the waits. Is there still a wait after the last call?', 'The waits are random, so one run proves little. Run it 50 times and look at the longest wait in each place. It should grow, and never pass `cap`.', 'If two runs always wait exactly the same time, nothing about it is random.'],
  },
  {
    id: 'twice',
    level: 3,
    skill: 'Trace',
    title: 'Charged twice',
    minutes: 20,
    story: ['About 1 in 50 customers is charged twice. It’s always when the payment provider was slow to answer.', 'The provider knows its keys: call it again with the same key, and it gives back the first charge and takes no more money. When no answer comes, the call throws an error with code \'timeout\', and the money may have been taken already.'],
    rules: ['One order is charged once, however often it’s tried', 'That includes a customer who presses Pay again after an error', 'Two orders are two charges', 'A declined card isn’t tried again'],
    tools: [['provider.charge({ key, amount })', 'charges the card, and gives you { id }'], ...CLOCK, ...ROWS.slice(2, 3)],
    start: `const keyFor = (order) => \`\${order.id}-\${now()}\`;

async function checkout(db, provider, order) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const charge = await provider.charge({ key: keyFor(order), amount: order.amount });
      await db.put('orders', order.id, { paid: true, charge: charge.id });
      return charge.id;
    } catch (err) {
      if (err.code !== 'timeout') throw err;
      await sleep(200 * attempt);
    }
  }
  throw new Error('gave up');
}
`,
    hints: ['Look at the trace. What’s different between the first call to the provider and the second?', 'The provider recognizes a repeat by its key. When are two calls the same purchase?', 'The key has to be the same for every attempt, and also when the customer presses Pay again.'],
  },
  {
    id: 'charge',
    level: 3,
    skill: 'Model',
    title: 'Pay once',
    minutes: 45,
    story: ['Now you’re on the other side of that key. The phone sends one with every request, and repeats the request when it hears nothing, sometimes while the first is still running on another server.', 'Your provider is an old one. It doesn’t know keys, so calling `charge` twice takes the money twice. When it throws an error with code \'timeout\', the money may or may not have been taken.'],
    rules: [
      'It’s paid: return `{ status: \'paid\', charge: id }`, also to every repeat',
      'The first request is still running, or the provider didn’t answer: `{ status: \'pending\' }`',
      'After a timeout, the next request with that key finds out what happened and finishes the job',
      'A key that comes back with another amount: `{ status: \'refused\' }`',
      'No transaction stays open while the provider works. It can take seconds',
    ],
    tools: [['provider.charge({ reference, amount })', 'takes the money, and gives you { id }'], ['provider.find(reference)', 'the charge with that reference, or undefined. It’s always right'], ...ROWS, ...TX],
    start: `// request: { key: 'k1', amount: 500 }
async function handle(db, provider, request) {

}
`,
    hints: ['Write down the states a key can be in. There are more than new and paid.', 'Claim the key before you call the provider, in a step only one server can win. `db.add` does that.', 'After a timeout you don’t know if the money was taken. Store exactly that, and let the next request ask `provider.find` before it charges.', 'Two servers can both see that unknown state. Taking it over has to be a step only one can win, too: lock the row and change its state in one transaction.'],
  },

  // ---------- Level 4 ----------
  {
    id: 'jobqueue',
    level: 4,
    skill: 'Build',
    title: 'A queue that forgives',
    minutes: 40,
    story: ['Workers lease a job for a while, and report back when it’s done. Some die halfway, and some come back long after their lease ran out.', 'It all lives in memory here. The rules are what matters.'],
    rules: [
      '`add(key, payload)` returns true, or false if that key was ever added before',
      '`lease(ms)` hands out a job as `{ key, payload, token }`, or undefined when there’s none. For `ms`, nobody else gets it',
      'When a lease runs out, the job can be leased again, with a higher token than before',
      '`ack(key, token)` finishes the job and returns true. If the lease isn’t yours any more, it returns false and changes nothing',
      'A job that was leased five times and never finished is set aside. `aside()` lists those keys',
    ],
    tools: [['now()', 'milliseconds on the simulated clock']],
    start: `function createJobQueue() {

}
`,
    hints: ['Which states can a job be in, and what moves it from one to the next?', 'Nobody has to notice that a lease ran out. Store when it ends, and compare that with `now()` when the next worker asks.', 'Number the leases of each job 1, 2, 3. That number is the token, and it also says how often the job has been tried.'],
  },
  {
    id: 'importer',
    level: 4,
    skill: 'Break',
    title: 'Pull the plug',
    minutes: 40,
    story: ['`importRows(db, rows)` puts every row in the table `rows`, and their sum in the table `totals` under the key `all`, as `{ amount }`. If it dies halfway, it’s started again with the same rows.', 'Your test gets six versions. One comes out right however often it dies. The other five don’t, and on a calm day you can’t tell them apart.'],
    rules: ['Once it has finished, every row is in the table, and the total is right', 'Throw when the `importRows` you’re given can break that. Return normally when it can’t'],
    tools: [['lab.db()', 'a new, empty database'], ['lab.run(db, work, calls)', 'runs `work(db)`, and pulls the plug after that many database calls. Leave `calls` out to let it finish. Gives \'finished\' or \'died\''], ...ROWS.slice(0, 2), ...TEST],
    start: `async function test(importRows, lab) {
  const rows = [{ id: 'a', amount: 5 }, { id: 'b', amount: 7 }];
  const db = lab.db();
  await lab.run(db, (db) => importRows(db, rows));
  const total = await db.get('totals', 'all');
  assert(total.amount === 12, 'the total should be 12');
}
`,
    hints: ['A crash can come after any database call. How many calls does one clean run make?', 'Go through every moment: a new database, a run that dies after k calls, then a run that finishes. After that, check the rows and the total.', 'One of them survives any single crash. What if the second run dies, too?'],
  },
  {
    id: 'frozen',
    level: 4,
    skill: 'Trace',
    title: 'The report that went back in time',
    minutes: 40,
    story: ['Twice this month, a finished report was replaced by an older one. Both times, a worker’s machine had frozen for a while.', 'A worker claims a job for one second. If it dies, someone else can claim the job after that. Building a report usually takes a tenth of a second.'],
    rules: ['Each report is written once', 'When a worker dies, another one takes over', '`work` returns true if it did a job, and false if there was none. If someone took the job over, it doesn’t matter what it returns'],
    tools: [['build(job)', 'builds the report, and gives you its text. This is where machines freeze'], ['now()', 'milliseconds on the simulated clock'], ...ROWS, ...TX],
    start: `async function work(db, build, me) {
  const job = await claim(db, me);
  if (!job) return false;
  const text = await build(job);
  await db.put('reports', job.id, { text, by: me });
  await db.put('jobs', job.id, { state: 'done' });
  return true;
}

async function claim(db, me) {
  return db.tx(async (t) => {
    for (const [id] of await t.list('jobs')) {
      const job = await t.lock('jobs', id);
      if (job.state === 'done' || (job.until ?? 0) > now()) continue;
      const mine = { state: 'claimed', by: me, until: now() + 1000 };
      await t.put('jobs', id, mine);
      return { ...mine, id };
    }
  });
}
`,
    hints: ['Look at the trace. When the frozen worker wakes up, what does it believe, and since when has that been wrong?', 'Before it writes, the worker has to find out if the job is still its own. And nothing may change between finding out and writing.', 'Give every claim a number that goes up, and keep it in the job’s row. At the end, in one transaction: lock the job, compare the number, write the report, mark the job as done.'],
  },
  {
    id: 'closing',
    level: 4,
    skill: 'Model',
    title: 'Close the account',
    minutes: 45,
    story: ['Closing an account cancels its billing, revokes its access and erases its data, each in a different service. Your server can die at any moment, and a service can be down.', '`resume` runs whenever the server starts, and once a minute after that.'],
    rules: ['When `close` returns, the account will get closed, whatever happens next', 'An account is never left half closed', 'Erasing can’t be undone, so it comes after the other two', 'A service that’s down throws an error with code \'unavailable\'. `close` doesn’t pass that on', 'One account that’s stuck doesn’t hold up the others'],
    tools: [['services.billing.cancel(account)', 'safe to call again'], ['services.access.revoke(account)', 'safe to call again'], ['services.data.erase(account)', 'safe to call again'], ...ROWS, ...TX],
    start: `async function close(db, services, account) {

}

async function resume(db, services) {

}
`,
    hints: ['When `close` says yes, the server may die a moment later. What has to be in the database by then?', 'Every service can be called again without harm. So when in doubt, do it again.', 'Write down the intention first, then do the work, then cross it off. `resume` goes through whatever isn’t crossed off.', 'If one account fails, the loop over the others has to go on.'],
  },
];

/** The functions a challenge's starting code defines; the checks call them by these names. */
export const functionsIn = (code: string): string[] => [...code.matchAll(/^(?:async )?function (\w+)/gm)].map((m) => m[1]!);

export const challengeById = (id: string): Challenge | undefined => challenges.find((c) => c.id === id);
