import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

async function openFixture(page: Page, name = 'sample.pdf', pages = 6) {
  await page.locator('#file-input').setInputFiles({ name, mimeType: 'application/pdf', buffer: makePdf(pages, { landscapeEvery: 3 }) });
}

test.beforeEach(async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
});

test('opens a PDF and renders pages and thumbnails', async ({ page }) => {
  await openFixture(page);
  await expect(page.locator('.thumb')).toHaveCount(6);
  const pane = page.locator('.pane');
  await expect(pane).toHaveCount(1);
  await expect(pane.locator('.pane-title')).toContainText('All 6 pages');
  await expect(pane.locator('.page').first().locator('canvas')).toBeVisible();
  await expect(page.locator('.thumb').first().locator('canvas')).toBeVisible();
});

test('cmd/ctrl + shift multi-select opens pages in a split pane', async ({ page }) => {
  await openFixture(page);
  const thumb = (n: number) => page.locator(`.thumb[data-page="${n}"]`);

  await thumb(1).click();
  await thumb(3).click({ modifiers: ['ControlOrMeta'] });
  await thumb(5).click({ modifiers: ['ControlOrMeta', 'Shift'] });
  await expect(page.locator('#sel-count')).toHaveText('4 pages selected');
  await expect(page.locator('.thumb[aria-selected="true"]')).toHaveCount(4);

  await page.keyboard.press('Enter');
  const panes = page.locator('.pane');
  await expect(panes).toHaveCount(2);
  await expect(panes.nth(1).locator('.pane-title')).toContainText('Pages 1, 3–5');
  await expect(panes.nth(1).locator('.page')).toHaveCount(4);
  await expect(panes.nth(1)).toHaveClass(/is-active/);

  // Escape clears; select-all selects every page.
  await page.keyboard.press('Escape');
  await expect(page.locator('#sel-count')).toHaveText('No pages selected');
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.locator('#sel-count')).toHaveText('6 pages selected');
});

test('page-range input, layout toggle and closing panes', async ({ page }) => {
  await openFixture(page);
  await page.getByLabel('Pages to open').fill('2-3, 6');
  await page.getByLabel('Pages to open').press('Enter');
  await expect(page.locator('.pane').nth(1).locator('.pane-title')).toContainText('Pages 2–3, 6');

  await page.locator('#layout-toggle').click();
  await expect(page.locator('#panes')).toHaveAttribute('data-layout', 'rows');

  await page.locator('.pane').nth(1).getByRole('button', { name: 'Close pane' }).click();
  await page.locator('.pane').first().getByRole('button', { name: 'Close pane' }).click();
  await expect(page.locator('.pane')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
  await expect(page.locator('.sidebar')).toBeHidden();
});

test('compares two documents side by side', async ({ page }) => {
  await openFixture(page, 'a.pdf', 3);
  await openFixture(page, 'b.pdf', 4);
  await expect(page.locator('.pane')).toHaveCount(2);
  await expect(page.locator('#doc-select')).toBeVisible();
  await expect(page.locator('.thumb')).toHaveCount(4); // newest doc is active
  await page.locator('.pane').first().click();
  await expect(page.locator('.thumb')).toHaveCount(3); // focusing a pane switches the sidebar
});

test('zoom controls', async ({ page }) => {
  await openFixture(page);
  const pane = page.locator('.pane').first();
  await pane.getByRole('button', { name: 'Zoom in' }).click();
  await expect(pane.locator('.pane-zoom')).toHaveText('110%');
  await pane.getByRole('button', { name: 'Reset zoom to fit width' }).click();
  await expect(pane.locator('.pane-zoom')).toHaveText('100%');
});
