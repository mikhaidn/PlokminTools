import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// As in kendo.spec.ts: no internet.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const game = (page: Page) => page.frameLocator('#frame iframe');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function press(page: Page, code: string, ms = 60): Promise<void> {
  await page.keyboard.down(code);
  await page.waitForTimeout(ms);
  await page.keyboard.up(code);
}
async function joinWith(context: BrowserContext, page: Page, name: string): Promise<Page> {
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto('./join/');
  await phone.getByLabel('Letters on the big screen').fill(code);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
  return phone;
}
async function sitDown(page: Page): Promise<void> {
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  await page.mouse.move(700, 600);
  await page.mouse.move(720, 620);
  await button(page, 'Play with the keyboard').click();
  await expect(page.locator('.person')).toHaveText(['WASD']);
}

test('two people play on one keyboard, and nobody has a phone', async ({ page }) => {
  test.setTimeout(60_000);
  await sitDown(page);
  // Alone, the arrows are theirs as well. They pick a game.
  await press(page, 'ArrowRight');
  await expect(page.locator('.world.is-ahead')).toContainText('Kendo');
  await expect(page.locator('#pad-menu')).toContainText('F: Start');
  await press(page, 'Comma');
  await expect(page.locator('.person')).toHaveText(['WASD', 'Arrows']);

  await press(page, 'KeyF');
  await expect(page.locator('#card-pads')).toHaveText('F: Ready');
  await expect(page.locator('#pad-help')).toContainText('F: cut down');
  await expect(page.locator('#pad-help')).toContainText('Comma: cut down');
  await press(page, 'KeyF');
  await expect(page.locator('#card-pads')).toHaveText('Comma: Ready');
  await press(page, 'Comma');
  await expect(page.locator('#card')).toBeHidden();
  await expect(game(page).locator('#call-title')).toHaveText('Begin!', { timeout: 10_000 });
  // A click on the game takes the keys there, and nothing changes. The one on the right cuts.
  await page.mouse.click(600, 300);
  await expect(async () => {
    await press(page, 'Comma');
    await expect(game(page).locator('#call-title')).toHaveText(/^Arrows (scores|wins)/, { timeout: 700 });
  }).toPass({ timeout: 15_000 });

  // Esc holds the game instead of ending it, and lets it go on.
  await press(page, 'Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await press(page, 'Escape');
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#game')).toBeVisible();
  await press(page, 'Escape');
  await button(page, 'Pick another game').click();

  // They are still in after a reload, until somebody takes them out.
  await page.reload();
  await expect(page.locator('.person')).toHaveText(['WASD', 'Arrows']);
  await expect(page.locator('.person.is-away')).toHaveCount(0);
  await press(page, 'KeyD');
  await expect(page.locator('.world.is-ahead')).toContainText('Bowling');
  await page.mouse.move(700, 600);
  await page.mouse.move(720, 620);
  await button(page, 'Settings and people').click();
  await page.getByRole('button', { name: 'Remove Arrows' }).click();
  await page.getByRole('button', { name: 'Remove WASD' }).click();
  await button(page, 'Done').click();
  await expect(page.locator('.person')).toHaveCount(0);
  await press(page, 'KeyD');
  await expect(page.locator('.person')).toHaveCount(0);
  await expect(button(page, 'Play with the keyboard')).toBeVisible();
});

test('with keys the aim starts gently, and hints name the keys', async ({ page }) => {
  await sitDown(page);
  await page.getByRole('button', { name: 'Mini Golf' }).click();
  await button(page, 'Start Mini Golf').click();
  await expect(page.locator('#card-pads')).toHaveText('F: Ready');
  await expect(async () => {
    await press(page, 'KeyF');
    await expect(page.locator('#card')).toBeHidden({ timeout: 500 });
  }).toPass();
  await expect(game(page).locator('.stage')).toContainText('WASD to aim, Q E turn, hold F and let go to putt');
});

test('typing in the command palette is not playing', async ({ page }) => {
  await sitDown(page);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('pick fishing');
  await page.keyboard.press('Enter');
  await expect(page.locator('.world.is-ahead')).toContainText('Fishing');
  await expect(page.locator('.person')).toHaveText(['WASD']);
});

test('everybody presses in the order they want to play, and whoever doesn’t sits out', async ({ page, context }) => {
  test.setTimeout(60_000);
  await sitDown(page);
  await press(page, 'Comma');
  const ana = await joinWith(context, page, 'Ana');
  const ben = await joinWith(context, page, 'Ben');
  await page.bringToFront();
  /** From left to right. */
  const people = () => page.locator('.person').evaluateAll((all) => all.map((el) => ({ x: Number(el.style.getPropertyValue('--x')), name: el.querySelector('.name')!.textContent })).sort((a, b) => a.x - b.x).map((p) => p.name));
  await expect.poll(people).toEqual(['WASD', 'Arrows', 'Ana', 'Ben']);
  const recalibrate = async () => {
    await page.bringToFront();
    await page.mouse.move(700, 600);
    await page.mouse.move(720, 620);
    await button(page, 'Settings and people').click();
    await button(page, 'Recalibrate players').click();
  };

  await recalibrate();
  await expect(page.locator('#lineup-detail')).toHaveText('Press the button on your phone, or F or Comma on the keyboard. First is player 1. Whoever doesn’t press sits out.');
  await button(ben, 'I’m in').click();
  await expect(ben.getByRole('heading', { name: 'You’re player 1' })).toBeVisible();
  await expect(ana.getByRole('heading', { name: 'Who is player 2?' })).toBeVisible();
  await page.bringToFront();
  await press(page, 'Comma');
  await expect(page.locator('#lineup-people li.is-in')).toHaveText(['1Ben', '2Arrows']);
  await press(page, 'KeyF');
  await button(ana, 'I’m in').click();
  // With everybody in, it is over by itself.
  await expect(page.locator('#lineup')).toBeHidden();
  await expect.poll(people).toEqual(['Ben', 'Arrows', 'WASD', 'Ana']);

  // Two at a time, the first two play, each on their side.
  await page.bringToFront();
  await page.getByRole('button', { name: 'Kendo' }).click();
  await button(page, 'Start Kendo').click();
  await game(ben).locator('#phone-pickup').click();
  await page.bringToFront();
  await expect(async () => {
    await press(page, 'Comma');
    await expect(page.locator('#card')).toBeHidden({ timeout: 500 });
  }).toPass();
  await expect(game(page).locator('#score-1')).toContainText('Ben');
  await expect(game(page).locator('#score-2')).toContainText('Arrows');
  await press(page, 'Escape');
  await button(page, 'Pick another game').click();

  // Ana and WASD, who is the host, sit this one out.
  await recalibrate();
  await press(page, 'Comma');
  await button(ben, 'I’m in').click();
  await page.bringToFront();
  await button(page, 'Done').click();
  await expect(page.locator('.person', { hasText: 'WASD' }).locator('.wins')).toHaveText('Sitting out');
  await expect(ana.getByRole('heading', { name: 'You’re sitting out' })).toBeVisible();
  await page.getByRole('button', { name: 'Bowling' }).click();
  await button(page, 'Start Bowling').click();
  await expect(page.locator('#card-people li')).toHaveText([/^Arrows/, /^Ben/]);
  await page.keyboard.press('Escape');
  await button(page, 'Pick another game').click();
  await ana.getByRole('button', { name: 'Stop sitting out' }).click();
  await expect(ana.getByRole('heading', { name: 'WASD picks the game' })).toBeVisible();

  // Esc forgets about it.
  await recalibrate();
  await press(page, 'Escape');
  await expect(page.locator('#lineup')).toBeHidden();
  await expect(ana.locator('#lineup-in')).toBeHidden();
  await expect.poll(people).toEqual(['Arrows', 'Ben', 'WASD', 'Ana']);
});

test('the lobby hands a game the style that the host chose', async ({ page }) => {
  await sitDown(page);
  for (const command of ['pick bowling', 'option style anime', 'start']) {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type(command);
    await page.keyboard.press('Enter');
  }
  await expect(page.locator('#card-pads')).toHaveText('F: Ready');
  await press(page, 'KeyF');
  await expect(game(page).locator('.stage')).toHaveAttribute('data-style', 'anime', { timeout: 10_000 });
  await expect(game(page).locator('.stage')).toHaveAttribute('data-phase', 'playing');
});
