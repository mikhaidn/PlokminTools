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

/** Points at the pins and holds still until the phone is ready. */
async function point(phone: Page): Promise<void> {
  await turn(phone, 10, 10, 600);
  await expect(phone.locator('#phone-title')).toHaveText('Swing');
}
async function swing(phone: Page): Promise<void> {
  await turn(phone, 10, -125, 500);
  await turn(phone, -125, 20, 320);
}

const laneOf = (page: Page, lane: number) => page.locator(`#lane-${lane}`);

test('two phones bowl at the same time, each on their own lane', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { name: 'A lane each' })).toBeVisible();
  const one = await pickUpBall(page, context, 1);
  const two = await pickUpBall(page, context, 2);
  await expect(page.locator('#phone-state')).toHaveText('2 phones connected');
  await two.getByRole('button', { name: 'Start' }).click();
  await expect(one.locator('#phone-title')).toHaveText('Your ball');

  // Lowering the arm and raising it again isn't a throw.
  await point(one);
  await turn(one, 10, -85, 300);
  await turn(one, -85, 10, 300);
  await expect(laneOf(page, 1)).toHaveAttribute('data-phase', 'ready');

  await point(one);
  await point(two);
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

  // Far to the right and flicked right, it goes in the gutter that a ball from the middle would miss.
  for (let i = 0; i < 5; i++) await phone.getByRole('button', { name: 'Step right' }).click();
  await phone.mouse.move(195, 650);
  await phone.mouse.down();
  await phone.mouse.move(240, 450, { steps: 6 });
  await phone.mouse.up();
  await expect(laneOf(page, 1)).toHaveAttribute('data-phase', 'rolling');

  await page.bringToFront();
  await expect(page.locator('#hint-2')).toContainText('Space to bowl');
  await page.keyboard.press('Space');
  await expect(page.locator('#hint-2')).toHaveText('Space to let go');
  await page.waitForTimeout(300);
  await page.keyboard.press('Space');
  await expect(laneOf(page, 2)).toHaveAttribute('data-phase', 'rolling');
  await expect(page.locator('#call-1')).toContainText('Gutter ball', { timeout: 10_000 });
});

test('eight phones join from one code and bowl on eight lanes at once', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  const link = `${page.url()}#ball=${await page.evaluate(() => sessionStorage.getItem('plokmin:bowling:room'))}`;
  const phones = await Promise.all(
    Array.from({ length: 8 }, async () => {
      const phone = await context.newPage();
      await phone.setViewportSize({ width: 390, height: 780 });
      await phone.goto(link);
      await expect(phone.locator('#phone-link')).toContainText('as player', { timeout: 30_000 });
      await phone.getByRole('button', { name: 'Pick up the ball' }).click();
      await expect(phone.locator('.phone-swipe-help')).toBeVisible({ timeout: 10_000 });
      return phone;
    }),
  );
  // Everyone has their own number, and the game made room for them all.
  const numbers = await Promise.all(phones.map((p) => p.locator('#phone').getAttribute('data-player')));
  expect(numbers.toSorted()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  await expect(page.locator('#phone-state')).toHaveText('8 phones connected');
  await expect(page.locator('#joined .is-here')).toHaveCount(8);
  await expect(page.locator('#players')).toHaveValue('8');

  await phones[7]!.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('.lane:visible')).toHaveCount(8);
  await page.bringToFront();
  await Promise.all(
    phones.map(async (phone) => {
      await expect(phone.locator('#phone-title')).toHaveText('Your ball');
      await phone.mouse.move(195, 650);
      await phone.mouse.down();
      await phone.mouse.move(197, 350, { steps: 6 });
      await phone.mouse.up();
    }),
  );
  // Every ball knocks something down on its own lane.
  for (let lane = 1; lane <= 8; lane++) await expect(page.locator(`#sheet-${lane} .total`)).toHaveText(/^([1-9]|10)$/, { timeout: 20_000 });

  // One drops out and comes back to the same lane.
  const back = phones[2]!;
  const number = await back.locator('#phone').getAttribute('data-player');
  await back.reload();
  await expect(back.locator('#phone-link')).toContainText(`as player ${number}`, { timeout: 30_000 });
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
  await page.getByRole('button', { name: 'One lane' }).click();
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

test('anime mode loads only when somebody wants it, is remembered, and can be turned off during a game', async ({ page }) => {
  const loaded: string[] = [];
  page.on('request', (r) => r.url().includes('/assets/anime') && loaded.push(r.url()));
  await page.goto(PAGE);
  const stage = page.locator('.stage');
  await expect(page.getByLabel('Style')).toHaveValue('normal');
  await page.waitForTimeout(300);
  expect(loaded).toEqual([]);

  await page.getByLabel('Style').selectOption('anime');
  await expect(stage).toHaveAttribute('data-style', 'anime');
  await page.reload();
  await expect(page.getByLabel('Style')).toHaveValue('anime');
  await expect(stage).toHaveAttribute('data-style', 'anime');
  expect(loaded.length).toBeGreaterThan(0);

  // A whole ball with everything that gets drawn over it. What it did is still there for a screen reader.
  await page.keyboard.press('Enter');
  await expect(page.locator('#hint-1')).toContainText('Space to bowl');
  await page.keyboard.press('Space');
  await page.waitForTimeout(600);
  await page.keyboard.press('Space');
  await expect(page.locator('#call-1')).toContainText(/pins|Strike|Split/, { timeout: 12_000 });
  await expect(page.locator('#call-1')).toHaveCSS('clip-path', 'inset(50%)');

  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('style normal');
  await page.keyboard.press('Enter');
  await expect(stage).not.toHaveAttribute('data-style');
  await expect(laneOf(page, 1)).toHaveAttribute('data-phase', 'ready', { timeout: 10_000 });
});
