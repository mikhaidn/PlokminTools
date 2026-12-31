import type { Page } from '@playwright/test';
import { newClimb } from '../tools/meltdown/climb.ts';
import { fresh } from '../tools/meltdown/progress.ts';
import { standing } from '../tools/meltdown/swing.ts';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/meltdown/';
const height = async (page: Page) => parseInt((await page.locator('#height').textContent()) ?? '', 10);
/** Puts him somewhere, as if he had climbed there. */
const placed = (page: Page, x: number, y: number, up: number) =>
  page.addInitScript(
    (text) => localStorage.getItem('plokmin:meltdown') ?? localStorage.setItem('plokmin:meltdown', text),
    JSON.stringify({ ...fresh(), climb: { ...newClimb(), s: standing(x, y), rest: up, best: up, ticks: 1200 } }),
  );

test('the hammer follows the mouse, and pushing down throws him up', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.getByRole('group', { name: 'How to swing' })).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel')).toBeHidden();
  const box = (await page.locator('#mountain').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.6];
  await expect(async () => {
    await page.mouse.move(x, y - 20);
    await page.waitForTimeout(300);
    await page.mouse.move(x + 5, box.y + box.height - 5);
    await expect.poll(() => height(page), { timeout: 700, intervals: [30] }).toBeGreaterThan(0);
  }).toPass();
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('a fall is reported, and leaving in the middle of one doesn’t help', async ({ page }) => {
  await placed(page, -2, 12, 11);
  await page.goto(PAGE);
  await expect(page.locator('#panel-title')).toHaveText('11 m up');
  await page.getByRole('button', { name: 'Keep climbing' }).click();
  await expect.poll(() => height(page), { intervals: [20] }).toBeLessThan(10);
  await page.reload();
  await expect(page.locator('#panel-title')).not.toHaveText('11 m up');
  await page.getByRole('button', { name: 'Keep climbing' }).click();
  await expect(page.locator('#call-title')).toHaveText('11 m down');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel-title')).toHaveText('Back in the meadow');
  await expect(page.locator('#panel-text')).toContainText('1 fall');
  await page.getByRole('button', { name: 'Start over' }).click();
  await page.getByRole('button', { name: 'Yes, back to the meadow' }).click();
  await expect(page.locator('#panel-title')).toHaveText('Spring has come to the meadow');
});

test('standing at the top is the end of it', async ({ page }) => {
  await placed(page, 11, 28.9, 24);
  await page.goto(PAGE);
  await page.keyboard.press('Enter');
  await expect(page.locator('#call-title')).toHaveText('Cold at last');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel-text')).toContainText('All the way up in 0:1');
  await page.getByRole('button', { name: 'Climb it again' }).click();
  await expect.poll(() => height(page)).toBe(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test('dragging anywhere swings the hammer', async ({ page }) => {
    await page.goto(PAGE);
    await page.getByRole('button', { name: 'Climb' }).tap();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    // Far away from him, at the bottom of the screen.
    await expect(async () => {
      await touch('touchStart', 60, 450);
      for (let y = 450; y <= 640; y += 38) await touch('touchMove', 60, y);
      await expect.poll(() => height(page), { timeout: 700, intervals: [30] }).toBeGreaterThan(0);
      await touch('touchEnd', 0, 0);
      await touch('touchStart', 60, 600);
      for (let y = 600; y >= 450; y -= 38) await touch('touchMove', 60, y);
      await touch('touchEnd', 0, 0);
    }).toPass();
  });

  test('tilting swings it too, from however the phone is held', async ({ page }) => {
    await page.goto(PAGE);
    const hold = (beta: number, gamma = 0) =>
      page.evaluate(([beta, gamma]) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 20, beta, gamma })), [beta, gamma] as const);
    await page.getByText('Tilt', { exact: true }).tap();
    await page.getByRole('button', { name: 'Climb' }).tap();
    await expect(async () => {
      await hold(50);
      await expect(page.getByRole('button', { name: 'Recenter' })).toBeVisible({ timeout: 100 });
    }).toPass();
    await expect(async () => {
      await hold(50);
      await page.waitForTimeout(300);
      // The top edge towards you, so the hammer goes down and he goes up.
      await hold(72);
      await expect.poll(() => height(page), { timeout: 700, intervals: [30] }).toBeGreaterThan(0);
    }).toPass();
    // Held like this from now on: the hammer comes back to the middle, and he stands on the ground.
    await page.getByRole('button', { name: 'Recenter' }).tap();
    await expect.poll(() => height(page)).toBe(0);
  });

  test('without motion it says so, and dragging works', async ({ page }) => {
    await page.addInitScript(() => Object.assign(DeviceOrientationEvent, { requestPermission: async () => 'denied' }));
    await page.goto(PAGE);
    await page.getByText('Tilt', { exact: true }).tap();
    await page.getByRole('button', { name: 'Climb' }).tap();
    await expect(page.locator('.toast')).toContainText('drag instead');
    await expect(page.locator('#panel')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Recenter' })).toBeHidden();
  });
});
