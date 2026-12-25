import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/mini-golf/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

/** Turns the phone from one height to another, in degrees above level, as its sensors would report it. `right` is how far it has turned about "up", from and to. */
async function turn(phone: Page, from: number, to: number, ms: number, right: readonly [number, number] = [0, 0]): Promise<void> {
  await phone.evaluate(
    async ([from, to, ms, right]) => {
      const start = performance.now();
      for (let now = start; now - start < ms + 40; now = performance.now()) {
        const x = Math.min(1, (now - start) / ms);
        const ease = x * x * (3 - 2 * x);
        const up = from + (to - from) * ease;
        const alpha = -(right[0] + (right[1] - right[0]) * ease);
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha, beta: up, gamma: 0 }));
        window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: (Math.abs(to - from) / ms) * 1500 * 4 * x * (1 - x), beta: 0, gamma: 0 }, interval: 16 }));
        await new Promise((r) => setTimeout(r, 10));
      }
    },
    [from, to, ms, right] as const,
  );
}

const linkFor = async (page: Page) => `${page.url()}#putter=${await page.evaluate(() => sessionStorage.getItem('plokmin:mini-golf:room'))}`;
async function pickUpPutter(page: Page, context: BrowserContext, player: number): Promise<Page> {
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(await linkFor(page));
  await expect(phone.locator('#phone-link')).toContainText(`as player ${player}`, { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the putter' }).click();
  await turn(phone, 10, 10, 80);
  await phone.getByRole('button', { name: 'It’s pointing at the screen' }).click();
  await turn(phone, 10, 10, 80);
  return phone;
}
/** Points, lets it hang, and swings back and through. */
async function putt(phone: Page, back = 25): Promise<void> {
  await turn(phone, 10, 10, 600);
  await expect(phone.locator('#phone-title')).toHaveText('Down to the ball');
  await turn(phone, 10, -85, 400);
  await turn(phone, -85, -85, 500);
  await expect(phone.locator('#phone-title')).toHaveText('Swing');
  await turn(phone, -85, -85 - back, 400);
  await turn(phone, -85 - back, -65, 350);
}
const putts = (page: Page, player: number) => page.locator('#board tr').nth(player - 1).locator('.putts');

test('two phones take turns, and only the one that is up can putt', async ({ page, context }) => {
  test.setTimeout(90_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { name: 'Taking turns' })).toBeVisible();
  const one = await pickUpPutter(page, context, 1);
  const two = await pickUpPutter(page, context, 2);
  await two.getByRole('button', { name: 'Start' }).click();
  await page.bringToFront();
  await expect(page.locator('#intro')).toContainText('The Welcome Mat');
  await expect(one.locator('#phone-title')).toHaveText('Player 1, putt 1', { timeout: 15_000 });
  await expect(two.locator('#phone-title')).toHaveText('Player 1 is up');

  // Player 2 can swing as much as they like.
  await turn(two, 10, 10, 600);
  await turn(two, 10, -85, 400);
  await putt(one);
  await expect(putts(page, 1)).toHaveText('1');
  await expect(putts(page, 2)).toHaveText('0');
  await expect(two.locator('#phone-title')).toHaveText('Player 2, putt 1', { timeout: 20_000 });
  await putt(two, 12);
  await expect(putts(page, 2)).toHaveText('1');
});

test('a tap centres a hanging phone, and turning it turns the line and then the view', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await page.getByLabel('Players').selectOption('1');
  const phone = await pickUpPutter(page, context, 1);
  await phone.getByRole('button', { name: 'Start' }).click();
  await expect(phone.locator('#phone-title')).toHaveText('Putt 1', { timeout: 15_000 });
  // Hanging is not enough: somebody may only be standing there.
  await turn(phone, 10, -85, 400, [0, 25]);
  await turn(phone, -85, -85, 600, [25, 25]);
  await expect(phone.locator('#phone-title')).toHaveText('Putt 1');
  await phone.locator('#phone-title').click();
  await turn(phone, -85, -85, 600, [25, 25]);
  await expect(phone.locator('#phone-title')).toHaveText('Swing');
  await page.bringToFront();
  await turn(phone, -85, -85, 600, [25, 50]);
  await turn(phone, -85, -85, 600, [50, 85]);
  await expect(putts(page, 1)).toHaveText('0');
  await turn(phone, -85, -110, 400, [85, 85]);
  await turn(phone, -110, -65, 350, [85, 85]);
  await expect(putts(page, 1)).toHaveText('1');
});

test('a phone without motion pulls back and lets go', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  await page.getByLabel('Players').selectOption('1');
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(await linkFor(page));
  await expect(phone.locator('#phone-link')).toContainText('as player 1', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the putter' }).click();
  await expect(phone.locator('.phone-swipe-help')).toBeVisible({ timeout: 10_000 });
  await phone.getByRole('button', { name: 'Start' }).click();
  await page.bringToFront();
  await expect(phone.locator('#phone-title')).toHaveText('Putt 1', { timeout: 15_000 });
  // Straight back, half way: over the hump and in.
  await phone.mouse.move(195, 460);
  await phone.mouse.down();
  await phone.mouse.move(195, 460 + 0.5 * 0.62 * 358, { steps: 6 });
  await phone.mouse.up();
  await expect(phone.locator('#phone-title')).toHaveText('Hole in one!', { timeout: 15_000 });
  await expect(page.locator('#between')).toContainText('−1', { timeout: 10_000 });
});

test('all at once, everybody has a view, and the next round starts where this one stopped', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'All at once' }).click();
  await page.getByLabel('Players').selectOption('4');
  await page.keyboard.press('Enter');
  await expect(page.locator('.pane:visible')).toHaveCount(4, { timeout: 15_000 });
  // With no phones the keyboard goes from one to the next.
  for (const player of [1, 2]) {
    await expect(page.locator(`#hint-${player}`)).toContainText('Space to swing');
    await page.keyboard.press('Space');
    await expect(page.locator(`#hint-${player}`)).toHaveText('Space to putt');
    await page.keyboard.press('Space');
    await expect(page.locator(`#pane-${player}`)).toHaveAttribute('data-phase', 'rolling');
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();

  await page.getByLabel('Players').selectOption('1');
  const skip = () => page.evaluate(() => {
    const b = Object.assign(document.createElement('button'), { hidden: true });
    b.dataset.cmd = 'skip';
    document.body.append(b);
    b.click();
  });
  await page.keyboard.press('Enter');
  for (const hole of ['The Welcome Mat', 'The Elbow', 'The Upstairs']) {
    await expect(page.locator('#intro')).toContainText(hole, { timeout: 15_000 });
    await expect(page.locator('#hint-1')).toContainText('Space to swing', { timeout: 15_000 });
    await skip();
  }
  await expect(page.getByRole('heading', { name: 'Round in 21' })).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Enter');
  await expect(page.locator('#intro')).toContainText('The Windmill');
});
