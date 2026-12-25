import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/bowling/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

/** Turns the phone from one height to another, in degrees above level, as its sensors would report it. */
async function turn(phone: Page, from: number, to: number, ms: number): Promise<void> {
  await phone.evaluate(
    async ([from, to, ms]) => {
      const start = performance.now();
      for (let now = start; now - start < ms + 40; now = performance.now()) {
        const x = Math.min(1, (now - start) / ms);
        const up = from + (to - from) * x * x * (3 - 2 * x);
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: up, gamma: 0 }));
        window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: 0, beta: 0, gamma: 0 }, interval: 16 }));
        await new Promise((r) => setTimeout(r, 10));
      }
    },
    [from, to, ms] as const,
  );
}

async function pickUpBall(page: Page, context: BrowserContext, player: number): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:bowling:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#ball=${secret}`);
  await expect(phone.locator('#phone-link')).toContainText(`as player ${player}`, { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the ball' }).click();
  await turn(phone, 10, 10, 80);
  await phone.getByRole('button', { name: 'It’s pointing at the screen' }).click();
  await turn(phone, 10, 10, 80);
  return phone;
}

async function hold(phone: Page): Promise<void> {
  await phone.mouse.move(195, 600);
  await phone.mouse.down();
  await expect(phone.locator('#phone-title')).toHaveText('Swing');
}
async function swing(phone: Page): Promise<void> {
  await turn(phone, 10, -80, 350);
  await turn(phone, -80, 20, 260);
  await phone.mouse.up();
}

const laneOf = (page: Page, lane: number) => page.locator(`#lane-${lane}`);

test('two phones bowl at the same time, each on their own lane', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { name: 'A lane each' })).toBeVisible();
  const one = await pickUpBall(page, context, 1);
  const two = await pickUpBall(page, context, 2);
  await expect(page.locator('#phone-state')).toHaveText('Two phones connected');
  await two.getByRole('button', { name: 'Start' }).click();
  await expect(one.locator('#phone-title')).toHaveText('Your ball');

  // Letting go without a swing keeps the ball.
  await hold(one);
  await one.mouse.up();
  await expect(one.locator('#phone-title')).toHaveText('Not thrown');

  await hold(one);
  await hold(two);
  await page.bringToFront();
  await Promise.all([swing(one), swing(two)]);
  await expect(laneOf(page, 1)).toHaveAttribute('data-phase', 'rolling');
  await expect(laneOf(page, 2)).toHaveAttribute('data-phase', 'rolling');
  await expect(one.locator('#phone-title')).toHaveText('Rolling');

  // Straight down the middle knocks most of them over, on both lanes.
  for (const lane of [1, 2]) {
    await expect(page.locator(`#call-${lane}`)).toContainText(/pins|Strike|Split/, { timeout: 12_000 });
    await expect(page.locator(`#sheet-${lane} .total`)).toHaveText(/^([5-9]|10)$/);
  }
  await expect(one.locator('#phone-title')).toHaveText('Your ball', { timeout: 10_000 });
});

test('a phone without motion flicks the ball, and the keyboard takes the other lane', async ({ page, context }) => {
  await page.goto(PAGE);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#ball=${await page.evaluate(() => sessionStorage.getItem('plokmin:bowling:room'))}`);
  await expect(phone.locator('#phone-link')).toContainText('as player 1', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the ball' }).click();
  await expect(phone.locator('#phone-detail')).toContainText('Motion access is off', { timeout: 5000 });
  await phone.getByRole('button', { name: 'Start' }).click();
  await expect(phone.locator('#phone-title')).toHaveText('Your ball');
  await phone.mouse.move(195, 650);
  await phone.mouse.down();
  await phone.mouse.move(197, 350, { steps: 6 });
  await phone.mouse.up();
  await expect(laneOf(page, 1)).toHaveAttribute('data-phase', 'rolling');

  await page.bringToFront();
  await expect(page.locator('#hint-2')).toContainText('Space to bowl');
  await page.keyboard.press('Space');
  await expect(page.locator('#hint-2')).toHaveText('Space to let go');
  await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  await expect(laneOf(page, 2)).toHaveAttribute('data-phase', 'rolling');
});

test('with no phones, the keyboard goes back and forth between the lanes', async ({ page }) => {
  await page.goto(PAGE);
  await page.keyboard.press('Enter');
  for (const lane of [1, 2]) {
    await expect(page.locator(`#hint-${lane}`)).toContainText('Space to bowl');
    await page.keyboard.press('Space');
    await expect(page.locator(`#hint-${lane}`)).toHaveText('Space to let go');
    await page.keyboard.press('Space');
    await expect(laneOf(page, lane)).toHaveAttribute('data-phase', 'rolling');
  }
});

test('three take turns on one lane, and the choice of game is remembered', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Take turns' }).click();
  await page.getByLabel('Players').selectOption('3');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'One lane, taking turns' })).toBeVisible();
  await expect(page.getByLabel('Players')).toHaveValue('3');
  await page.keyboard.press('Enter');
  await expect(page.locator('#sheet-1 tr')).toHaveCount(3);
  await expect(page.locator('#hint-1')).toContainText('Player 1:');

  // Hold Space and let go, twice, into the gutter: then it is player 2's turn.
  for (let i = 0; i < 50; i++) await page.keyboard.press('ArrowRight');
  for (let ball = 0; ball < 2; ball++) {
    await expect(laneOf(page, 1)).toHaveAttribute('data-phase', 'ready', { timeout: 15_000 });
    await page.keyboard.down('Space');
    await page.waitForTimeout(600);
    await page.keyboard.up('Space');
    await expect(page.locator('#call-1')).toContainText('Gutter ball', { timeout: 15_000 });
  }
  await expect(page.locator('#hint-1')).toContainText('Player 2:', { timeout: 10_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});
