import { expect, test } from './fixtures.ts';

test('design page renders tokens from tokens.css and previews themes', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Design system' }).click();
  await expect(page.getByRole('heading', { name: 'Design system' })).toBeVisible();

  const swatches = page.locator('#color-grid .ds-token');
  await expect(swatches.filter({ hasText: '--accent' }).first()).toBeVisible();
  expect(await swatches.count()).toBeGreaterThan(10);
  await expect(page.locator('#space-scale .ds-token')).toHaveCount(7);

  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.getByLabel('Theme').selectOption('light');
  const light = await bg();
  await page.getByLabel('Theme').selectOption('dark');
  expect(await bg()).not.toBe(light);
  await expect(swatches.filter({ hasText: '--bg' }).first()).toContainText('#0e0e11');

  await page.getByRole('button', { name: 'Show a toast' }).click();
  await expect(page.getByRole('status')).toBeVisible();
});
