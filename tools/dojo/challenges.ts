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
  /** What's in the editor at first. Its comments say what things are and why, with the types, and leave the finding to the player. */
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
    start: `// A queue is a waiting line: the first one in is the first one out.
//
// Why give it a limit? Work can come in faster than it gets done.
// Without a limit the line keeps growing, everyone in it waits
// longer and longer, and in the end the memory runs out. If you say
// "full" early, the sender can still decide what to do about it.

/**
 * Makes a new, empty queue.
 *
 * The word in {braces} is the type: what kind of value it is.
 * @param {number} room  How many items fit in it
 */
function createQueue(room) {
  // What does the queue have to remember between calls? Declare it
  // here. The functions below can use it, and code outside can't.

  return {
    /**
     * Someone joins the back of the line.
     * @param {any} item  Anything at all, even 0, false or null
     * @returns {boolean}  true if it fit, false if the queue is full
     */
    push(item) {

    },

    /**
     * Whoever is at the front leaves the line.
     * @returns {any}  The oldest item, or undefined if it's empty
     */
    shift() {

    },

    /** @returns {number}  How many are waiting right now */
    size() {

    },
  };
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
    start: `// A test is code that runs other code, and complains when it's wrong.
// Its worth is in what it catches. A test that's happy with anything
// you hand it only makes you feel safe.
//
// This one runs six times, each time with another paginate. You don't
// get to see them, just like you can't see the bug somebody will
// write next month while you write the test for it today.

/**
 * Throws an error if this paginate is wrong. Returning normally says
 * "I found nothing wrong with it".
 *
 * @param {(items: any[], size: number) => any[][]} paginate
 *   Takes a list and a page size, and returns a list of pages.
 *   any[] is a list of anything, and any[][] is a list of such lists
 */
function test(paginate) {
  // One case: two items, one on each page. That makes two pages.
  // assert throws its message if the part before it isn't true.
  assert(paginate([1, 2], 1).length === 2, 'two pages of one');

  // Add your own cases here. A case earns its place when it catches
  // a mistake that all the others miss.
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
    start: `// A streak is how many days in a row someone played, up to today.
// People are proud of it, so they notice when it's wrong.
//
// The comments below say what each part is meant to do. The code may
// do something else. That goes for every comment you'll ever read:
// it's a claim, and the code is what really happens.

/**
 * @param {number[]} days  The days the player solved, in any order
 * @param {number} today
 * @returns {number}  How many days in a row end with today
 */
function streak(days, today) {
  // A Set keeps one of each, so repeated days drop out. Then line
  // them up, from the first day to the last.
  const solved = [...new Set(days)].sort();

  let count = 0;

  // The day that has to come next. We start today and walk back.
  let expected = today;

  // From the end of the list to its beginning.
  for (let i = solved.length - 1; i >= 0; i--) {
    // A day after today doesn't count, and doesn't end the streak.
    if (solved[i] > today) continue;

    // Another day than the one we need: there's a gap, so stop.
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
    start: `// The server's side of "save my result". It sounds like one line of
// code, until a phone with a bad connection sends the same result
// twice, or two servers get it at the same moment.
//
// Code that can run twice and changes nothing the second time is
// called idempotent. You'll need it wherever there's a network.

/**
 * What the phone sends.
 * @typedef {object} Result
 * @property {string} player  Like 'ana'
 * @property {number} day     Like 12
 * @property {number} ms      The time it took, like 48200
 */

/**
 * Stores a result. The first one for a player and a day counts.
 *
 * "async" means this function can wait for something slow. Put await
 * in front of every db call, or you go on before it's done.
 *
 * @param {Db} db  The database. "What you can use" lists its calls
 * @param {Result} result
 * @returns {Promise<void>}  A promise is "you'll get it later".
 *   void means there's nothing to get, only that it's done
 */
async function submit(db, result) {
  // The database holds tables. A table holds rows, and every row has
  // a key to find it by. Which table and which key is up to you.

}

/**
 * @param {Db} db
 * @param {number} day
 * @returns {Promise<number>}  How many players finished that day
 */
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
    start: `// A worker pool gets many jobs done, a few at a time, like a kitchen
// with four cooks and a rail full of orders.
//
// Why not start everything at once? Because a thousand downloads or
// database calls at the same moment slow each other down, or knock
// over whoever is on the other side. A pool keeps a pace you chose.
// Making senders wait when it's full is called backpressure.

/**
 * A job is a function. Calling it starts the work, and the promise
 * you get back tells you when it's done, or that it failed.
 * @typedef {() => Promise<void>} Job
 */

/**
 * @param {object} size
 * @param {number} size.workers  How many jobs may run at once
 * @param {number} size.room     How many more may wait for a worker
 */
function createPool({ workers, room }) {
  // What does the pool have to remember between calls? Declare it
  // here. The functions below can use it, and code outside can't.

  return {
    /**
     * Hands in a job.
     * @param {Job} job
     * @returns {Promise<void>}  Resolves when the pool accepts the
     *   job, which is long before it's done. That way a sender can
     *   move on, and only has to wait while the pool is full
     */
    submit(job) {

    },

    /**
     * No new jobs from here on. Programs do this before they stop,
     * so that work they already accepted doesn't get lost.
     * @returns {Promise<void>}  Resolves when that work has ended
     */
    close() {

    },
  };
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
    start: `// A loader stands between your code and something slow, like a
// database or another company's server, and remembers the answers.
//
// They're everywhere, and most of their bugs hide until two calls
// overlap. When you try it by hand, one click at a time, it's fine.

/**
 * Throws an error if this loader breaks one of the rules.
 *
 * @param {(load: Load) => (key: string) => Promise<any>} createLoader
 *   You give it a load function, and it gives you get(key)
 *
 * @typedef {(key: string) => Promise<any>} Load
 */
async function test(createLoader) {
  // A fake load, so that you decide what happens. This one counts
  // its calls, takes 10 ms, and answers 'A' when you ask for 'a'.
  let calls = 0;
  const get = createLoader(async (key) => {
    calls++;
    await sleep(10);
    return key.toUpperCase();
  });

  // get('a') gives you a promise at once. await waits for what's in
  // it. Without await you'd compare the receipt, and not the meal.
  assert((await get('a')) === 'A', 'it should return what load returned');

  // Add your own cases here. Make a new loader for each, because a
  // loader remembers, and one case would disturb the next.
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
    start: `// What runs when someone presses Buy. Read it from top to bottom and
// it looks fine. It also works every time you try it alone.
//
// But a server doesn't stand still at an await. While this buyer
// waits, the code runs for other buyers, too, and on other servers.
//
// The comments say what each part is meant to do. The trace under the
// checks shows what really happened, and in which order.

/**
 * @param {Db} db  The database, shared by all servers
 * @param {(user: string) => Promise<void>} pay
 *   Charges the card. Throws an error if it's declined
 * @param {string} user  Like 'Ana'
 * @returns {Promise<'sold' | 'sold out'>}  One of these two texts
 */
async function buy(db, pay, user) {
  // The row looks like { left: 2 }: how many seats there still are.
  const show = await db.get('shows', 'friday');
  if (show.left === 0) return 'sold out';

  // Money first, so nobody gets a seat without paying.
  await pay(user);

  // One seat fewer for everybody else.
  await db.put('shows', 'friday', { left: show.left - 1 });

  // And a ticket with this buyer's name on it.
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
    start: `// Moving money takes two changes: one account goes down, and another
// goes up. If only one of them happens, money appears or vanishes.
//
// A transaction ties changes together, so that all of them happen or
// none do. Inside it, a lock on a row keeps others away until you're
// done. Locks have a danger of their own: two transactions can each
// hold what the other one needs. Neither can go on, and that's
// called a deadlock.

/**
 * @param {Db} db
 * @param {string} id      Names this transfer, like 't1'. When it
 *   comes twice, it's the same transfer, sent again
 * @param {string} from    Who pays, like 'ana'
 * @param {string} to      Who gets the money, like 'bo'
 * @param {number} amount  How much, like 30
 * @returns {Promise<boolean>}  true if the money has moved, and
 *   false if there isn't enough
 */
async function transfer(db, id, from, to, amount) {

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
    start: `// Many services only let you call them so often, and cut you off if
// you go over. A limiter stands in front of your own calls and holds
// them back before that happens.
//
// This kind is called a token bucket. Every call takes a token out,
// and new ones drip in at a steady pace. A full bucket lets you do a
// few calls at once. After that, the drip sets the pace.

/**
 * @param {object} limit
 * @param {number} limit.perSecond  How many new tokens drip in
 * @param {number} limit.burst      How many the bucket can hold
 */
function createLimiter({ perSecond, burst }) {
  // What does the bucket have to remember between calls? Declare it
  // here.

  return {
    /**
     * For callers who would rather skip than wait. It answers on
     * the spot, so it isn't async and gives no promise.
     * @returns {boolean}  true if you may go now
     */
    tryTake() {

    },

    /**
     * For callers who would rather wait for their turn.
     * @param {AbortSignal} [signal]  How a caller says "never mind"
     *   while waiting. The [brackets] mean you may leave it out
     * @returns {Promise<void>}  Resolves when it's your turn, and
     *   rejects if you gave up
     */
    take(signal) {

    },
  };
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
    start: `// Networks fail for a moment and then work again, so code tries
// again. Done carelessly, that makes things worse. When a server
// stumbles, and a thousand clients all come back after exactly one
// second, they knock it over again. That's why the waits here are
// random, and why they grow.

/**
 * Throws an error if this retry breaks one of the rules.
 *
 * @param {(fn: () => Promise<any>, options: Options) => Promise<any>} retry
 *
 * @typedef {object} Options
 * @property {number} tries  How many calls it may make in all
 * @property {number} base   The first wait is at most this long, in ms
 * @property {number} cap    No wait is ever longer than this, in ms
 */
async function test(retry) {
  // A fake job that fails twice and then works. With a real network
  // you'd have to wait for bad luck. Here you decide when it fails.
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

  // Add your own cases here. The clock is simulated, so even an hour
  // of waiting costs you nothing.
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
    start: `// Another company, the provider, takes the money for us. When its
// answer doesn't come, there are two stories that look the same from
// here: our call never arrived, or it did and the answer got lost.
//
// The comments say what each part is meant to do. The trace under the
// checks shows what really happened, and in which order.

/**
 * @typedef {object} Order
 * @property {string} id      Like 'o1'
 * @property {number} amount  Like 500
 */

/**
 * The key that goes along with a charge.
 * @param {Order} order
 * @returns {string}
 */
const keyFor = (order) => \`\${order.id}-\${now()}\`;

/**
 * Charges an order, and writes down that it's paid.
 * @param {Db} db
 * @param {Provider} provider
 * @param {Order} order
 * @returns {Promise<string>}  The charge's id, like 'ch_1'
 */
async function checkout(db, provider, order) {
  // Four attempts. A slow provider is often fine a moment later.
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const charge = await provider.charge({ key: keyFor(order), amount: order.amount });

      // It's paid. Write that down, so the order can be shipped.
      await db.put('orders', order.id, { paid: true, charge: charge.id });
      return charge.id;
    } catch (err) {
      // A clear no, like a declined card, goes to the customer.
      // Only silence is worth another try.
      if (err.code !== 'timeout') throw err;

      // Give the provider some air, a bit more after each attempt.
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
    start: `// The server's side of a Pay button. Phones ask again when they hear
// nothing, and the key tells you that it's the same purchase. Take
// the money once, and tell every repeat how it went.
//
// The hard part is the timeout. It doesn't mean "it failed". It means
// "I don't know". Take it for a no, and you charge people twice. Take
// it for a yes, and you ship what nobody paid for.

/**
 * What the phone sends.
 * @typedef {object} Payment
 * @property {string} key     Names the purchase, like 'k1'
 * @property {number} amount  Like 500
 */

/**
 * What the phone gets back. The | means "or".
 * @typedef {{ status: 'paid', charge: string }
 *   | { status: 'pending' }
 *   | { status: 'refused' }} Answer
 */

/**
 * @param {Db} db  The database, shared by all servers
 * @param {Provider} provider  Takes the money. It doesn't know keys
 * @param {Payment} request
 * @returns {Promise<Answer>}
 */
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
    start: `// Workers can die with a job in their hands. If a job leaves the
// queue when someone picks it up, it dies with them. So workers only
// lease a job: they report back in time, or someone else gets it.
//
// That brings a new danger. A worker that was only slow comes back,
// and reports a job it no longer has. The token is there to tell it
// apart from the one that has the job now.

/**
 * What a worker gets.
 * @typedef {object} Lease
 * @property {string} key
 * @property {any} payload   What the job is about, just as it came in
 * @property {number} token  Higher every time this job is leased
 */

function createJobQueue() {
  // What does the queue have to remember between calls? Declare it
  // here.

  return {
    /**
     * Puts a job in.
     * @param {string} key  Names the job, like 'job-7'
     * @param {any} payload
     * @returns {boolean}  false if that key was ever added before.
     *   Senders repeat themselves, and the work should be done once
     */
    add(key, payload) {

    },

    /**
     * Hands out a job for a while.
     * @param {number} ms  How long nobody else can get it
     * @returns {Lease | undefined}  undefined when there's none
     */
    lease(ms) {

    },

    /**
     * "I'm done." Short for acknowledge.
     * @param {string} key
     * @param {number} token  The one that came with the lease
     * @returns {boolean}  false if the job isn't yours any more
     */
    ack(key, token) {

    },

    /**
     * Some jobs kill every worker that touches them. Set aside, they
     * can't keep everyone busy forever, and a person can take a look.
     * @returns {string[]}  The keys of those jobs
     */
    aside() {

    },
  };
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
    start: `// Programs die halfway: somebody deploys a new version, the memory
// runs out, the power goes. Then they're started again. Code you can
// start again at any moment, and it still comes out right, is worth
// a lot. A calm run can't tell you if you have it.
//
// So here you pull the plug yourself, exactly when you want to.

/**
 * Throws an error if a crash can make this importRows go wrong.
 *
 * @param {(db: Db, rows: Row[]) => Promise<void>} importRows
 * @param {Lab} lab  Gives you databases, and runs code that dies
 *   when you say so
 *
 * @typedef {{ id: string, amount: number }} Row
 */
async function test(importRows, lab) {
  // Something to import.
  const rows = [{ id: 'a', amount: 5 }, { id: 'b', amount: 7 }];

  // A new, empty database, and one calm run from start to finish.
  const db = lab.db();
  await lab.run(db, (db) => importRows(db, rows));

  // 5 and 7 make 12.
  const total = await db.get('totals', 'all');
  assert(total.amount === 12, 'the total should be 12');

  // Add your own cases here. lab.run(db, work, 3) lets the work do
  // three database calls, and then it's dead.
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
    start: `// Several workers share one table of jobs. To take a job, a worker
// puts its name on it for one second. If it dies, that second runs
// out, and someone else can have the job.
//
// Machines can also freeze and then go on, like a laptop when you
// close the lid and open it again.
//
// The comments say what each part is meant to do. The trace under the
// checks shows what really happened, and in which order.

/**
 * A job as claim gives it to you.
 * @typedef {object} Job
 * @property {string} id     Like 'may'
 * @property {string} state  'claimed'. In the table also 'waiting'
 *   and 'done'
 * @property {string} by     The worker who has it
 * @property {number} until  When the claim runs out, on now()'s clock
 */

/**
 * One round: take a job, build its report, store it.
 * @param {Db} db  The database, shared by all workers
 * @param {(job: Job) => Promise<string>} build  Gives you the report
 * @param {string} me  This worker's name, like 'Ana'
 * @returns {Promise<boolean>}  false if there was nothing to do
 */
async function work(db, build, me) {
  const job = await claim(db, me);
  if (!job) return false;

  // The slow part. Usually it takes a tenth of a second.
  const text = await build(job);

  // Store the report, and cross off the job.
  await db.put('reports', job.id, { text, by: me });
  await db.put('jobs', job.id, { state: 'done' });
  return true;
}

/**
 * Finds a job that nobody is working on, and takes it.
 * @param {Db} db
 * @param {string} me
 * @returns {Promise<Job | undefined>}
 */
async function claim(db, me) {
  // One transaction, so two workers can't take the same free job.
  return db.tx(async (t) => {
    // Every row comes as a pair, [key, row]. We only need the key.
    for (const [id] of await t.list('jobs')) {
      // The lock keeps others from changing this row until the
      // transaction ends.
      const job = await t.lock('jobs', id);

      // Skip it if it's done, or if someone still has it. A job that
      // nobody ever took has no until, and ?? makes that a 0.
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
    start: `// "Close my account" is a promise to a person. Here it takes three
// services that know nothing about each other, so no transaction can
// make it all or nothing. What you can do is make sure it always gets
// finished, however often the server dies on the way.
//
// When a server dies, everything in its memory is gone. The database
// is still there.

/**
 * Someone asks to close their account.
 *
 * @param {Db} db
 * @param {Services} services  Billing, access and data. Each of them
 *   can be down, whatever the others do
 * @param {string} account  Like 'ana'
 * @returns {Promise<void>}  Once this resolves, the person hears
 *   "we'll close it", so from then on it has to happen
 */
async function close(db, services, account) {

}

/**
 * Picks up what was left lying around. It runs when the server
 * starts, and then once a minute, mostly with nothing to do.
 *
 * @param {Db} db
 * @param {Services} services
 * @returns {Promise<void>}
 */
async function resume(db, services) {

}
`,
    hints: ['When `close` says yes, the server may die a moment later. What has to be in the database by then?', 'Every service can be called again without harm. So when in doubt, do it again.', 'Write down the intention first, then do the work, then cross it off. `resume` goes through whatever isn’t crossed off.', 'If one account fails, the loop over the others has to go on.'],
  },
];

/** The functions a challenge's starting code defines; the checks call them by these names. */
export const functionsIn = (code: string): string[] => [...code.matchAll(/^(?:async )?function (\w+)/gm)].map((m) => m[1]!);

export const challengeById = (id: string): Challenge | undefined => challenges.find((c) => c.id === id);
