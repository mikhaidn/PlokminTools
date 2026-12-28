import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { putMannequins, tell } from './mannequin.ts';

const PAGE = './tools/long-gone/';

// As in kendo.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const stage = (page: Page) => page.locator('.stage');
const verdict = (page: Page, lane = 0) => page.locator('.verdict').nth(lane);
const HIT = /Single|Double|Triple|Long gone/;
/** The bat touched it, whoever caught it then. */
const TOUCHED = /Single|Double|Triple|Long gone|Caught|Out at first|Foul/;

/** Presses a key as every pitch gets to the plate, except the wild ones. */
const batWith = (page: Page, code: string) =>
  page.evaluate((code) => {
    let last = '';
    const { dataset } = document.querySelector<HTMLElement>('.stage')!;
    const look = () => {
      requestAnimationFrame(look);
      const { arrives, wild } = dataset;
      if (!arrives || arrives === last || wild !== undefined || performance.now() < Number(arrives) - 8) return;
      last = arrives;
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: code === 'Space' ? ' ' : code, code, bubbles: true }));
    };
    look();
  }, code);

/** When the ball is there, on the clock that all pages share. Null for a wild one, or before there is a pitch. */
const arrival = (page: Page) =>
  page.evaluate(() => {
    const { arrives, wild } = document.querySelector<HTMLElement>('.stage')!.dataset;
    return arrives && wild === undefined ? performance.timeOrigin + Number(arrives) : null;
  });

/** A phone that is turned a third of the way round, fastest at `peak`. */
const swingPhone = (phone: Page, peak: number) =>
  phone.evaluate(async (peak) => {
    const now = () => performance.timeOrigin + performance.now();
    await new Promise((r) => setTimeout(r, Math.max(0, peak - 130 - now())));
    let last = now();
    let turn = 0;
    while (last < peak + 150) {
      await new Promise((r) => setTimeout(r, 12));
      const t = now();
      const rate = 1000 * Math.exp(-(((t - peak) / 60) ** 2));
      turn += (rate * (t - last)) / 1000;
      last = t;
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: (turn + 360) % 360, beta: 10, gamma: 0 }));
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: 0, beta: 0, gamma: rate }, interval: 16 }));
    }
  }, peak);

test('two bat on one keyboard, and the one who leaves it alone strikes out', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  await page.locator('#by').selectOption('phones');
  await page.locator('#players').selectOption('2');
  await page.locator('#start').click();
  await expect(stage(page)).toHaveAttribute('data-phase', 'playing', { timeout: 10_000 });
  await batWith(page, 'Space');
  await expect(verdict(page)).toContainText(TOUCHED, { timeout: 25_000 });
  await expect(verdict(page, 1)).toContainText(/over the plate/, { timeout: 25_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('two pitch to each other with keys, and change places after five', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  await expect(page.locator('#versus')).toBeHidden();
  await page.locator('#by').selectOption('phones');
  await page.locator('#players').selectOption('2');
  await page.locator('#versus').selectOption('duel');
  await page.locator('#start').click();
  await expect(page.locator('#score-2 .role')).toHaveText('Throw!', { timeout: 15_000 });
  await batWith(page, 'Space');
  // It is theirs to throw, so nothing comes until they do. The batter's own key is no help.
  await page.keyboard.press('Space');
  await expect(page.locator('#left')).toHaveText('5');
  await page.keyboard.press('f');
  await expect(page.locator('#score-2 .role')).toHaveText('Pitching');
  await expect(verdict(page)).toContainText(TOUCHED, { timeout: 15_000 });
  for (const key of ['c', 's', 'Enter', 'f']) {
    await expect(stage(page)).toHaveAttribute('data-throws', /[12]/, { timeout: 15_000 });
    await page.keyboard.press(key);
    await expect(stage(page)).toHaveAttribute('data-throws', '');
  }
  await expect(page.locator('#score-1 .role')).toHaveText('Throw!', { timeout: 20_000 });
  await expect(page.locator('#score-2 .role')).toHaveText('At bat');
});

test('a phone is the bat', async ({ page, context }) => {
  test.setTimeout(90_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await page.locator('#by').selectOption('phones');
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:long-gone:room'));
  const phone = await context.newPage();
  await phone.goto(`${page.url()}#bat=${secret}`);
  await expect(phone.locator('#phone-link')).toContainText('Connected', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the bat' }).click();
  await swingPhone(phone, Date.now() + 200);
  await phone.getByRole('button', { name: 'It’s pointing at the scarecrow' }).click();
  await phone.getByRole('button', { name: 'Start' }).click();
  await page.bringToFront();
  await expect(stage(page)).toHaveAttribute('data-phase', 'playing', { timeout: 10_000 });
  await expect(async () => {
    await expect.poll(async () => ((await arrival(page)) ?? 0) - Date.now(), { timeout: 20_000 }).toBeGreaterThan(200);
    await swingPhone(phone, (await arrival(page))!);
    await expect(verdict(page)).toContainText(TOUCHED, { timeout: 4000 });
  }).toPass({ timeout: 60_000 });
  // What the scarecrow hears, the phone says.
  await expect(phone.locator('#phone-title')).toHaveText(TOUCHED);
});

test('a camera check, and then bare hands hit the ball', async ({ page }) => {
  test.setTimeout(120_000);
  await putMannequins(page, [{ x: 0.5, size: 0.3, doing: 'clap' }], { clapsLate: 150 });
  await page.goto(PAGE);
  await page.locator('#start').click();
  const check = page.locator('.camera-check');
  await expect(check).toHaveAttribute('data-step', 'verdict', { timeout: 90_000 });
  await tell(page, 'bat');
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-phase', 'playing', { timeout: 15_000 });
  await expect(verdict(page)).toContainText(HIT, { timeout: 40_000 });
});

test('in front of the camera one throws and the other hits it', async ({ page }) => {
  test.setTimeout(150_000);
  // Player 1 is on the left of the mirror, so on the right of the picture.
  await putMannequins(page, [{ x: 0.26, size: 0.22, doing: 'clap' }, { x: 0.74, size: 0.22, doing: 'clap' }], { clapsLate: 150 });
  await page.goto(PAGE);
  await page.locator('#players').selectOption('2');
  await page.locator('#versus').selectOption('duel');
  await page.locator('#start').click();
  const check = page.locator('.camera-check');
  await expect(check).toHaveAttribute('data-step', 'verdict', { timeout: 90_000 });
  await tell(page, 'throw', 0);
  await tell(page, 'bat', 1);
  await page.keyboard.press('Enter');
  // The scarecrow would only throw after nine seconds.
  await expect(stage(page)).toHaveAttribute('data-throws', '2', { timeout: 20_000 });
  await expect(stage(page)).toHaveAttribute('data-throws', '', { timeout: 7000 });
  await expect(verdict(page)).toContainText(TOUCHED, { timeout: 40_000 });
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
  await phone.getByRole('button', { name: 'Long Gone', exact: true }).click();
  await phone.getByRole('button', { name: 'Start Long Gone' }).click();
  const tv = page.frameLocator('#frame iframe');
  await expect(tv.locator('.stage')).toHaveAttribute('data-phase', 'playing', { timeout: 20_000 });
  await expect(tv.locator('.toast')).toContainText('Your phones are the bats instead');
  await expect(tv.locator('#score-1')).toContainText('Ana');
  await expect(phone.frameLocator('#frame iframe').getByRole('button', { name: 'Pick up the bat' })).toBeVisible();
});
