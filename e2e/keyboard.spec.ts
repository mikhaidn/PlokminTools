import type { Page } from '@playwright/test';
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
