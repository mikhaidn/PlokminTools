import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

const exec = (page: Page, line: string) => page.evaluate((l) => (window as any).__pdfViewer.palette.exec(l), line);
/** Card saves are debounced. */
const settle = (page: Page) => page.waitForTimeout(700);

async function openViewer(page: Page, name = 'thesis.pdf', pages = 10) {
  await page.goto('./tools/pdf-viewer/');
  await page.locator('#file-input').setInputFiles({ name, mimeType: 'application/pdf', buffer: makePdf(pages) });
  await expect(page.locator('.pane')).toHaveCount(1);
}
const margin = (page: Page, n: number) => page.getByRole('complementary', { name: `Notes on page ${n}`, exact: true });

test('overlay cards write paragraphs into the PDF’s buffer, in page order', async ({ page, context }) => {
  await openViewer(page);
  await expect(margin(page, 1)).toBeHidden();
  await page.locator('.pane-body').click();
  await page.keyboard.press('m');
  await expect(page.locator('.pane')).toHaveClass(/is-overlay/);
  await expect(margin(page, 1)).toBeVisible();

  // n opens an empty card on the page you're on.
  await page.keyboard.press('n');
  const first = margin(page, 1).getByRole('textbox');
  await expect(first).toBeFocused();
  await first.fill('Opening claim');
  await settle(page);

  // Notes for later pages, out of order: the buffer keeps them in page order.
  await exec(page, 'note p.7 Seven');
  await exec(page, 'note p.4 Four');
  await expect(margin(page, 4).getByRole('textbox')).toHaveValue('Four');
  await expect(page.locator('.thumb[data-notes]')).toHaveCount(3);

  const notes = await context.newPage();
  await notes.goto('./tools/notes/');
  await notes.getByRole('list', { name: 'Buffers' }).getByText('thesis').click();
  const editor = notes.getByRole('textbox', { name: 'Notes' });
  await expect(editor).toHaveValue('Opening claim\n\nFour\n\nSeven\n');
  await expect(notes.locator('.gutter-pin')).toHaveText(['p. 1', 'p. 4', 'p. 7']);

  // Editing a card edits that paragraph; the open notes window follows.
  const four = margin(page, 4).getByRole('textbox');
  await four.fill('Four, revised');
  await settle(page);
  await expect(editor).toHaveValue('Opening claim\n\nFour, revised\n\nSeven\n');

  // And the other way: typing in the notes app updates the card.
  await editor.fill('Opening claim\n\nFour, revised\n\nSeven, from the app\n');
  await settle(notes);
  await expect(margin(page, 7).getByRole('textbox')).toHaveValue('Seven, from the app');

  // Emptying a card deletes its paragraph.
  await four.fill('');
  await four.blur();
  await expect(margin(page, 4).getByRole('textbox')).toHaveCount(0);
  await expect(editor).toHaveValue('Opening claim\n\nSeven, from the app\n');
  await expect(page.locator('.thumb[data-notes]')).toHaveCount(2);
});

test('mode survives a reload, and “+ Note” beside a page adds a card there', async ({ page }) => {
  await openViewer(page, 'mode.pdf', 4);
  await exec(page, 'mode overlay');
  await settle(page);
  await page.reload();
  await expect(page.locator('.pane')).toHaveClass(/is-overlay/);
  await margin(page, 2).getByRole('button', { name: '+ Note' }).click();
  const card = margin(page, 2).getByRole('textbox');
  await expect(card).toBeFocused();
  // An empty card you leave goes away.
  await card.blur();
  await expect(card).toHaveCount(0);
  await exec(page, 'mode pages');
  await expect(margin(page, 2)).toBeHidden();
});

test('skim shows the notes by chapter with pages collapsed; a page takes you back to it', async ({ page }) => {
  await openViewer(page, 'skim.pdf', 12);
  await exec(page, 'note pp.3-8 Chapter 2: Methods');
  await exec(page, 'note p.5 Sample size is small');
  await exec(page, 'note p.10 Conclusion overreaches');
  await page.locator('.pane-body').click();
  await exec(page, 'mode skim');

  const skim = page.getByLabel('Notes on skim.pdf');
  await expect(skim).toBeVisible();
  await expect(page.locator('.pane-body')).toBeHidden();
  await expect(skim.locator('.skim-gap, .skim-range, .skim-thumb-btn')).toHaveText(['pp. 1–2 · no notes', 'pp. 3–8', 'p. 4 · no notes', '5', 'pp. 6–9 · no notes', '10', 'pp. 11–12 · no notes']);
  await expect(skim.locator('.is-chapter textarea')).toHaveValue('Chapter 2: Methods');

  // Cards stay editable in Skim.
  const card = skim.getByRole('textbox', { name: 'Note on page 10' });
  await card.fill('Conclusion overreaches (see p. 4)');
  await settle(page);

  // Clicking a page opens it, notes beside it.
  await skim.getByRole('button', { name: 'Open page 10' }).click();
  await expect(skim).toBeHidden();
  await expect(page.locator('.pane')).toHaveClass(/is-overlay/);
  await expect(page.locator('.pane-pos')).toContainText('p. 10');
  await expect(margin(page, 10).getByRole('textbox')).toHaveValue('Conclusion overreaches (see p. 4)');
});
