import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/kendo/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

type Aim = [up: number, right: number];

/** Moves the phone from one direction to another as its sensors would report it. Degrees above level, and right of the screen. */
async function point(phone: Page, from: Aim, to: Aim, ms: number): Promise<void> {
  await phone.evaluate(
    async ([[up0, right0], [up1, right1], ms]) => {
      const start = performance.now();
      const turn = Math.hypot(up1 - up0, right1 - right0);
      let last = start;
      let before = 0;
      while (last - start < ms + 60) {
        await new Promise((r) => setTimeout(r, 10));
        const now = performance.now();
        const x = Math.min(1, (now - start) / ms);
        const k = x * x * (3 - 2 * x);
        const rate = (turn * (k - before) * 1000) / (now - last);
        before = k;
        last = now;
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: (360 - (right0 + (right1 - right0) * k)) % 360, beta: up0 + (up1 - up0) * k, gamma: 0 }));
        window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: rate, beta: 0, gamma: 0 }, interval: 16 }));
      }
    },
    [from, to, ms] as const,
  );
}
const AHEAD: Aim = [15, 0];
const cutDown = (phone: Page) => point(phone, [100, 0], [-10, 0], 180);

async function pickUpSword(page: Page, context: BrowserContext, player: number): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:kendo:room'));
  const phone = await context.newPage();
  await phone.goto(`${page.url()}#sword=${secret}`);
  await expect(phone.locator('#phone-link')).toContainText(`as player ${player}`, { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the sword' }).click();
  await point(phone, AHEAD, AHEAD, 60);
  await phone.getByRole('button', { name: 'It’s pointing at the screen' }).click();
  return phone;
}

test('two phones fight a duel at the same time', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { name: 'Two swords, one screen' })).toBeVisible();
  const one = await pickUpSword(page, context, 1);
  const two = await pickUpSword(page, context, 2);
  await expect(page.locator('#phone-state')).toHaveText('Two phones connected');
  await two.getByRole('button', { name: 'Start' }).click();
  await page.bringToFront();
  const call = page.locator('#call-title');
  await expect(call).toHaveText('Begin!', { timeout: 10_000 });

  // Both cut at once.
  await Promise.all([cutDown(one), cutDown(two)]);
  await expect(call).toHaveText('Clash');
  await expect(page.locator('#call-detail')).toHaveText(/ms apart|together/);
  await expect(call).toBeHidden();

  // Player 2 holds the sword level overhead, and player 1 cuts straight into it.
  await point(two, AHEAD, [5, -85], 300);
  await cutDown(one);
  await expect(call).toHaveText('Blocked');
  await expect(page.locator('#call-detail')).toHaveText('Player 2 can strike back');

  // From there player 2 swings across.
  await point(two, [5, -85], [5, 50], 180);
  await expect(call).toHaveText('Player 2 scores');
  await expect(two.locator('#phone-title')).toHaveText('Your point');
  await expect(one.locator('#phone-title')).toHaveText('Their point');
  await expect(page.locator('#score-2')).toContainText('●○');
});

test('a phone without motion cuts by swiping, and guards with a resting finger', async ({ page, context }) => {
  await page.goto(PAGE);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(`${page.url()}#sword=${await page.evaluate(() => sessionStorage.getItem('plokmin:kendo:room'))}`);
  await expect(phone.locator('#phone-link')).toContainText('as player 1', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the sword' }).click();
  await expect(phone.locator('#phone-detail')).toContainText('Motion access is off', { timeout: 5000 });
  await phone.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#call-title')).toHaveText('Begin!', { timeout: 10_000 });

  // The keyboard plays whoever has no phone, so player 2 here.
  await phone.mouse.move(200, 150);
  await phone.mouse.down();
  await phone.waitForTimeout(250);
  await page.bringToFront();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#call-title')).toHaveText('Blocked');
  await phone.mouse.up();
  await phone.mouse.move(300, 400);
  await phone.mouse.down();
  await phone.mouse.move(80, 410, { steps: 6 });
  await phone.mouse.up();
  await expect(page.locator('#call-title')).toHaveText('Player 1 scores');
  await expect(page.locator('#call-detail')).toHaveText('A cut across the body');
});

test('quick cuts time a reaction, and the choice of game is remembered', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Quick cuts' }).click();
  await expect(page.getByRole('heading', { name: 'Cut on sight' })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#panel')).toBeHidden();
  await page.keyboard.press('ArrowDown'); // nothing there yet
  await expect(page.locator('#call-title')).toHaveText('Too early');
  await expect(page.locator('.stage')).toHaveAttribute('data-phase', 'target', { timeout: 10_000 });
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#call-title')).toHaveText(/^\d+ ms$|^Wrong way$/);
  await expect(page.locator('#score-1')).toContainText('2/10');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Cut on sight' })).toBeVisible();
});

test('sparring: Sensei strikes someone who does nothing', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Sparring' }).click();
  await page.getByLabel('Level').selectOption('fierce');
  await page.keyboard.press('Enter');
  await expect(page.locator('#call-title')).toHaveText('Sensei scores', { timeout: 15_000 });
});
