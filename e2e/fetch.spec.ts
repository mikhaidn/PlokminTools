import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { knowLag, putMannequins, tell } from './mannequin.ts';

const PAGE = './tools/fetch/';

// As in kendo.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const stage = (page: Page) => page.locator('.stage');
const verdict = (page: Page, lane = 0) => page.locator('.verdict').nth(lane);
const throws = (page: Page, seat = 1) => page.locator(`#score-${seat} .numbers`);
/** Whatever became of it, a disc landed. */
const LANDED = /to go|throw/;

const playing = (page: Page, timeout = 10_000) => expect(stage(page)).toHaveAttribute('data-phase', 'playing', { timeout });

/** A phone that is turned a third of the way round, fastest in the middle. */
const throwPhone = (phone: Page) =>
  phone.evaluate(async () => {
    const start = performance.now();
    let [last, turn] = [0, 0];
    while (last < 400) {
      await new Promise((r) => setTimeout(r, 12));
      const t = performance.now() - start;
      const rate = 1000 * Math.exp(-(((t - 180) / 60) ** 2));
      turn += (rate * (t - last)) / 1000;
      last = t;
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: turn, beta: 10, gamma: 0 }));
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: 0, beta: 0, gamma: rate }, interval: 16 }));
    }
  });

test('keys and the mouse throw a disc, and the dog waits where it landed', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  await page.locator('#by').selectOption('phones');
  await page.locator('#start').click();
  await playing(page);
  const before = await throws(page).innerText();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('3');
  // Once to wind up, and again to let go.
  await page.keyboard.press('Space');
  await expect(stage(page)).toHaveAttribute('data-turns', 'picks');
  await page.keyboard.press('Space');
  await expect(stage(page)).toHaveAttribute('data-turns', 'waits');
  await expect(verdict(page)).toContainText(LANDED, { timeout: 15_000 });
  await expect(throws(page)).not.toHaveText(before);

  await expect(stage(page)).toHaveAttribute('data-turns', 'picks', { timeout: 15_000 });
  const box = (await page.locator('#wood').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.8];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x, y - i * 30);
  await page.mouse.up();
  await expect(stage(page)).toHaveAttribute('data-turns', 'waits');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('a phone is the disc, or something to swipe on', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await page.locator('#by').selectOption('phones');
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:fetch:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#disc=${secret}`);
  await expect(phone.locator('#phone-link')).toContainText('Connected', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the disc' }).click();
  // It asks where the basket is once it has felt itself move.
  await throwPhone(phone);
  await phone.getByRole('button', { name: 'It’s pointing at the basket' }).click();
  await phone.getByRole('button', { name: 'Start' }).click();
  await page.bringToFront();
  await playing(page);
  await expect(phone.locator('#phone-title')).toContainText('to go');
  await throwPhone(phone);
  await expect(stage(page)).toHaveAttribute('data-turns', 'waits');
  await expect(verdict(page)).toContainText(LANDED, { timeout: 15_000 });
  // What the big screen calls, the phone says.
  await expect(phone.locator('#phone-detail')).toHaveText(/to go|dog|From/);
});

test('a camera check, and then a bare hand takes a disc and throws it', async ({ page }) => {
  test.setTimeout(150_000);
  await putMannequins(page, [{ x: 0.5, size: 0.3, doing: 'clap' }], { clapsLate: 150 });
  await page.goto(PAGE);
  await page.locator('#start').click();
  await expect(page.locator('.camera-check')).toHaveAttribute('data-step', 'verdict', { timeout: 90_000 });
  await tell(page, 'stand');
  await page.keyboard.press('Enter');
  await playing(page, 15_000);
  // Hands that hang down take nothing.
  await expect(page.locator('.hint')).toContainText('Reach for a disc');
  await expect(stage(page)).toHaveAttribute('data-turns', 'picks');
  await tell(page, 'fling');
  await expect(stage(page)).toHaveAttribute('data-turns', 'holds', { timeout: 30_000 });
  await expect(verdict(page)).toContainText(LANDED, { timeout: 40_000 });
});

test('in practice either hand throws straight, however far they lean for the disc, and it says so', async ({ page }) => {
  test.setTimeout(150_000);
  await putMannequins(page, [{ x: 0.5, size: 0.3, doing: 'stand' }]);
  await knowLag(page);
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Practise first' }).click();
  await expect(page.locator('.camera-check')).toHaveAttribute('data-step', 'verdict', { timeout: 60_000 });
  await page.keyboard.press('Enter');
  await playing(page, 15_000);
  const coach = page.locator('.coach');
  await expect(coach).toContainText('Put a hand on one of the circles');
  await tell(page, 'drive-right');
  await expect(coach.locator('li.is-now')).toContainText('Aim', { timeout: 20_000 });
  await expect(verdict(page)).toContainText('Straight', { timeout: 40_000 });
  await tell(page, 'drive-left');
  await expect(coach).toContainText('You throw straight', { timeout: 60_000 });
  expect(Number(await page.evaluate(() => localStorage.getItem('plokmin:fetch:usual')))).toBeGreaterThan(4);
  await tell(page, 'up');
  await expect(page.locator('#panel-title')).toHaveText('Practice is over', { timeout: 15_000 });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Copy the numbers' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('usual');
});

test('two people each throw on their side, and whoever comes over is sent back', async ({ page }) => {
  test.setTimeout(150_000);
  // In the mirror the first player is on the left.
  await putMannequins(page, [{ x: 0.7, size: 0.25, doing: 'stand' }, { x: 0.3, size: 0.25, doing: 'stand' }]);
  await knowLag(page);
  await page.goto(PAGE);
  await page.locator('#players').selectOption('2');
  await page.locator('#start').click();
  await expect(page.locator('.camera-check')).toHaveAttribute('data-step', 'verdict', { timeout: 60_000 });
  await page.keyboard.press('Enter');
  await playing(page, 15_000);
  const nudge = page.locator('.side-nudge[data-player="2"]');
  const go = (x: number) => page.evaluate((x) => ((window as typeof window & { mannequins?: { x: number }[] }).mannequins![1]!.x = x), x);
  await expect(page.locator('.side-map i:visible')).toHaveCount(2);
  await expect(nudge).toBeHidden();
  await go(0.46);
  await expect(nudge).toContainText('A step to your right', { timeout: 15_000 });
  await expect(page.locator('.side-nudge[data-player="1"]')).toBeHidden();
  await go(0.3);
  await expect(nudge).toBeHidden({ timeout: 15_000 });

  await tell(page, 'fling');
  await expect(page.locator('#score-1')).toContainText(/Throws\s*[1-9]/, { timeout: 40_000 });
  await expect(page.locator('#score-2')).toContainText(/Throws\s*[1-9]/, { timeout: 40_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.side-guide')).toHaveCount(0);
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

test('in the lobby, phones take over when the camera won’t, and the host can skip a hole', async ({ page, context }) => {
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
  await phone.getByRole('button', { name: 'Fetch', exact: true }).click();
  await phone.getByRole('button', { name: 'Start Fetch' }).click();
  const tv = page.frameLocator('#frame iframe');
  await expect(tv.locator('.stage')).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await expect(tv.locator('.toast')).toContainText('Your phones are the discs instead');
  await expect(tv.locator('#score-1')).toContainText('Ana');
  await expect(phone.frameLocator('#frame iframe').getByRole('button', { name: 'Pick up the disc' })).toBeVisible();
  const hole = await tv.locator('#head').innerText();
  await phone.getByRole('button', { name: 'Menu' }).click();
  await phone.getByRole('button', { name: 'Go on to the next hole' }).click();
  await expect(tv.locator('#head')).not.toHaveText(hole, { timeout: 15_000 });
});
