import type { BrowserContext, Page } from '@playwright/test';
import { newClimb } from '../tools/meltdown/climb.ts';
import { PEAK } from '../tools/meltdown/peak.ts';
import { fresh, withClimb } from '../tools/meltdown/progress.ts';
import { standing } from '../tools/meltdown/swing.ts';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/meltdown/';
const height = async (page: Page) => parseInt((await page.locator('#height').textContent()) ?? '', 10);
/** Puts him somewhere on the Peak, as if he had climbed there. */
const placed = (page: Page, x: number, y: number, up: number) =>
  page.addInitScript(
    (text) => localStorage.getItem('plokmin:meltdown') ?? localStorage.setItem('plokmin:meltdown', text),
    JSON.stringify(withClimb({ ...fresh(), mountain: 'peak' }, { ...newClimb(PEAK), s: standing(x, y), rest: up, best: up, ticks: 1200 })),
  );

test('the hammer follows the mouse, and pushing down throws him up', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.getByRole('group', { name: 'How to swing' })).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel')).toBeHidden();
  const box = (await page.locator('#mountain').boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.6];
  await expect(async () => {
    await page.mouse.move(x, y - 20);
    await page.waitForTimeout(300);
    await page.mouse.move(x + 5, box.y + box.height - 5);
    await expect.poll(() => height(page), { timeout: 700, intervals: [30] }).toBeGreaterThan(0);
  }).toPass();
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('a fall is reported, and leaving in the middle of one doesn’t help', async ({ page }) => {
  await placed(page, -2, 12, 11);
  await page.goto(PAGE);
  await expect(page.locator('#panel-title')).toHaveText('11 m up');
  await page.getByRole('button', { name: 'Keep climbing' }).click();
  await expect.poll(() => height(page), { intervals: [20] }).toBeLessThan(10);
  await page.reload();
  await expect(page.locator('#panel-title')).not.toHaveText('11 m up');
  await page.getByRole('button', { name: 'Keep climbing' }).click();
  await expect(page.locator('#call-title')).toHaveText('11 m down');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel-title')).toHaveText('Back in the meadow');
  await expect(page.locator('#panel-text')).toContainText('1 fall');
  await page.getByRole('button', { name: 'Start over' }).click();
  await page.getByRole('button', { name: 'Yes, back to the meadow' }).click();
  await expect(page.locator('#panel-title')).toHaveText('Spring has come to the meadow');
});

test('each mountain keeps its own place', async ({ page }) => {
  await placed(page, 2.4, 15.9, 15);
  await page.goto(PAGE);
  await expect(page.locator('#panel-title')).toHaveText('15 m up');
  await page.getByText('Nursery Slope').click();
  await expect(page.locator('#panel-title')).toHaveText('Spring has come to the meadow');
  await expect(page.locator('#panel-text')).toContainText('10 m up');
  await page.reload();
  await expect(page.getByRole('radio', { name: /Nursery Slope/ })).toBeChecked();
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('mountain peak');
  await page.keyboard.press('Enter');
  await expect(page.locator('#panel-title')).toHaveText('15 m up');
});

test('standing at the top is the end of it', async ({ page }) => {
  await placed(page, 11, 28.9, 24);
  await page.goto(PAGE);
  await page.keyboard.press('Enter');
  await expect(page.locator('#call-title')).toHaveText('Cold at last');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel-text')).toContainText('All the way up in 0:1');
  await page.getByRole('button', { name: 'Climb it again' }).click();
  await expect.poll(() => height(page)).toBe(0);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });

  test('dragging anywhere swings the hammer', async ({ page }) => {
    await page.goto(PAGE);
    await page.getByRole('button', { name: 'Climb' }).tap();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    // Far away from him, at the bottom of the screen.
    await expect(async () => {
      await touch('touchStart', 60, 450);
      for (let y = 450; y <= 640; y += 38) await touch('touchMove', 60, y);
      await expect.poll(() => height(page), { timeout: 700, intervals: [30] }).toBeGreaterThan(0);
      await touch('touchEnd', 0, 0);
      await touch('touchStart', 60, 600);
      for (let y = 600; y >= 450; y -= 38) await touch('touchMove', 60, y);
      await touch('touchEnd', 0, 0);
    }).toPass();
  });

  test('pointing sends the hammer towards the finger', async ({ page }) => {
    await page.goto(PAGE);
    await page.locator('#scheme').getByText('Point', { exact: true }).tap();
    await page.getByRole('button', { name: 'Climb' }).tap();
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    // No dragging at all: a tap above him, and one below him throws him up.
    await expect(async () => {
      await touch('touchStart', 200, 250);
      await page.waitForTimeout(300);
      await touch('touchEnd', 0, 0);
      await touch('touchStart', 200, 640);
      await expect.poll(() => height(page), { timeout: 700, intervals: [30] }).toBeGreaterThan(0);
      await touch('touchEnd', 0, 0);
    }).toPass();
  });

  test('tilting swings it too, from however the phone is held', async ({ page }) => {
    await page.goto(PAGE);
    const hold = (beta: number, gamma = 0) =>
      page.evaluate(([beta, gamma]) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 20, beta, gamma })), [beta, gamma] as const);
    await page.locator('#scheme').getByText('Tilt').tap();
    await page.getByRole('button', { name: 'Climb' }).tap();
    await expect(async () => {
      await hold(50);
      await expect(page.getByRole('button', { name: 'Recenter' })).toBeVisible({ timeout: 100 });
    }).toPass();
    await expect(async () => {
      await hold(50);
      await page.waitForTimeout(300);
      // The top edge towards you, so the hammer goes down and he goes up.
      await hold(72);
      await expect.poll(() => height(page), { timeout: 700, intervals: [30] }).toBeGreaterThan(0);
    }).toPass();
    // Held like this from now on: the hammer comes back to the middle, and he stands on the ground.
    await page.getByRole('button', { name: 'Recenter' }).tap();
    await expect.poll(() => height(page)).toBe(0);
  });

  test('without motion it says so, and dragging works', async ({ page }) => {
    await page.addInitScript(() => Object.assign(DeviceOrientationEvent, { requestPermission: async () => 'denied' }));
    await page.goto(PAGE);
    await page.locator('#scheme').getByText('Tilt').tap();
    await page.getByRole('button', { name: 'Climb' }).tap();
    await expect(page.locator('.toast')).toContainText('drag instead');
    await expect(page.locator('#panel')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Recenter' })).toBeHidden();
  });
});

// As in lobby.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.describe('in the lobby', () => {
  test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));
  const inside = (p: Page) => p.frameLocator('#frame iframe');

  async function enter(page: Page, context: BrowserContext, name: string): Promise<Page> {
    const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    return phone;
  }

  /** Takes over what a phone says, and writes down where it hears that everybody's hammers are. Climbing a mountain for real takes too long. */
  async function puppet(phone: Page) {
    const frame = phone.frames().find((f) => f.url().includes('/tools/meltdown/'))!;
    await frame.evaluate(() => {
      const w = window as unknown as { say(data: unknown): void; hammers: Record<number, number> };
      w.hammers = {};
      window.parent.plokminLobby!.phone!.join({
        open: (link) => void (w.say = (data) => link.send({ t: 'game', data })),
        close: () => undefined,
        message: (text) => {
          const { data } = (typeof text === 'string' ? JSON.parse(text) : text) as { data?: { k: string; at: number[][] } };
          if (data?.k === 'all') for (const [seat, , , , , hy] of data.at) w.hammers[seat!] = hy!;
        },
      });
    });
    let t = 1e6;
    return {
      stands: (rest: number, top = false) =>
        frame.evaluate((said) => (window as unknown as { say(data: unknown): void }).say(said), { k: 'at', t: (t += 100), x: 11, y: rest + 0.82, hx: 12, hy: rest + 1.5, rest, best: 18, falls: 1, top }),
      hammer: (seat: number) => frame.evaluate((seat) => (window as unknown as { hammers: Record<number, number> }).hammers[seat], seat),
    };
  }

  test('everybody climbs the same mountain, and the first at the top wins', async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.goto('./tools/lobby/');
    await expect(page.locator('#code span')).toHaveCount(4);
    const ana = await enter(page, context, 'Ana');
    await page.bringToFront();
    await page.mouse.move(700, 600);
    await page.mouse.move(720, 620);
    await page.getByRole('button', { name: 'Play with the keyboard', exact: true }).click();
    await ana.locator('.choice', { hasText: 'Meltdown' }).click();
    await ana.getByRole('button', { name: 'Timber (medium)' }).click();
    await ana.getByRole('button', { name: 'Start Meltdown' }).click();
    const ladder = inside(page).locator('#ladder li');
    // Held until it is noticed: on a busy computer a tap is over before anybody looks.
    await expect(page.locator('#pad-help')).toBeVisible({ timeout: 15_000 });
    await page.keyboard.down('f');
    await expect(page.locator('#card')).toBeHidden({ timeout: 15_000 });
    await page.keyboard.up('f');
    await expect(ladder).toHaveText(['1Ana0 m', '1WASD0 m']);
    await expect(inside(page).locator('.panel, .app-header').filter({ visible: true })).toHaveCount(0);
    await expect(inside(page).locator('#race-clock')).toHaveText('4:58', { timeout: 15_000 });

    // Ana's own snowman is on her phone, and follows her finger there.
    await ana.bringToFront();
    await inside(ana).getByRole('button', { name: 'Point' }).click();
    const canvas = inside(ana).locator('#own-mountain');
    const point = (type: string, x: number, y: number) =>
      canvas.evaluate((el, [type, x, y]) => {
        el.setPointerCapture = () => undefined;
        el.dispatchEvent(new PointerEvent(type, { pointerId: 3, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
      }, [type, x, y] as const);
    await expect(async () => {
      await point('pointerdown', 200, 250);
      await ana.waitForTimeout(300);
      await point('pointermove', 200, 690);
      await expect.poll(async () => parseInt((await inside(ana).locator('#own-height').textContent())!, 10), { timeout: 700, intervals: [30] }).toBeGreaterThan(0);
    }).toPass();

    // The host's menu stops everybody, and the clock.
    await ana.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.bringToFront();
    await page.waitForTimeout(300);
    const before = await inside(page).locator('#race-clock').textContent();
    await page.waitForTimeout(1300);
    await expect(inside(page).locator('#race-clock')).toHaveText(before!);
    await ana.bringToFront();
    await ana.getByRole('button', { name: 'Carry on' }).click();

    // Somebody who comes in now starts at the bottom, and sees where the others are.
    const ben = await enter(page, context, 'Ben');
    await expect(inside(ben).locator('#own-height')).toHaveText('0 m', { timeout: 15_000 });
    await expect(ladder).toHaveCount(3);
    const his = await puppet(ben);

    // The keys swing the hammer of whoever has no phone.
    await page.bringToFront();
    await page.keyboard.down('w');
    await expect.poll(() => his.hammer(1)).toBeGreaterThan(2.3);
    await page.keyboard.up('w');
    await expect.poll(() => his.hammer(1)).toBeLessThan(1.6);

    await his.stands(12);
    await expect(ladder.first()).toHaveText('1Ben12 m');
    await his.stands(4);
    await expect(inside(page).locator('#call-title')).toHaveText('Ben: 8 m down');
    await his.stands(18, true);
    await expect(inside(page).locator('#call-title')).toHaveText('Ben is cold at last');
    await ana.bringToFront();
    await expect(inside(ana).locator('#own-text')).toHaveText('Ben won');
    await page.bringToFront();
    await expect(page.locator('#card-title')).toContainText('Ben', { timeout: 10_000 });
  });
});
