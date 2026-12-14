import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

async function open(page: Page, name = 'report.pdf', pages = 6) {
  await page.locator('#file-input').setInputFiles({ name, mimeType: 'application/pdf', buffer: makePdf(pages) });
}
async function run(page: Page, line: string) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill(line);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
}
/** Saves are debounced; wait until the stored session reflects the UI. */
async function settle(page: Page) {
  await page.waitForTimeout(700);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
});

test('reload restores panes, zoom, pages per row, grid and scroll position', async ({ page }) => {
  await open(page, 'report.pdf', 12);
  await expect(page.locator('.pane')).toHaveCount(1);
  await run(page, 'goto 5');
  await run(page, 'pop 2-3');
  await run(page, 'zoom 150%');
  await run(page, 'page-cols 2');
  await run(page, 'set-col 1');
  await settle(page);

  await page.reload();
  const panes = page.locator('.pane');
  await expect(panes).toHaveCount(2);
  await expect(page.locator('#grid-cols')).toHaveValue('1');
  await expect(panes.nth(1).locator('.pane-title')).toContainText('Pages 2–3');
  await expect(panes.nth(1).locator('.pane-zoom')).toHaveText('150%');
  await expect(panes.nth(1).getByRole('button', { name: 'Pages per row' })).toHaveText('▦ 2');
  await expect(panes.nth(1)).toHaveClass(/is-active/);
  await expect(panes.nth(0).locator('.pane-pos')).toContainText('p. 5');
  await expect(page.getByRole('status').filter({ hasText: 'Restored 2 panes' })).toBeVisible();
});

test('new-session clears panes; recent files reopen with one click', async ({ page }) => {
  await open(page, 'alpha.pdf', 3);
  await expect(page.locator('.pane')).toHaveCount(1);
  await run(page, 'new-session');
  await expect(page.locator('.pane')).toHaveCount(0);
  await settle(page);

  await page.reload();
  await expect(page.locator('.pane')).toHaveCount(0);
  const recent = page.getByRole('list', { name: 'Recent files' });
  await expect(recent).toContainText('alpha.pdf');
  await expect(recent).toContainText('3 pages');
  await recent.getByText('alpha.pdf').click();
  await expect(page.locator('.pane .pane-title')).toContainText('All 3 pages');

  await run(page, 'new-session');
  await run(page, 'clear-recent');
  await expect(recent).toBeHidden();
});

test('opening the same file twice shares one document', async ({ page }) => {
  await open(page, 'same.pdf', 4);
  await open(page, 'same-copy.pdf', 4); // identical bytes, different name
  await expect(page.locator('.pane')).toHaveCount(2);
  await expect(page.locator('#doc-select')).toBeHidden();
  expect(await page.evaluate(() => (window as any).__pdfViewer.state.docs.length)).toBe(1);
});
