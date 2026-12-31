import type { Page } from '@playwright/test';
import { tools } from '../src/tools.ts';
import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

/**
 * Every control runs a command (data-cmd), so everything you can click you can also type in
 * ⌘K, put in a note, or send from another window. Allowed without one: the palette button,
 * submit buttons of a form that has data-cmd, controls inside the palette itself, and listbox
 * options (page thumbnails), whose click/shift-click selection is a gesture; `select` is its command.
 */
async function controlsWithoutCommand(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, [role=button], select')]
      .filter((el) => !el.dataset.cmd && !el.closest('dialog') && !el.matches('[data-palette-open], [role=option]') && !el.closest('form[data-cmd]'))
      .map((el) => el.outerHTML.slice(0, 120)),
  );
}

/** Puts a tool in a state where its controls exist (e.g. a document open). */
const setup: Record<string, (page: Page) => Promise<void>> = {
  'pdf-viewer': async (page) => {
    await page.locator('#file-input').setInputFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: makePdf(4) });
    await page.locator('#file-input').setInputFiles({ name: 'b.pdf', mimeType: 'application/pdf', buffer: makePdf(3) });
    await expect(page.locator('.pane')).toHaveCount(2);
  },
};

for (const tool of tools.filter((t) => t.status !== 'planned' && !t.retired)) {
  test(`every control on ${tool.slug} runs a command`, async ({ page }) => {
    // FreeCell frames a page of another site, which isn't in the test build.
    await page.route('**/TheParlor/**', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
    await page.goto(`./tools/${tool.slug}/`);
    expect(await controlsWithoutCommand(page)).toEqual([]);
    await setup[tool.slug]?.(page);
    expect(await controlsWithoutCommand(page)).toEqual([]);
  });
}

test('pane buttons act on their own pane, not the active one', async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
  await setup['pdf-viewer']!(page);
  const [first, second] = [page.locator('.pane').nth(0), page.locator('.pane').nth(1)];
  await expect(second).toHaveClass(/is-active/);
  await first.getByRole('button', { name: 'Zoom in' }).click();
  await expect(first.locator('.pane-zoom')).toHaveText('110%');
  await expect(second.locator('.pane-zoom')).toHaveText('100%');
  await first.getByRole('button', { name: 'Pages per row' }).click();
  await expect(first.getByRole('button', { name: 'Pages per row' })).toHaveText('▦ 2');
  await first.getByRole('button', { name: 'Close pane' }).click();
  await expect(page.locator('.pane')).toHaveCount(1);
  await expect(page.locator('.pane .pane-title')).toContainText('b.pdf');
});

test('shortcuts come from the keymap and show in the palette', async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
  await page.locator('#file-input').setInputFiles({ name: 'k.pdf', mimeType: 'application/pdf', buffer: makePdf(5) });
  await expect(page.locator('.pane')).toHaveCount(1);
  await page.locator('.pane-body').click();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.locator('#sel-count')).toHaveText('5 pages selected');
  await page.keyboard.press('Escape');
  await expect(page.locator('#sel-count')).toHaveText('No pages selected');

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('pop');
  await expect(page.getByRole('option').filter({ hasText: 'Open selection' }).locator('kbd')).toHaveText('↵');
});

test('⌘O on the home page opens a PDF in the viewer', async ({ page }) => {
  await page.goto('./');
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+o');
  await (await chooser).setFiles({ name: 'from-home.pdf', mimeType: 'application/pdf', buffer: makePdf(3) });
  await expect(page).toHaveURL(/\/tools\/pdf-viewer\/$/);
  await expect(page.locator('.pane .pane-title')).toContainText('from-home.pdf');
  await expect(page.locator('.pane .pane-title')).toContainText('All 3 pages');
});

test('`open` from the palette works on pages without a viewer', async ({ page }) => {
  await page.goto('./design/');
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('open');
  await page.keyboard.press('Enter');
  await (await chooser).setFiles({ name: 'from-design.pdf', mimeType: 'application/pdf', buffer: makePdf(2) });
  await expect(page.locator('.pane .pane-title')).toContainText('from-design.pdf');
});
