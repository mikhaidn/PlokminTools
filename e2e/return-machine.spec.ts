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
  await expect(phone.locator('#phone-link')).toContainText('Connected', { timeout: 15_000 });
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
  await expect(phone.locator('#phone-detail')).toHaveText(/early|late|perfect/);

  // A reloaded screen picks the same phone up again by itself.
  await page.reload();
  await expect(page.locator('#phone-state')).toHaveText('Phone connected', { timeout: 20_000 });
});

test('a phone that won’t share its motion swipes instead', async ({ page, context }) => {
  await page.goto(PAGE);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(await racketUrl(page));
  await expect(phone.locator('#phone-link')).toContainText('Connected', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the racket' }).click();
  await expect(phone.locator('#phone-detail')).toContainText('Motion access is off', { timeout: 5000 });
  await phone.getByRole('button', { name: 'Start' }).click();
  await expect(phone.locator('#phone-title')).toHaveText('Ball 1');
  await phone.waitForTimeout(1500);
  await phone.mouse.move(300, 300);
  await phone.mouse.down();
  await phone.mouse.move(80, 260, { steps: 6 });
  await phone.mouse.up();
  await page.bringToFront();
  await expect(page.locator('#call-detail')).toHaveText(/early|late|perfect/, { timeout: 8000 });
});

test('practice against the wall goes on after a miss, with nothing to lose', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Wall practice' }).click();
  await expect(page.getByRole('heading', { name: 'Hit against the wall' })).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).click();
  const stage = page.locator('.stage');
  for (let ball = 0; ball < 4; ball++) {
    await expect(stage).toHaveAttribute('data-phase', 'rally', { timeout: 8000 });
    await expect(stage).toHaveAttribute('data-phase', 'over', { timeout: 8000 });
  }
  await expect(page.locator('#score')).toContainText('Last hit');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

/** Holds the phone still like this for as long as the page is open, reporting the way sensors do. */
const holdPhone = (phone: Page, beta: number) =>
  phone.evaluate((tilt) => {
    const w = window as unknown as { tilt?: number };
    const first = w.tilt === undefined;
    w.tilt = tilt;
    if (first)
      setInterval(() => {
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: w.tilt!, gamma: 0 }));
        window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: 0, beta: 0, gamma: 0 }, acceleration: { x: 0, y: 0, z: 0 }, accelerationIncludingGravity: { x: 0, y: 0, z: 9.8 }, interval: 16 }));
      }, 16);
  }, beta);

test('in wall practice the phone is a real racket: held flat the ball goes by, held up it is volleyed', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Wall practice' }).click();
  await expect(page.locator('#racket')).toHaveValue('real');
  const phone = await context.newPage();
  await phone.goto(await racketUrl(page));
  await expect(phone.locator('#phone-link')).toContainText('Connected', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the racket' }).click();
  await holdPhone(phone, 0);
  await phone.getByRole('button', { name: 'It’s pointing at the court' }).click();
  await phone.getByRole('button', { name: 'Start' }).click();
  await page.bringToFront();
  await expect(page.locator('#call-detail')).toContainText('edge-on', { timeout: 10_000 });
  await expect(phone.locator('#phone-detail')).toContainText('edge-on');
  await expect(page.locator('#timing')).toBeHidden();

  await holdPhone(phone, 85);
  await expect(page.locator('#score')).toContainText('volley', { timeout: 10_000 });
  await expect(phone.locator('#phone-title')).toHaveText(/Rally (of )?[1-9]/, { timeout: 10_000 });
});

/** Taps each time the ball in the check has been on the line for `late` ms, as somebody does who sees it that much later. */
const tapAlong = (page: Page, late: number, tap: () => Promise<unknown>) =>
  test.step(`tap ${late} ms late`, async () => {
    for (let i = 0; i < 14 && !(await page.getByText(/ms behind|keeps up/).isVisible()); i++) {
      await page.evaluate(
        (ms) =>
          new Promise<void>((done) => {
            const ball = document.querySelector<HTMLElement>('.delay-ball')!;
            const height = () => -Number(/, (-?[\d.e-]+)cqh/.exec(ball.style.transform)?.[1] ?? 0);
            let last = height();
            let falling = false;
            const look = () => {
              const now = height();
              if (falling && now > last) return void setTimeout(done, ms);
              falling = now < last;
              last = now;
              requestAnimationFrame(look);
            };
            look();
          }),
        late,
      );
      await tap();
    }
  });

test('the TV’s delay is measured by tapping a phone along with a ball, and kept', async ({ page, context }) => {
  await page.goto(PAGE);
  const phone = await context.newPage();
  await phone.goto(await racketUrl(page));
  await expect(phone.locator('#phone-link')).toContainText('Connected', { timeout: 15_000 });
  await phone.getByRole('button', { name: 'Pick up the racket' }).click();
  await expect(phone.locator('#phone')).toHaveAttribute('data-step', 'play', { timeout: 5000 });
  await page.bringToFront();
  await page.getByRole('button', { name: 'Check this TV’s delay' }).click();
  await expect(phone.getByRole('heading', { name: 'Tap when the ball lands' })).toBeVisible();

  const pad = phone.locator('.phone-taps');
  await tapAlong(page, 120, () => pad.dispatchEvent('pointerdown'));
  await expect(page.getByRole('heading', { name: /This screen is \d+ ms behind/ })).toBeVisible();
  await expect(phone.locator('#phone')).toHaveAttribute('data-step', 'play');
  await expect(page.locator('.delay-check')).toHaveCount(0, { timeout: 6000 });
  const ms = Number(/\d+/.exec(await page.locator('#delay-text').innerText())![0]);
  expect(ms).toBeGreaterThan(80);
  expect(ms).toBeLessThan(230);

  // It belongs to the screen, so it is still there the next time.
  await page.reload();
  await expect(page.locator('#delay-text')).toHaveText(`Allowing for ${ms} ms.`);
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
    await expect(phone.locator('#phone-link')).toContainText(`as player ${n}`, { timeout: 15_000 });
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
  await expect(phones[0]!.locator('#phone-title')).toHaveText('Their point');
  await expect(phones[1]!.locator('#phone-title')).toHaveText('Your point');
});
