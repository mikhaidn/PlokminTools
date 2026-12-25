import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/shuriken/';

// As in bowling.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const scoreOf = (page: Page, player: number) => page.locator(`#score-${player} b`);

/** Keeps the phone's sensors saying that it points this way, in degrees, until told otherwise. */
async function point(phone: Page, right: number, up: number): Promise<void> {
  await phone.evaluate(
    ([right, up]) => {
      const w = window as typeof window & { pose?: ReturnType<typeof setInterval> };
      clearInterval(w.pose);
      w.pose = setInterval(() => {
        w.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: (360 - right) % 360, beta: up, gamma: 0 }));
        w.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: 0, beta: 0, gamma: 0 }, interval: 16 }));
      }, 12);
    },
    [right, up] as const,
  );
}

async function openPhone(page: Page, context: BrowserContext): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:shuriken:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#star=${secret}`);
  await expect(phone.locator('#phone-link')).toContainText('as player', { timeout: 30_000 });
  return phone;
}

async function pickUpStar(page: Page, context: BrowserContext): Promise<Page> {
  const phone = await openPhone(page, context);
  await point(phone, 0, 5);
  await phone.getByRole('button', { name: 'Pick up the star' }).click();
  await phone.getByRole('button', { name: 'It’s pointing at the screen' }).click();
  return phone;
}

async function swipeUp(phone: Page): Promise<void> {
  await phone.mouse.move(195, 600);
  await phone.mouse.down();
  await phone.mouse.move(198, 380, { steps: 5 });
  await phone.mouse.up();
}

test('one hand points and the other swipes: the star goes to the mark', async ({ page, context }) => {
  test.setTimeout(90_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  const one = await pickUpStar(page, context);
  const two = await pickUpStar(page, context);
  await expect(page.getByRole('heading', { name: '2 throwers, one courtyard' })).toBeVisible();
  await one.getByRole('button', { name: 'Start' }).click();
  await expect(one.locator('#phone-title')).toHaveText('0 points', { timeout: 10_000 });
  await page.bringToFront();

  // At the middle place under the eaves, where something keeps coming up: 0.7 of 4.5 units down.
  await point(one, 0, 5 - (0.7 / 4.5) * 11);
  await expect(async () => {
    await swipeUp(one);
    await expect(scoreOf(page, 1)).not.toHaveText('0', { timeout: 700 });
  }).toPass({ timeout: 40_000, intervals: [50] });
  await expect(one.locator('#phone-title')).toContainText('point');
  // Pointing alone throws nothing.
  await expect(scoreOf(page, 2)).toHaveText('0');
  await expect(two.locator('#phone-title')).toHaveText('0 points');
});

test('eight phones throw at once, and somebody can join in the middle', async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.goto(PAGE);
  await page.getByLabel('Length').selectOption('30');
  const phones = await Promise.all(Array.from({ length: 7 }, () => openPhone(page, context)));
  await Promise.all(
    phones.map(async (phone) => {
      await phone.getByRole('button', { name: 'Pick up the star' }).click();
      await expect(phone.locator('.phone-swipe-help')).toBeVisible({ timeout: 10_000 });
    }),
  );
  await expect(page.locator('#phone-state')).toHaveText('7 phones connected');
  await phones[0]!.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#board li')).toHaveCount(7);
  const last = await openPhone(page, context);
  await last.getByRole('button', { name: 'Pick up the star' }).click();
  await expect(last.locator('.phone-swipe-help')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#board li')).toHaveCount(8);
  phones.push(last);

  // Everybody taps all over their pad, which is the screen in small, until time is up.
  await page.bringToFront();
  await expect(page.locator('#shout')).toHaveText('Throw!', { timeout: 10_000 });
  await Promise.all(
    phones.map(async (phone, n) => {
      for (let i = 0; i < 60 && (await page.locator('#panel').isHidden()); i++) await phone.mouse.click(40 + ((i * 97 + n * 61) % 310), 180 + ((i * 53 + n * 89) % 520));
    }),
  );
  await expect(page.locator('#panel')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('#panel-title')).toHaveText(/^Player \d.*(wins with|tie at) \d+$/);
  await expect(phones[0]!.locator('#phone-title')).toHaveText(/win|tie|place/i);
});

test('without a phone, the mouse and the keyboard throw, and the length is remembered', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  await page.getByLabel('Length').selectOption('90');
  await page.reload();
  await expect(page.getByLabel('Length')).toHaveValue('90');
  await page.keyboard.press('Enter');
  await expect(page.locator('#shout')).toHaveText('Throw!', { timeout: 10_000 });
  const yard = (await page.locator('#yard').boundingBox())!;
  let i = 0;
  await expect(async () => {
    await page.mouse.click(yard.x + yard.width * (0.1 + 0.2 * (i++ % 5)), yard.y + yard.height * 0.58);
    await expect(scoreOf(page, 1)).not.toHaveText('0', { timeout: 500 });
  }).toPass({ timeout: 40_000, intervals: [50] });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Space');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('in the lobby, everybody throws and the winner gets the win', async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.addInitScript(() => localStorage.setItem('plokmin:shuriken', '{"seconds":30}'));
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const join = async (name: string) => {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    return phone;
  };
  const [ana, ben] = [await join('Ana'), await join('Ben')];
  await ana.getByRole('button', { name: 'Shuriken' }).click();
  await ana.getByRole('button', { name: 'Start Shuriken' }).click();
  const inside = (p: Page) => p.frameLocator('#frame iframe');
  for (const phone of [ana, ben]) await inside(phone).locator('#phone-pickup').click();
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  await expect(inside(page).locator('#score-1')).toContainText('Ana');
  await page.bringToFront();
  await expect(inside(page).locator('#shout')).toHaveText('Throw!', { timeout: 10_000 });

  const pad = (await inside(ana).locator('#pad').boundingBox())!;
  for (let i = 0; i < 400 && (await page.locator('#card').isHidden()); i++) {
    await ana.mouse.click(pad.x + pad.width * (0.1 + 0.2 * (i % 5)), pad.y + pad.height * 0.58);
    await page.waitForTimeout(250);
  }
  await expect(page.locator('#card-title')).toHaveText('Ana wins', { timeout: 20_000 });
  await expect(page.locator('.person', { hasText: 'Ana' }).locator('.wins')).toHaveText('1 win');
});
