import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

async function open(page: Page, name: string, pages: number) {
  await page.locator('#file-input').setInputFiles({ name, mimeType: 'application/pdf', buffer: makePdf(pages) });
}
async function run(page: Page, line: string) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill(line);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
}
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

test.beforeEach(async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
});

test('save a view, leave it, and open it again from the palette or the empty state', async ({ page }) => {
  await open(page, 'book.pdf', 20);
  await expect(page.locator('.pane-pos')).toHaveText('p. 1 · 1/20');
  await run(page, 'pop 9-12');
  await run(page, 'page-cols 2');
  await run(page, 'save-view Chapter 3');
  await expect(toast(page, 'Saved view “Chapter 3”')).toBeVisible();
  await expect(page.locator('#view-name')).toHaveText('Chapter 3');

  await run(page, 'new-session');
  await expect(page.locator('.pane')).toHaveCount(0);
  await expect(page.locator('#view-name')).toBeHidden();
  const views = page.getByRole('list', { name: 'Saved views' });
  await expect(views).toContainText('Chapter 3');
  await expect(views).toContainText('book.pdf · 2 panes');

  await views.getByText('Chapter 3').click();
  const panes = page.locator('.pane');
  await expect(panes).toHaveCount(2);
  await expect(panes.nth(1).locator('.pane-title')).toContainText('Pages 9–12');
  await expect(panes.nth(1).getByRole('button', { name: 'Pages per row' })).toHaveText('▦ 2');
  await expect(page.locator('#view-name')).toHaveText('Chapter 3');

  // The name survives a reload, and update-view saves changes.
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator('#view-name')).toHaveText('Chapter 3');
  await expect(panes).toHaveCount(2);
  await run(page, 'close');
  await run(page, 'update-view');
  await expect(toast(page, 'Updated view “Chapter 3”')).toBeVisible();
  await run(page, 'new-session');
  await run(page, 'open-view chap');
  await expect(page.locator('.pane')).toHaveCount(1);
});

test('back returns to the session you left', async ({ page }) => {
  await open(page, 'first.pdf', 6);
  await expect(page.locator('.pane')).toHaveCount(1);
  await run(page, 'goto 4');
  await run(page, 'new-session');
  await expect(page.getByRole('list', { name: 'Earlier sessions' })).toContainText('first.pdf · p. 4');

  await open(page, 'second.pdf', 3);
  await expect(page.locator('.pane .pane-title')).toContainText('second.pdf');
  await run(page, 'back');
  await expect(page.locator('.pane .pane-title')).toContainText('first.pdf');
  await expect(page.locator('.pane-pos')).toHaveText('p. 4 · 4/6');
  // …and the one you left is now first in line to go back to.
  await run(page, 'back');
  await expect(page.locator('.pane .pane-title')).toContainText('second.pdf');
});

test('view commands explain bad input', async ({ page }) => {
  await open(page, 'x.pdf', 2);
  await expect(page.locator('.pane')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('open-view nope');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toContainText('No saved views yet');
});
