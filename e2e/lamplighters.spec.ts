import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakePads, hold, press } from './pads.ts';

// As in lobby.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const board = (page: Page) => page.frameLocator('#frame iframe');
/** The game that is on over the board. */
const aside = (page: Page) => page.frameLocator('#aside iframe');
const stage = (tv: Page) => board(tv).locator('.stage');

/** The same evening every time. What `luck` brings was found by trying. */
const withLuck = (context: BrowserContext, luck: number) =>
  context.addInitScript((luck) => {
    if (location.pathname.includes('lamplighters')) Math.random = () => luck;
  }, luck / 400);
const TOPPING_OUT = 23;
const DUEL = 63;
/** With one person and three computer players, who have thrown first. */
const COM_DUEL = 7;
const COM_SHURIKEN = 1;

async function room(page: Page, context: BrowserContext) {
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  return async (name: string): Promise<Page> => {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    return phone;
  };
}
async function begin(host: Page): Promise<void> {
  await host.locator('.choice', { hasText: 'Lamplighters' }).click();
  await host.locator('#start').click();
}
/** Throws, and goes the first way if there is a choice. */
async function takeTurn(phone: Page): Promise<void> {
  await board(phone).getByRole('button', { name: 'Throw' }).click({ timeout: 20_000 });
  const ways = board(phone).locator('.act.way');
  await expect(ways.first().or(board(phone).locator('#acts[data-kind="none"]'))).toBeAttached();
  if (await ways.count()) await ways.first().click();
}

test('a game between turns pays out on the board', async ({ page, context }) => {
  test.setTimeout(90_000);
  await withLuck(context, TOPPING_OUT);
  const enter = await room(page, context);
  const ana = await enter('Ana');
  const ben = await enter('Ben');
  await begin(ana);
  await Promise.all([takeTurn(ana), takeTurn(ben)]);

  await expect(aside(page).locator('.stage')).toHaveAttribute('data-phase', 'play', { timeout: 45_000 });
  // Somebody new can't come in here. They get a place in the town afterwards.
  const cleo = await enter('Cleo');
  await expect(cleo.locator('#phone')).toContainText('Topping Out');

  // Ben walks off the slab, and has only one stock.
  await ben.bringToFront();
  const stick = (await board(ben).locator('.stick').boundingBox())!;
  await ben.mouse.move(stick.x + stick.width / 2, stick.y + stick.height / 2);
  await ben.mouse.down();
  await ben.mouse.move(stick.x + stick.width / 2 + 90, stick.y + stick.height / 2, { steps: 3 });
  await expect(page.locator('#card-title')).toHaveText('Ana wins', { timeout: 20_000 });
  await ben.mouse.up();
  await expect(page.locator('#card-detail')).toHaveText('Back to Lamplighters');

  const pays = board(page).locator('.pays li');
  await expect(pays).toHaveText([/1\.\s*Ana\s*\+10/, /2\.\s*Ben\s*\+6/], { timeout: 15_000 });
  await expect(page.locator('#aside')).toBeHidden();
  await expect(board(page).locator('.chip')).toHaveText([/Ana/, /Ben/, /Cleo/]);

});

test('the host can skip a game between turns, and then nobody is paid', async ({ page, context }) => {
  test.setTimeout(75_000);
  await withLuck(context, TOPPING_OUT);
  const enter = await room(page, context);
  const ana = await enter('Ana');
  const ben = await enter('Ben');
  await begin(ana);
  await Promise.all([ana, ben].map(takeTurn));
  await expect(page.locator('#aside')).toBeVisible({ timeout: 45_000 });
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(ana.getByRole('button', { name: 'End Lamplighters' })).toBeVisible();
  await ana.getByRole('button', { name: 'Skip Topping Out' }).click();
  await expect(page.locator('#aside')).toBeHidden();
  await expect(stage(page)).toHaveAttribute('data-phase', 'pay');
  await expect(board(page).locator('.pays li')).toHaveCount(0);
  await expect(board(page).locator('#round')).toContainText('Round 2', { timeout: 20_000 });
  await expect(board(ben).getByRole('button', { name: 'Throw' })).toBeVisible();
});

test('a duel is for two, and the others bet on it and watch', async ({ page, context }) => {
  test.setTimeout(75_000);
  await withLuck(context, DUEL);
  const enter = await room(page, context);
  const phones = [await enter('Ana'), await enter('Ben'), await enter('Cleo')];
  await begin(phones[0]!);
  for (const phone of phones) await takeTurn(phone);

  await expect(stage(page)).toHaveAttribute('data-phase', 'challenge', { timeout: 40_000 });
  const people = (phone: Page) => board(phone).locator('.act.person');
  await expect.poll(async () => (await Promise.all(phones.map((p) => people(p).count()))).sort()).toEqual([0, 0, 2]);
  const counts = await Promise.all(phones.map((p) => people(p).count()));
  await people(phones[counts.indexOf(2)]!).first().click();

  await expect(stage(page)).toHaveAttribute('data-phase', 'bet');
  await expect.poll(async () => (await Promise.all(phones.map((p) => people(p).count()))).sort()).toEqual([0, 0, 2]);
  const bets = await Promise.all(phones.map((p) => people(p).count()));
  const watcher = phones[bets.indexOf(2)]!;
  await people(watcher).first().click();
  await expect(page.locator('#card-title')).toHaveText('Pick up your rackets', { timeout: 20_000 });
  await expect(watcher.locator('#phone')).toContainText('Watch ');
  await expect(watcher.locator('#phone')).toContainText('Then Lamplighters goes on.');
});

test('gamepads at the big screen throw, pick, and play what comes between', async ({ page, context }) => {
  test.setTimeout(75_000);
  await fakePads(context);
  await withLuck(context, TOPPING_OUT);
  await page.goto('./tools/lobby/');
  await press(page, 'a');
  await press(page, 'a', 1);
  await expect(page.locator('.person')).toHaveCount(2);
  // It hangs last, so it is one step back from the first.
  const front = page.locator('.world.is-ahead');
  for (let i = 0; i < 14 && !(await front.textContent())!.includes('Lamplighters'); i++) await press(page, 'right');
  await expect(front).toContainText('Lamplighters');
  await press(page, 'a');
  // Each says when they have read what the buttons do.
  const ready = async () => {
    await expect(page.locator('#card-pads')).toContainText('A', { timeout: 45_000 });
    for (const pad of [0, 1]) await press(page, 'a', pad);
    await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  };
  await ready();

  const chips = board(page).locator('.chip');
  await expect(chips).toHaveText([/A: throw/, /A: throw/], { timeout: 20_000 });
  await press(page, 'a');
  await expect(chips.first()).not.toContainText('A: throw');
  await press(page, 'a', 1);
  for (const pad of [0, 1]) if ((await chips.nth(pad).textContent())!.includes('▸')) await press(page, 'a', pad);
  await expect(page.locator('#card-title')).toHaveText('Pick up your controllers', { timeout: 40_000 });
  await ready();
  await expect(aside(page).locator('.stage')).toHaveAttribute('data-phase', 'play', { timeout: 45_000 });
  await hold(page, { left: [1, 0] }, 1);
  await expect(board(page).locator('.pays li')).toHaveText([/Pad 1\s*\+10/, /Pad 2\s*\+6/], { timeout: 30_000 });
});

/** Computer players throw first, so that the same luck brings the same evening. */
async function afterThem(page: Page, phone: Page, coms: number): Promise<void> {
  await expect(board(page).locator('.chip', { hasText: 'Ready' })).toHaveCount(coms, { timeout: 20_000 });
  await takeTurn(phone);
}

test('somebody alone plays against the computer, on the board and in a duel', async ({ page, context }) => {
  test.setTimeout(90_000);
  await withLuck(context, COM_DUEL);
  const enter = await room(page, context);
  const ana = await enter('Ana');
  await begin(ana);
  await expect(board(page).locator('.chip')).toHaveText([/^Ana[^C]/, /^EmberCOM/, /^FlintCOM/, /^TallowCOM/]);
  await afterThem(page, ana, 3);

  // Ember stops at a duel, and Ana is the only one worth fighting.
  await expect(page.locator('#card-title')).toHaveText('Pick up your swords', { timeout: 45_000 });
  await aside(page).locator('.stage').waitFor();
  await board(ana).locator('#phone-pickup').click();
  await expect(aside(page).locator('.stage')).toHaveAttribute('data-phase', 'fight', { timeout: 20_000 });
  // Ana only stands there, which can't go well.
  await expect(page.locator('#card-title')).toHaveText('Ember wins', { timeout: 45_000 });
  await expect(board(page).locator('.pays li').first()).toContainText('Ember', { timeout: 15_000 });
});

test('computer players score in the games in between, and make way for whoever comes in', async ({ page, context }) => {
  test.setTimeout(90_000);
  await withLuck(context, COM_SHURIKEN);
  const enter = await room(page, context);
  const ana = await enter('Ana');
  await begin(ana);
  await expect(board(page).locator('.chip small')).toHaveCount(3);
  await afterThem(page, ana, 3);
  await expect(page.locator('#card-title')).toHaveText('Pick up your throwing stars', { timeout: 45_000 });
  await board(ana).locator('#phone-pickup').click();
  const scores = aside(page).locator('#scores-left');
  await expect.poll(async () => /[1-9]/.test((await scores.innerText()).replace(/\s+/g, ' ')), { timeout: 30_000 }).toBe(true);

  // Ben has Ember's place in the town, with everything that is Ember's.
  const ben = await enter('Ben');
  await expect(ben.locator('#phone')).toContainText('Shuriken');
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await ana.getByRole('button', { name: 'Skip Shuriken' }).click();
  await expect(board(page).locator('.chip')).toHaveText([/^Ana[^C]/, /^Ben[^C]/, /^FlintCOM/, /^TallowCOM/]);
  await expect(board(page).locator('#round')).toContainText('Round 2', { timeout: 20_000 });
  await expect(board(ben).getByRole('button', { name: 'Throw' })).toBeVisible();
});
