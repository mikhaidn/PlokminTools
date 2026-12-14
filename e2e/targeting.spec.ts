import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

async function run(page: Page, line: string) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill(line);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.goto('./tools/pdf-viewer/');
  await page.locator('#file-input').setInputFiles({ name: 't.pdf', mimeType: 'application/pdf', buffer: makePdf(10) });
  await expect(page.locator('.pane')).toHaveCount(1);
  await run(page, 'pop 4-8');
  await expect(page.locator('.pane')).toHaveCount(2);
});

test('@2 zoom changes pane 2 only; panes show their numbers', async ({ page }) => {
  const panes = page.locator('.pane');
  await expect(panes.nth(0).locator('.pane-num')).toHaveText('1');
  await expect(panes.nth(1).locator('.pane-num')).toHaveText('2');
  await run(page, 'focus 1');
  await run(page, '@2 zoom 150%');
  await expect(panes.nth(1).locator('.pane-zoom')).toHaveText('150%');
  await expect(panes.nth(0).locator('.pane-zoom')).toHaveText('100%');
  await expect(panes.nth(0)).toHaveClass(/is-active/);
});

test('the palette says where a command will go, and remembers lines', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+k');
  const input = page.getByLabel('Command', { exact: true });
  const status = page.locator('.palette-status');
  await expect(status).toContainText('→ pane 2 · t.pdf · p. 4');
  await input.fill('@1 ');
  await expect(status).toContainText('→ pane 1 · t.pdf · p. 1');
  await input.fill('@9 zoom in');
  await expect(status).toContainText('No pane 9');
  await input.fill('@1 goto 3');
  await page.keyboard.press('Enter');
  await expect(page.locator('.pane').nth(0).locator('.pane-pos')).toHaveText('p. 3 · 3/10');

  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.press('ArrowUp');
  await expect(input).toHaveValue('@1 goto 3');
  await page.keyboard.press('ArrowDown');
  await expect(input).toHaveValue('');
});

test('j/k step through rows; [ and ] switch panes', async ({ page }) => {
  const panes = page.locator('.pane');
  await page.locator('.pane-body').nth(1).click();
  await page.keyboard.press('j');
  await page.keyboard.press('j');
  await expect(panes.nth(1).locator('.pane-pos')).toHaveText('p. 6 · 3/5');
  await page.keyboard.press('k');
  await expect(panes.nth(1).locator('.pane-pos')).toHaveText('p. 5 · 2/5');
  await page.keyboard.press('[');
  await expect(panes.nth(0)).toHaveClass(/is-active/);
  await page.keyboard.press(']');
  await expect(panes.nth(1)).toHaveClass(/is-active/);
});
