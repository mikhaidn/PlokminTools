import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

async function run(page: Page, line: string) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill(line);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
}
const option = (page: Page, title: string) => page.getByRole('option').filter({ hasText: title });

test.beforeEach(async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
  await page.locator('#file-input').setInputFiles({ name: 'k.pdf', mimeType: 'application/pdf', buffer: makePdf(6) });
  await expect(page.locator('.pane')).toHaveCount(1);
});

test('⌘K shows every chord for a command', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('sel');
  await expect(option(page, 'Select pages').locator('kbd')).toHaveText([/A$/, 'Esc']);
});

test('bind a key, use it, see it in ⌘K, and it survives a reload', async ({ page }) => {
  await run(page, 'bind shift+z zoom 200%');
  await expect(page.getByRole('status').filter({ hasText: '200%' })).toBeVisible();
  await page.locator('.pane-body').click();
  await page.keyboard.press('Shift+Z');
  await expect(page.locator('.pane-zoom')).toHaveText('200%');

  await page.reload();
  await expect(page.locator('.pane')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('zoom');
  const kbd = option(page, 'Zoom the active pane').locator('kbd');
  await expect(kbd).toHaveText(/Z$/);
  await expect(kbd).toHaveAttribute('title', 'zoom 200%');
  await page.keyboard.press('Escape');

  await run(page, 'unbind shift+z');
  await run(page, 'zoom fit');
  await page.locator('.pane-body').click();
  await page.keyboard.press('Shift+Z');
  await expect(page.locator('.pane-zoom')).toHaveText('100%');
});

test('unbind turns off a default, and bind explains mistakes', async ({ page }) => {
  await run(page, 'unbind j');
  await page.locator('.pane-body').click();
  await page.keyboard.press('j');
  await expect(page.locator('.pane-pos')).toHaveText('p. 1 · 1/6');

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('bind mod+shift+y nonsense');
  await page.keyboard.press('Enter');
  await expect(page.locator('.palette-status')).toHaveText('Unknown command "nonsense"');
});
