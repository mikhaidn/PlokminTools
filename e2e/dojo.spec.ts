import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const editor = (page: Page) => page.getByLabel('Your code');
const run = (page: Page) => page.getByRole('button', { name: /Run the checks/ }).click();
const check = (page: Page, name: string) => page.locator('.check').filter({ hasText: name });

test('open a challenge, run it, and see the order of events that broke it', async ({ page }) => {
  await page.goto('./tools/dojo/');
  await expect(page.locator('#score')).toHaveText('0 of 16');
  await page.getByRole('link', { name: /Five tickets for two seats/ }).click();
  await expect(page.getByRole('heading', { name: 'Five tickets for two seats' })).toBeVisible();

  await run(page);
  await expect(check(page, 'One buyer gets one seat').getByLabel('Passed')).toBeVisible();
  const broken = check(page, 'Two seats, five buyers');
  await expect(broken.getByLabel('Failed')).toBeVisible();
  await expect(broken).toContainText("all heard 'sold'");
  // The trace: everyone read the same number before anyone wrote.
  await expect(broken.locator('.trace-row').first()).toContainText('db.get shows/friday → { left: 2 }');
  await expect(page.getByRole('status')).toHaveText('3 of 4 checks pass.');
  await expect(page.getByRole('link', { name: /Five tickets/ })).toContainText('Started');
});

test('your code stays, hints come one at a time, and starting over can be undone', async ({ page }) => {
  await page.goto('./tools/dojo/#queue');
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('function createQueue(room) {\nconst mine = 1;\n}');
  await expect(editor(page)).toHaveValue('function createQueue(room) {\n  const mine = 1;\n}');

  await page.getByRole('button', { name: /Give me a hint/ }).click();
  await expect(page.locator('.hint-list li')).toHaveCount(1);
  await page.reload();
  await expect(editor(page)).toHaveValue(/const mine/);
  await expect(page.locator('.hint-list li')).toHaveCount(1);

  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(editor(page)).not.toHaveValue(/const mine/);
  await page.getByRole('button', { name: 'Bring back my code' }).click();
  await expect(editor(page)).toHaveValue(/const mine/);
});

test('points at the line of a mistake, and stops a loop that never ends', async ({ page }) => {
  test.setTimeout(40_000);
  await page.goto('./tools/dojo/#queue');
  await editor(page).fill('function createQueue(room) {\n  const a = [;\n}');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(page.locator('.check')).toContainText('can’t be read');
  await page.getByRole('button', { name: 'Line 2' }).click();
  expect(await editor(page).evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('  const a = [;');

  await editor(page).fill('function createQueue(room) {\n  while (true) {}\n}');
  await run(page);
  await expect(page.locator('.check')).toContainText('never stopped', { timeout: 15_000 });
  await editor(page).fill('function createQueue(room) {\n  return room.no.such;\n}');
  await run(page);
  await expect(page.locator('.check').first()).toContainText('TypeError');
});

test('code in the box can’t reach the network, the page or this site’s storage', async ({ page }) => {
  await page.goto('./tools/dojo/#queue');
  await editor(page).fill(`function createQueue(room) {
  const names = ['fetch', 'XMLHttpRequest', 'WebSocket', 'indexedDB', 'caches', 'importScripts', 'localStorage', 'document'];
  console.log('reaches [' + names.filter((n) => { try { return globalThis[n]; } catch { return false; } }) + '] from ' + self.origin);
}`);
  await run(page);
  await expect(page.locator('.trace').first()).toContainText('reaches [] from null');
});

test('opens challenges from the palette, and works offline', async ({ page, context }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // let the SW take control
  await context.setOffline(true);
  await page.goto('./tools/dojo/');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill('challenge twice');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Charged twice' })).toBeVisible();
  await run(page);
  await expect(check(page, 'One answer gets lost')).toContainText('charged 2 times');
});

test('on a phone, the comments wrap, and the cursor stays on the right line', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./tools/dojo/#tickets');
  await expect(editor(page)).toHaveValue(/^\/\/ What runs when someone presses Buy/);
  expect(await page.locator('.code').evaluate((el) => el.scrollWidth - el.clientWidth), 'nothing to scroll sideways').toBe(0);
  // The text box and the coloured text under it break lines in the same places.
  const [box, text] = await editor(page).evaluate((el: HTMLTextAreaElement) => {
    const text = el.parentElement!.querySelector('.code-colours')!.scrollHeight;
    el.style.height = '0';
    return [el.scrollHeight, text];
  });
  expect(box).toBe(text);
});
