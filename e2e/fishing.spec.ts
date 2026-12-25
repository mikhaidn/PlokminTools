import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/fishing/';

// As in bowling.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

/** Sensors that report all the time, wherever `window.tip` says the phone is, in degrees above level. */
const wearSensors = (phone: Page) =>
  phone.evaluate(() => {
    const w = window as unknown as { tip: number };
    w.tip = 25;
    setInterval(() => {
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: w.tip, gamma: 0 }));
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: 1, beta: 0, gamma: 0 }, interval: 16 }));
    }, 12);
  });
const tip = (phone: Page, to: number, ms: number) =>
  phone.evaluate(
    async ([to, ms]) => {
      const w = window as unknown as { tip: number };
      const [from, start] = [w.tip, performance.now()];
      for (let x = 0; x < 1; await new Promise((r) => setTimeout(r, 8))) {
        x = Math.min(1, (performance.now() - start) / ms);
        w.tip = from + (to - from) * x * x * (3 - 2 * x);
      }
    },
    [to, ms] as const,
  );

async function openRod(page: Page, context: BrowserContext, player: number): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:fishing:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#rod=${secret}`);
  await expect(phone.locator('#phone-link')).toContainText(`as player ${player}`, { timeout: 15_000 });
  return phone;
}

const root = (phone: Page) => phone.locator('#phone');

/** Goes round the reel with a finger until the line is somewhere else. */
async function windWhile(phone: Page, dial: string, going: () => Promise<boolean>): Promise<void> {
  const { x, y, width } = (await phone.locator(dial).boundingBox())!;
  const r = width / 2;
  const at = (a: number) => [x + r + Math.cos(a) * r * 0.7, y + r + Math.sin(a) * r * 0.7] as const;
  await phone.mouse.move(...at(0));
  await phone.mouse.down();
  for (let a = 0.6; await going(); a += 0.6) await phone.mouse.move(...at(a));
  await phone.mouse.up();
}

test('a phone casts by tipping back, flicking and letting go, then winds the line in', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  await page.goto(PAGE);
  const phone = await openRod(page, context, 1);
  await wearSensors(phone);
  await phone.getByRole('button', { name: 'Pick up the rod' }).click();
  await phone.getByRole('button', { name: 'It’s pointing at the screen' }).click();
  await phone.getByRole('button', { name: 'Start' }).click();
  await expect(root(phone)).toHaveAttribute('data-line', 'in', { timeout: 10_000 });

  // Only touching it isn't a cast.
  await phone.locator('#grip').click();
  await expect(phone.locator('#phone-title')).toHaveText('Not thrown');
  await expect(page.locator('#creel-1')).toHaveAttribute('data-line', 'in');

  await phone.locator('#grip').hover();
  await phone.mouse.down();
  await tip(phone, 105, 350);
  await tip(phone, 25, 240);
  await phone.mouse.up();
  await expect(page.locator('#creel-1')).toHaveAttribute('data-line', /air|out/);
  await expect(phone.locator('#dial')).toBeVisible();
  await expect(phone.locator('#grip')).toBeHidden();

  // Round and round until it is back in, with or without a fish.
  await expect(root(phone)).toHaveAttribute('data-line', /out|bite|fight/, { timeout: 5000 });
  const line = () => root(phone).getAttribute('data-line');
  await windWhile(phone, '#dial', async () => (await line()) !== 'in');
  await expect(page.locator('#creel-1')).toHaveAttribute('data-line', 'in');
  await expect(phone.locator('#grip')).toBeVisible();
});

test('eight phones fish from one pier, and one that joins late gets a place', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  const phones: Page[] = [];
  const pickUp = async (n: number) => {
    const phone = await openRod(page, context, n);
    await phone.getByRole('button', { name: 'Pick up the rod' }).click();
    await expect(phone.locator('#phone-detail')).toContainText('Motion access is off', { timeout: 5000 });
    phones.push(phone);
  };
  for (let n = 1; n <= 7; n++) await pickUp(n);
  await expect(page.locator('#phone-state')).toHaveText('7 phones connected');
  await phones[6]!.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#creels li:visible')).toHaveCount(7);
  await pickUp(8);
  await expect(page.locator('#creels li:visible')).toHaveCount(8);

  await page.bringToFront();
  await Promise.all(
    phones.map(async (phone) => {
      await expect(root(phone)).toHaveAttribute('data-line', 'in', { timeout: 10_000 });
      const grip = (await phone.locator('#grip').boundingBox())!;
      const [x, y] = [grip.x + grip.width / 2, grip.y + grip.height / 2];
      await phone.mouse.move(x, y);
      await phone.mouse.down();
      await phone.mouse.move(x, y + 60, { steps: 2 });
      await phone.mouse.move(x, y - 120, { steps: 6 });
      await phone.mouse.up();
    }),
  );
  for (let n = 1; n <= 8; n++) await expect(page.locator(`#creel-${n}`)).toHaveAttribute('data-line', /air|out|bite|fight/);
});

test('the keyboard casts and winds, and the length of the game is remembered', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByLabel('Time').selectOption('1');
  await page.reload();
  await expect(page.getByLabel('Time')).toHaveValue('1');
  await page.keyboard.press('Enter');
  await expect(page.locator('#clock-title')).toHaveText('1:00', { timeout: 10_000 });
  await page.keyboard.press('Space');
  await expect(page.locator('#hint')).toHaveText('Space to let go');
  await page.keyboard.press('Space');
  const creel = page.locator('#creel-1');
  await expect(creel).toHaveAttribute('data-line', 'out', { timeout: 5000 });
  await page.keyboard.down('ArrowDown');
  await expect(async () => {
    await page.keyboard.down('ArrowDown');
    await expect(creel).toHaveAttribute('data-line', 'in', { timeout: 20 });
  }).toPass({ timeout: 20_000, intervals: [30] });
  await page.keyboard.up('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('two people fish from the lobby', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const phones: Page[] = [];
  for (const name of ['Ana', 'Ben']) {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(root(phone)).toHaveClass(/is-linked/, { timeout: 15_000 });
    phones.push(phone);
  }
  const [ana] = phones;
  await ana!.getByRole('button', { name: 'Fishing' }).click();
  await ana!.getByRole('button', { name: '1', exact: true }).click();
  await ana!.getByRole('button', { name: 'Start Fishing' }).click();
  await expect(page.locator('#card-title')).toHaveText('Pick up your fishing rods');
  for (const phone of phones) await phone.frameLocator('#frame iframe').locator('#phone-pickup').click();
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  const lake = page.frameLocator('#frame iframe');
  await expect(lake.locator('#creel-1')).toContainText('Ana');
  await expect(lake.locator('#creel-2')).toContainText('Ben');
  await expect(lake.locator('#panel')).toBeHidden();
  await expect(ana!.frameLocator('#frame iframe').locator('#phone')).toHaveAttribute('data-line', 'in', { timeout: 10_000 });

  // The length the host chose, and a clock that stands still while their menu is open.
  const clock = lake.locator('#clock-title');
  await page.bringToFront();
  await expect(clock).toHaveText(/^0:5\d$/, { timeout: 10_000 });
  await ana!.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.locator('#card-title')).toHaveText('Paused');
  const stopped = await clock.textContent();
  await page.waitForTimeout(1500);
  expect(await clock.textContent()).toBe(stopped);
  await ana!.getByRole('button', { name: 'Carry on' }).click();
  await expect(clock).not.toHaveText(stopped!);
});
