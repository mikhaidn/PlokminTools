import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { knowLag, putMannequins, tell } from './mannequin.ts';

const PAGE = './tools/windfall/';

// As in kendo.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const stage = (page: Page) => page.locator('.stage');
const score = async (page: Page, player = 1) => Number(await page.locator(`#score-${player} b`).innerText());

/** Back and forth across a box until the score is what it should be. */
async function swipeUntil(on: Page, box: { x: number; y: number; width: number; height: number }, done: () => Promise<boolean>): Promise<void> {
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
  await on.mouse.move(...at(0.1, 0.5));
  await on.mouse.down();
  for (let i = 0; !(await done()); i++) await on.mouse.move(...at(i % 2 ? 0.1 : 0.9, [0.35, 0.5, 0.65][i % 3]!), { steps: 8 });
  await on.mouse.up();
}

async function openBlade(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:windfall:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#blade=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#pad')).toHaveClass(/is-on/, { timeout: 15_000 });
  return phone;
}

test('the mouse cuts fruit when there is no camera', async ({ page }) => {
  await page.goto(PAGE);
  await page.locator('#by').selectOption('fingers');
  await page.locator('#seconds').selectOption('30');
  await page.locator('#start').click();
  await expect(stage(page)).toHaveAttribute('data-phase', 'playing', { timeout: 10_000 });
  await swipeUntil(page, (await page.locator('#orchard').boundingBox())!, async () => (await score(page)) >= 3);
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('two phones swipe on a sheet each', async ({ page, context }) => {
  await page.goto(PAGE);
  await page.locator('#by').selectOption('fingers');
  const ana = await openBlade(page, context, 'Ana');
  const ben = await openBlade(page, context, 'Ben');
  await expect(page.locator('#phone-state')).toHaveText('2 phones connected');
  await page.locator('#start').click();
  await expect(stage(page)).toHaveAttribute('data-phase', 'playing', { timeout: 10_000 });
  await expect(page.locator('#score-2')).toContainText('Ben');
  await swipeUntil(ben, (await ben.locator('#pad').boundingBox())!, async () => (await score(page, 2)) >= 3);
  expect(await score(page, 1)).toBe(0);
  await expect(ana.locator('#pad-title')).toHaveText('0 points');
});

test('the camera check measures the lag, and then hands cut the fruit', async ({ page }) => {
  test.setTimeout(120_000);
  await putMannequins(page, [{ x: 0.5, size: 0.3, doing: 'clap' }], { clapsLate: 200 });
  await page.goto(PAGE);
  await page.locator('#seconds').selectOption('30');
  await page.locator('#start').click();
  const check = page.locator('.camera-check');
  await expect(check).toHaveAttribute('data-step', 'clap', { timeout: 60_000 });
  await expect(check).toHaveAttribute('data-step', 'verdict', { timeout: 30_000 });
  await expect(check).toContainText('The light is good');
  // A slow computer gets another verdict, but it is always this far behind.
  const lag = () => page.evaluate(() => (JSON.parse(localStorage.getItem('plokmin:camera-lag') ?? 'null') as { ms: number } | null)?.ms ?? null);
  // A very busy one misses too many claps to tell. It says so, and they clap again.
  for (let i = 0; i < 2 && (await lag()) === null; i++) {
    await expect(check).toContainText('The claps didn’t agree');
    await check.getByRole('button', { name: 'Check again' }).click();
    await expect(check).toHaveAttribute('data-step', 'clap', { timeout: 30_000 });
    await expect(check).toHaveAttribute('data-step', 'verdict', { timeout: 30_000 });
  }
  const ms = await lag();
  expect(ms).toBeGreaterThan(120);
  expect(ms).toBeLessThan(290);
  await tell(page, 'swing');
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-phase', 'playing', { timeout: 15_000 });
  await expect.poll(() => score(page), { timeout: 25_000 }).toBeGreaterThan(3);

  // Both hands up is the start button from across the room.
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
  await tell(page, 'up');
  await expect(check).toBeVisible({ timeout: 15_000 });
});

test('two people who stand close together in a small room can both play', async ({ page }) => {
  test.setTimeout(120_000);
  // About half a metre apart, and too close to the camera for an outline that would wait somewhere else.
  await putMannequins(page, [{ x: 0.37, size: 0.38, doing: 'stand' }, { x: 0.63, size: 0.38, doing: 'stand' }]);
  await knowLag(page);
  await page.goto(PAGE);
  await page.locator('#players').selectOption('2');
  await page.locator('#start').click();
  const check = page.locator('.camera-check');
  await expect(check.locator('.check-person.is-in')).toHaveCount(2, { timeout: 60_000 });
  await expect(check).toHaveAttribute('data-step', 'verdict', { timeout: 30_000 });
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-phase', 'playing', { timeout: 15_000 });
  await tell(page, 'swing');
  await expect.poll(() => score(page), { timeout: 25_000 }).toBeGreaterThan(1);
  await expect.poll(() => score(page, 2), { timeout: 25_000 }).toBeGreaterThan(1);
});

test('a dark room gets a fix instead of a game', async ({ page }) => {
  test.setTimeout(90_000);
  await putMannequins(page, [{ x: 0.5, size: 0.3, doing: 'clap' }], { light: 0.12 });
  await page.goto(PAGE);
  await page.locator('#start').click();
  const check = page.locator('.camera-check');
  await expect(check).toContainText(/light/i, { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(check).toBeHidden();
  await expect(page.locator('#panel')).toBeVisible();
});

test('without a camera it says so, and what to do instead', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotFoundError'));
  });
  await page.goto(PAGE);
  await page.locator('#start').click();
  await expect(page.locator('.toast', { hasText: 'There is no camera here' })).toBeVisible();
  await expect(page.locator('#panel')).toBeVisible();
});

test('in the lobby, phones take over when the camera won’t', async ({ page, context }) => {
  test.setTimeout(90_000);
  await context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError'));
  });
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto('./join/');
  await phone.getByLabel('Letters on the big screen').fill(code);
  await phone.getByLabel('Your name').fill('Ana');
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Bare Hands' }).click();
  await phone.getByRole('button', { name: 'Windfall', exact: true }).click();
  await phone.getByRole('button', { name: 'Start Windfall' }).click();
  const tv = page.frameLocator('#frame iframe');
  await expect(tv.locator('.stage')).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await expect(tv.locator('.toast')).toContainText('Your phones are the blades instead');
  const pad = phone.frameLocator('#frame iframe').locator('#pad');
  await expect(pad).toHaveAttribute('data-swipe', '');
  await swipeUntil(phone, (await pad.boundingBox())!, async () => Number(await tv.locator('#score-1 b').innerText()) >= 2);
});
