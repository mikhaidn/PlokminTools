import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/return-machine/';

// The pairing services are on the internet; tests mustn't depend on them (or on their errors).
// Pages in one browser pair over a BroadcastChannel instead, then use real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const racketUrl = async (page: Page) => `${page.url()}#racket=${await page.evaluate(() => sessionStorage.getItem('plokmin:return-machine:room'))}`;

const waitForBall = (page: Page, n: number) => expect(page.locator('#score')).toContainText(`${n}/10`, { timeout: 15_000 });

/** Feeds the page the sensor events a phone makes during a swing. */
async function swingPhone(phone: Page): Promise<void> {
  await phone.evaluate(async () => {
    const start = performance.now();
    let last = start;
    let turn = 0;
    while (last - start < 260) {
      await new Promise((r) => setTimeout(r, 12));
      const now = performance.now();
      const rate = 1000 * Math.exp(-(((now - start - 110) / 60) ** 2));
      turn += (rate * (now - last)) / 1000;
      last = now;
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: (turn + 360) % 360, beta: 10, gamma: 0 }));
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: 0, beta: 0, gamma: rate }, interval: 16 }));
    }
  });
}

test('plays from the keyboard and remembers the setup', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { name: 'Return ten serves' })).toBeVisible();
  await page.getByLabel('Pace').selectOption('club');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#panel')).toBeHidden();
  await waitForBall(page, 1);
  await page.keyboard.press('Space'); // hopelessly early
  await expect(page.locator('#call-title')).toHaveText(/No swing|Too early/, { timeout: 8000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Pace')).toHaveValue('club');
});

test('a phone pairs, starts the set, and its swing counts', async ({ page, context }) => {
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await expect(page.locator('#phone-state')).toHaveText('No phone yet');

  const phone = await context.newPage();
  await phone.goto(await racketUrl(page));
  await expect(phone.locator('#racket-link')).toContainText('Connected', { timeout: 15_000 });
  await expect(page.locator('#phone-state')).toHaveText('Phone connected');

  // Sensors report as soon as the racket is picked up.
  await phone.getByRole('button', { name: 'Pick up the racket' }).click();
  await swingPhone(phone);
  await phone.getByRole('button', { name: 'It’s pointing at the court' }).click();
  await phone.getByRole('button', { name: 'Start' }).click();
  await page.bringToFront();
  await waitForBall(page, 1);
  await page.waitForTimeout(1400);
  await swingPhone(phone);

  // Whatever the timing, the machine must have seen a swing, and the phone must hear about it.
  await expect(page.locator('#call-detail')).toHaveText(/early|late|perfect/, { timeout: 8000 });
  await expect(phone.locator('#racket-detail')).toHaveText(/early|late|perfect/);

  // A reloaded screen picks the same phone up again by itself.
  await page.reload();
  await expect(page.locator('#phone-state')).toHaveText('Phone connected', { timeout: 20_000 });
});

test('a phone that won’t share its motion swipes instead', async ({ page, context }) => {
  await page.goto(PAGE);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(await racketUrl(page));
  await expect(phone.locator('#racket-link')).toContainText('Connected', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the racket' }).click();
  await expect(phone.locator('#racket-detail')).toContainText('Motion access is off', { timeout: 5000 });
  await phone.getByRole('button', { name: 'Start' }).click();
  await expect(phone.locator('#racket-title')).toHaveText('Ball 1');
  await phone.waitForTimeout(1500);
  await phone.mouse.move(300, 300);
  await phone.mouse.down();
  await phone.mouse.move(80, 260, { steps: 6 });
  await phone.mouse.up();
  await page.bringToFront();
  await expect(page.locator('#call-detail')).toHaveText(/early|late|perfect/, { timeout: 8000 });
});

test('two phones play the wall game as two players', async ({ page, context }) => {
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Wall rally' }).click();
  await expect(page.getByRole('heading', { name: 'Keep the rally going' })).toBeVisible();

  const url = await racketUrl(page);
  const phones: Page[] = [];
  for (const n of [1, 2]) {
    const phone = await context.newPage();
    await phone.goto(url);
    await expect(phone.locator('#racket-link')).toContainText(`as player ${n}`, { timeout: 15_000 });
    await phone.getByRole('button', { name: 'Pick up the racket' }).click();
    await swingPhone(phone);
    await phone.getByRole('button', { name: 'It’s pointing at the court' }).click();
    phones.push(phone);
  }
  // A second racket makes it a match.
  await expect(page.getByRole('heading', { name: 'First to 7' })).toBeVisible();
  await phones[1]!.getByRole('button', { name: 'Start' }).click();
  await page.bringToFront();
  await expect(page.locator('#score')).toContainText('Player 2');

  // Nobody swings at the first ball, which is player 1's.
  await expect(page.locator('#call-title')).toHaveText('Point to Player 2', { timeout: 10_000 });
  await expect(phones[0]!.locator('#racket-title')).toHaveText('Their point');
  await expect(phones[1]!.locator('#racket-title')).toHaveText('Your point');
});
