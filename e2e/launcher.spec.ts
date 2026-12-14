import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

test('launcher lists tools, filters, and opens with the keyboard', async ({ page }) => {
  await page.goto('./');
  const items = page.getByRole('option');
  await expect(page.getByRole('option', { name: /^PDF Viewer/ })).toBeVisible();

  await page.getByRole('searchbox').fill('zzzz');
  await expect(page.getByText('No tools match')).toBeVisible();

  await page.getByRole('searchbox').fill('pdf');
  await expect(items.first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/tools\/pdf-viewer\/$/);
  await expect(page.getByRole('heading', { name: 'PDF Viewer' })).toBeVisible();
});

test('works offline after the first visit', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // let the SW take control
  await context.setOffline(true);
  await page.goto('./tools/pdf-viewer/');
  await expect(page.getByRole('heading', { name: 'Open a PDF' })).toBeVisible();
  // JS, CSS and the pdf.js worker must all come from the cache for this to render.
  await page.locator('#file-input').setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: makePdf(2) });
  await expect(page.locator('.pane .page canvas').first()).toBeVisible();
});
