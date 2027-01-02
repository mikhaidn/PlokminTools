import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/night-freight/';
const keep = (page: Page, kept: object) => page.addInitScript((text) => localStorage.setItem('plokmin:night-freight', text), JSON.stringify(kept));

test('she shoots by herself, stops for a pause, and the ground is hard', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator('#panel-title')).toHaveText('The last freight of the night');
  await expect(page.getByRole('radio', { name: /Night mail/ })).toBeChecked();
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel')).toBeHidden();
  await expect(page.locator('#call-title')).toHaveText('Lantern Yard');
  await expect(page.locator('#spare')).toHaveText('3 spare engines');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel-title')).toHaveText('Standing at a signal');
  await page.getByRole('button', { name: 'Keep going' }).click();
  await expect(page.locator('#panel')).toBeHidden();
  await page.mouse.move(5, 5);
  await page.keyboard.down('s');
  await expect(page.locator('#spare')).toHaveText('2 spare engines', { timeout: 15_000 });
  await page.keyboard.up('s');
  await expect(page.locator('#score')).not.toHaveText('0', { timeout: 20_000 });
});

test('the Milk run only bumps, and stops that have been reached stay open', async ({ page }) => {
  await keep(page, { level: 'milk', open: { milk: 3 }, best: { milk: 4200 }, reach: 1 });
  await page.goto(PAGE);
  await expect(page.locator('#panel-text')).toContainText('4,200');
  await expect(page.locator('#stop-list button')).toHaveText(['1. Lantern Yard', '2. The High Orchard', '3. Tidewater']);
  await page.getByText('Red-eye').click();
  await expect(page.locator('#stops')).toBeHidden();
  await page.getByText('Milk run').click();
  await page.getByRole('button', { name: '3. Tidewater' }).click();
  await expect(page.locator('#call-title')).toHaveText('Tidewater');
  await page.keyboard.down('s');
  await page.waitForTimeout(2500);
  await expect(page.locator('#spare')).toHaveText('5 spare engines');
  await page.keyboard.up('s');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  test('a finger anywhere moves her, also below the picture', async ({ page }) => {
    await page.goto(PAGE);
    await page.getByRole('button', { name: 'Set off' }).tap();
    await expect(page.locator('.stage')).toHaveAttribute('data-tall', '');
    await expect(page.getByRole('button', { name: /^Collect parcels/ })).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 380 }] });
    for (let y = 390; y <= 540; y += 30) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y }] });
    await expect(page.locator('#spare')).toHaveText('2 spare engines', { timeout: 15_000 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.getByRole('button', { name: 'Pause' }).tap();
    await expect(page.locator('#panel-title')).toHaveText('Standing at a signal');
  });
});

// As in lobby.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.describe('in the lobby', () => {
  test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));
  const inside = (p: Page) => p.frameLocator('#frame iframe');

  async function enter(page: Page, context: BrowserContext, name: string): Promise<Page> {
    const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    return phone;
  }

  test('two phones steer two engines on one screen', async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.goto('./tools/lobby/');
    await expect(page.locator('#code span')).toHaveCount(4);
    const ana = await enter(page, context, 'Ana');
    const ben = await enter(page, context, 'Ben');
    await ana.bringToFront();
    await ana.locator('.choice', { hasText: 'Night Freight' }).click();
    await ana.getByRole('button', { name: 'Night mail (medium)' }).click();
    await ana.getByRole('button', { name: 'Start Night Freight' }).click();
    await page.bringToFront();
    const racks = inside(page).locator('#racks li');
    await expect(racks).toHaveCount(2, { timeout: 15_000 });
    await expect(racks.first()).toContainText('Ana');
    await expect(inside(page).locator('.panel, .app-header, #open, #hold').filter({ visible: true })).toHaveCount(0);
    await expect(inside(page).locator('#spare')).toHaveText('3 spare engines');
    await expect(inside(ben).locator('#own-spare')).toHaveText('3 spare engines');
    // Ben drags his into the ground.
    await inside(ben).locator('#pad').evaluate((el) => {
      el.setPointerCapture = () => undefined;
      const point = (type: string, y: number) => el.dispatchEvent(new PointerEvent(type, { pointerId: 3, pointerType: 'touch', clientX: 200, clientY: y, bubbles: true }));
      let y = 100;
      point('pointerdown', y);
      setInterval(() => point('pointermove', (y += 8)), 60);
    });
    await expect(inside(page).locator('#spare')).toHaveText(/^[0-2] spare|Last engine/, { timeout: 20_000 });
    await expect(racks.nth(1)).toContainText('Back in', { timeout: 20_000 });
  });
});
