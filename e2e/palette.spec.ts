import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

const palette = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Command palette' });

test('⌘K runs viewer commands by typing them', async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
  await page.locator('#file-input').setInputFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: makePdf(6) });
  await expect(page.locator('.pane')).toHaveCount(1);

  const run = async (line: string) => {
    await page.keyboard.press('ControlOrMeta+k');
    await expect(palette(page)).toBeVisible();
    await page.getByLabel('Command', { exact: true }).fill(line);
    await page.keyboard.press('Enter');
  };

  await run('pop 2-3');
  await expect(page.locator('.pane')).toHaveCount(2);
  await expect(page.locator('.pane').nth(1).locator('.pane-title')).toContainText('Pages 2–3');
  await expect(palette(page)).toBeHidden();

  await run('cols 1');
  await expect(page.locator('#grid-cols')).toHaveValue('1');

  await run('zoom 150%');
  await expect(page.locator('.pane.is-active .pane-zoom')).toHaveText('150%');

  await run('page-cols 2');
  await expect(page.locator('.pane.is-active').getByRole('button', { name: 'Pages per row' })).toHaveText('▦ 2');

  await run('select 1, 4-5');
  await expect(page.locator('#sel-count')).toHaveText('3 pages selected');

  await run('pop');
  await expect(page.locator('.pane')).toHaveCount(3);

  // Errors keep the palette open and explain.
  await run('set-col 16');
  await expect(palette(page).getByRole('status')).toHaveText('Columns are 1–15, auto, or stacked');
  await page.keyboard.press('Escape');
  await expect(palette(page)).toBeHidden();

  await run('close');
  await expect(page.locator('.pane')).toHaveCount(2);
});

test('picking a command that needs arguments fills the input', async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
  await page.getByRole('button', { name: /K$/ }).click(); // header ⌘K button
  await page.getByLabel('Command', { exact: true }).fill('column');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Command', { exact: true })).toHaveValue('set-col ');
});

test('launcher palette navigates to tools and sets the theme site-wide', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('theme dark');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('pdf');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/tools\/pdf-viewer\/$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark'); // persisted
});
