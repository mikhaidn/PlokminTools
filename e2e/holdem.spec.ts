import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/holdem/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

async function openPhone(page: Page, context: BrowserContext): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:holdem:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#hand=${secret}`);
  return phone;
}
async function sitDown(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const phone = await openPhone(page, context);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Sit down' }).click();
  await expect(phone.locator('#player-link')).toHaveText(`Connected as ${name}`, { timeout: 15_000 });
  return phone;
}
const title = (phone: Page) => phone.locator('.hand-call h1');
const press = (phone: Page, name: string | RegExp) => phone.locator('.hand-actions').getByRole('button', { name }).click();
/** The faces showing, as "Ace of spades". */
const faces = (page: Page, where: string) => page.locator(`${where} .pl-card:not([aria-label="Face-down card"])`).evaluateAll((cards) => cards.map((c) => c.getAttribute('aria-label')!));

test('three people play a hand, each seeing only their own cards', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  await expect(page.locator('#start')).toBeDisabled();
  const ana = await sitDown(page, context, 'Ana');
  await expect(title(ana)).toHaveText('You’re in');
  const ben = await sitDown(page, context, 'Ben');
  const cleo = await sitDown(page, context, 'Cleo');
  await expect(page.locator('#people li')).toHaveCount(3);
  await press(ben, 'Start the game');

  // Ana has the button, so she is first. Cards are face down until you tap them.
  await expect(title(ana)).toHaveText('Your turn');
  await expect(title(ben)).toHaveText('Ana is thinking');
  await expect(ana.locator('.hand-cards .pl-card')).toHaveCount(2);
  expect(await faces(ana, '.hand-cards')).toEqual([]);
  const hands: string[][] = [];
  for (const phone of [ana, ben, cleo]) {
    await phone.locator('.hand-cards').click();
    hands.push(await faces(phone, '.hand-cards'));
  }
  expect(new Set(hands.flat()).size).toBe(6);
  // The big screen has only backs.
  await expect(page.locator('.seat-cards .pl-card')).toHaveCount(6);
  expect(await faces(page, '.stage')).toEqual([]);

  // Ana raises, Ben folds, Cleo calls.
  await press(ana, 'Raise');
  await expect(ana.locator('.bet-amount')).toHaveText('40');
  await ana.getByRole('button', { name: 'More' }).click();
  await press(ana, 'Raise to 60');
  await expect(page.locator('#seat-1 .seat-deed')).toHaveText('Raise to 60');
  await press(ben, 'Fold');
  await press(cleo, 'Call 40');
  await expect(page.locator('#board .pl-card')).toHaveCount(3, { timeout: 10_000 });
  await expect(page.locator('#pots')).toHaveText('Pot 130');

  // Cleo checks, Ana bets everything, Cleo calls: both hands go face up and the board runs out.
  await press(cleo, 'Check');
  await press(ana, 'Bet');
  await ana.getByRole('button', { name: 'All in', exact: true }).click();
  await press(ana, 'All in, 940');
  await expect(page.locator('#pots')).toHaveText('Pot 1,070');
  await press(cleo, 'Call 940, all in');
  await expect.poll(() => faces(page, '#seat-1')).toEqual(hands[0]);
  await expect.poll(() => faces(page, '#seat-3')).toEqual(hands[2]);
  expect(await faces(page, '#seat-2')).toEqual([]);
  await expect(page.locator('#call')).toContainText(/wins 2,010|split 2,010/, { timeout: 15_000 });
  await expect(page.locator('#board .pl-card')).toHaveCount(5);
  // The board says the same on the phones.
  expect(await faces(ben, '.hand-board')).toEqual(await faces(page, '#board'));
});

test('a reload keeps your seat and your cards, on the phone and on the big screen', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  const ana = await sitDown(page, context, 'Ana');
  const ben = await sitDown(page, context, 'Ben');
  await page.bringToFront();
  await page.keyboard.press('Enter');
  await expect(title(ana)).toHaveText('Your turn');
  await ana.locator('.hand-cards').click();
  const cards = await faces(ana, '.hand-cards');

  await ana.reload();
  await expect(title(ana)).toHaveText('Your turn', { timeout: 20_000 });
  await ana.locator('.hand-cards').click();
  expect(await faces(ana, '.hand-cards')).toEqual(cards);

  // Ben's phone is gone when the big screen comes back, and somebody new gets there first.
  await ben.close();
  await page.reload();
  const cat = await sitDown(page, context, 'Cat');
  await expect(title(cat)).toHaveText('You’re in the next hand');
  await expect(cat.locator('.hand-cards')).toBeHidden();
  await expect(page.locator('#seat-2')).toContainText('Phone asleep');
  await expect(page.locator('#seat-3')).toContainText('Cat');
  await expect(title(ana)).toHaveText('Your turn', { timeout: 20_000 });
  expect(await faces(ana, '.hand-cards')).toEqual(cards);
});

test('leaving frees the seat, and scanning again offers the old one back', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  const ana = await sitDown(page, context, 'Ana');
  await sitDown(page, context, 'Ben');
  await ana.getByRole('button', { name: 'Leave' }).click();
  await expect(ana.locator('.toast')).toContainText('Tap again');
  await ana.getByRole('button', { name: 'Leave' }).click();
  await expect(ana.getByRole('heading', { name: 'You left the table' })).toBeVisible();
  await expect(page.locator('#people li')).toHaveCount(1);
  await expect(page.locator('#start')).toBeDisabled();

  // Ben scans again without closing the first tab: the seat moves to the new one.
  const again = await openPhone(page, context);
  await again.getByRole('button', { name: 'Back to my seat as Ben' }).click();
  await expect(title(again)).toHaveText('You’re in', { timeout: 15_000 });
  await expect(page.locator('#people li')).toHaveCount(1);
});

test('in the lobby it is a short tournament that nobody has to set up', async ({ page, context }) => {
  test.setTimeout(150_000);
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const joinWith = async (name: string) => {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    return phone;
  };
  const [ana, ben] = [await joinWith('Ana'), await joinWith('Ben')];
  await ana.getByRole('button', { name: 'Hold’em' }).click();
  await ana.getByRole('button', { name: 'Start Hold’em' }).click();

  const game = (p: Page) => p.frameLocator('iframe');
  await expect(game(page).locator('#hand-text')).toHaveText('Hand 1 · Blinds 10 and 20', { timeout: 15_000 });
  await expect(page.locator('#card')).toBeHidden();
  await expect(game(page).locator('#seat-1')).toContainText('Ana');
  await expect(game(ana).locator('.hand-call h1')).toHaveText('Your turn');
  await expect(game(ana).getByRole('button', { name: 'Leave' })).toBeHidden();
  for (const phone of [ana, ben]) await expect(game(phone).locator('.hand-cards .pl-card')).toHaveCount(2);

  // Everything goes in, hand after hand, until somebody has it all. Nobody is offered more chips.
  const winner = page.locator('#card-title');
  await expect(async () => {
    for (const phone of [ana, ben]) {
      const button = (name: string | RegExp) => game(phone).locator('.hand-actions').getByRole('button', { name });
      if (await button('Fold').isVisible()) {
        if (await button('Raise').isVisible()) {
          await button('Raise').click({ timeout: 1000 });
          await button('All in').first().click({ timeout: 1000 });
          await button(/^All in, /).click({ timeout: 1000 });
        } else await button(/^Call/).click({ timeout: 1000 });
      }
      await expect(button(/Take another/)).toHaveCount(0);
    }
    await expect(winner).toHaveText(/^(Ana|Ben) wins$/, { timeout: 500 });
  }).toPass({ timeout: 120_000, intervals: [200] });
  await expect(page.locator('.person .wins', { hasText: '1 win' })).toHaveCount(1);
  expect(await page.evaluate(() => sessionStorage.getItem('plokmin:holdem:table'))).toBeNull();
});
