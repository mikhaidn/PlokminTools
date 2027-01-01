import type { Page } from '@playwright/test';
import { levelOf, listen, tunesIn } from './ears.ts';
import { expect, test } from './fixtures.ts';

test.beforeEach(async ({ context }) => {
  await context.routeWebSocket(/^wss:/, () => {});
  await listen(context);
});

for (const slug of ['return-machine', 'kendo', 'bowling', 'mini-golf', 'near-miss', 'shuriken', 'fishing', 'topping-out', 'exit-pursued', 'six-ball-monty', 'jigsaw', 'chess'])
  test(`${slug}: music plays while the game is on`, async ({ page }) => {
    await page.goto(`./tools/${slug}/`);
    await expect(page.locator('#start')).toBeEnabled();
    expect(await tunesIn(page)).toBe(0);
    await page.locator('#start').click();
    await expect.poll(() => tunesIn(page), { timeout: 15_000 }).toBe(1);
    await expect.poll(() => levelOf(page)).toBeGreaterThan(0.005);
  });

async function run(page: Page, command: string): Promise<void> {
  await page.keyboard.press('Control+k');
  await page.keyboard.type(command);
  await page.keyboard.press('Enter');
}

test('music stops with the game, for the delay check, and when nobody wants it', async ({ page }) => {
  await page.goto('./tools/kendo/');
  await page.locator('#start').click();
  await expect.poll(() => tunesIn(page), { timeout: 15_000 }).toBe(1);

  await run(page, 'music');
  await expect.poll(() => tunesIn(page)).toBe(0);
  await run(page, 'music');
  await expect.poll(() => tunesIn(page)).toBe(1);

  await run(page, 'check-delay');
  await expect.poll(() => tunesIn(page)).toBe(0);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect.poll(() => tunesIn(page)).toBe(1);

  await run(page, 'mute');
  await expect.poll(() => levelOf(page)).toBeLessThan(0.0001);
  await run(page, 'mute');
  await run(page, 'stop');
  await expect.poll(() => tunesIn(page)).toBe(0);
});
