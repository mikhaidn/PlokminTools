import type { BrowserContext, Frame, Page } from '@playwright/test';
import { readRecording } from '../src/motion/record.ts';
import { expect, test } from './fixtures.ts';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(async ({ context }) => {
  await context.routeWebSocket(/^wss:/, () => {});
  await context.grantPermissions(['accelerometer', 'gyroscope', 'clipboard-read', 'clipboard-write']);
});

type Stop = readonly [left: number, up: number, roll: number, ms: number];

/** Moves the phone through these attitudes (degrees), reporting what its sensors would. */
async function move(phone: Page | Frame, from: Stop, stops: readonly Stop[]): Promise<void> {
  await phone.evaluate(
    async ([from, stops]) => {
      let at = from;
      for (const to of stops) {
        const start = performance.now();
        let last = { k: 0, now: start };
        while (last.k < 1) {
          await new Promise((r) => setTimeout(r, 12));
          const now = performance.now();
          const x = Math.min(1, (now - start) / to[3]);
          const k = x * x * (3 - 2 * x);
          const [left, up, roll] = [0, 1, 2].map((i) => at[i]! + (to[i]! - at[i]!) * k) as [number, number, number];
          const travelled = Math.hypot(to[0] - at[0], to[1] - at[1], to[2] - at[2]) * (k - last.k);
          window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: (left + 720) % 360, beta: up, gamma: roll }));
          window.dispatchEvent(new DeviceMotionEvent('devicemotion', { rotationRate: { alpha: (travelled * 1000) / Math.max(1, now - last.now), beta: 0, gamma: 0 }, interval: 16 }));
          last = { k, now };
        }
        at = to;
      }
    },
    [from, stops] as const,
  );
}

const READY: Stop = [0, 10, 0, 750];
/** Racket back, through the ball with a climb and a roll of the wrist, and back in front. */
const swing = (phone: Page | Frame) => move(phone, READY, [READY, [-60, 10, 0, 330], [90, 35, 60, 260], [90, 35, 60, 750]]);
const underarm = (phone: Page | Frame) => move(phone, READY, [READY, [0, -125, 0, 500], [0, 20, 0, 400], [0, 20, 0, 750]]);

async function pair(page: Page, context: BrowserContext, hash: string, room: string): Promise<Page> {
  const secret = await page.evaluate((key) => sessionStorage.getItem(key), room);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#${hash}=${secret}`);
  await expect(phone.locator('#phone-link')).toContainText('Connected', { timeout: 15_000 });
  await phone.locator('#phone-pickup').click();
  await move(phone, READY, [READY]);
  await phone.getByRole('button', { name: 'It’s pointing at the' }).click();
  return phone;
}

test('tennis learns a normal swing, keeps it, and hands over a recording', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('./tools/return-machine/');
  const phone = await pair(page, context, 'racket', 'plokmin:return-machine:room');
  await phone.getByRole('button', { name: 'Tune my swing' }).click();
  await expect(phone.getByRole('button', { name: 'Copy my last swings' })).toBeHidden();
  await phone.getByRole('button', { name: 'Start: 4 normal swings' }).click();
  for (const n of [1, 2, 3]) {
    await swing(phone);
    await expect(phone.getByRole('heading', { name: `${n} of 4` })).toBeVisible();
  }
  await swing(phone);
  await expect(phone.getByRole('heading', { name: 'Tuned to your swing' })).toBeVisible();
  await expect(phone.locator('.phone-learned')).toContainText(/Your wrist rolls about \d+° by itself/);

  await phone.getByRole('button', { name: 'Copy my last swings' }).click();
  await expect(phone.locator('.toast')).toContainText('Copied');
  const code = await phone.evaluate(() => navigator.clipboard.readText());
  const { game, feel, moves } = readRecording(code);
  expect(game).toBe('racket');
  expect(feel).toMatchObject({ peak: expect.any(Number) });
  expect(moves).toHaveLength(4);

  // Back in the game, the same swing goes to the screen, and the recording knows what it was taken for.
  await phone.getByRole('button', { name: 'Play', exact: true }).click();
  await swing(phone);
  await phone.getByRole('button', { name: 'Tune my swing' }).click();
  await phone.getByRole('button', { name: 'Copy my last swings' }).click();
  await expect.poll(async () => readRecording(await phone.evaluate(() => navigator.clipboard.readText())).moves.at(-1)!.made[0]).toMatch(/^swing power 0\.[3-8]\d lift -?0\.\d\d curve -?0\.0/);

  // Remembered after a reload, until it is forgotten.
  await phone.reload();
  await phone.locator('#phone-pickup').click();
  await move(phone, READY, [READY]);
  await phone.getByRole('button', { name: 'It’s pointing at the' }).click();
  await phone.getByRole('button', { name: 'Tune my swing' }).click();
  await expect(phone.getByRole('heading', { name: 'Tuned to your swing' })).toBeVisible();
  await phone.getByRole('button', { name: 'Forget it' }).click();
  await expect(phone.getByRole('heading', { name: 'Make it fit your swing' })).toBeVisible();
});

test('bowling says what was missing, then learns a throw', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('./tools/bowling/');
  const phone = await pair(page, context, 'ball', 'plokmin:bowling:room');
  await phone.getByRole('button', { name: 'Tune my throw' }).click();
  await phone.getByRole('button', { name: 'Start: 3 normal throws' }).click();
  await move(phone, READY, [READY, [0, -80, 0, 400], [0, 10, 0, 400], [0, 10, 0, 750]]);
  await expect(phone.getByText('Swing back past your leg, then forward', { exact: true })).toBeVisible();
  for (let n = 0; n < 3; n++) await underarm(phone);
  await expect(phone.getByRole('heading', { name: 'Tuned to your throw' })).toBeVisible();
  await expect(phone.locator('.phone-learned')).toContainText('You swing straight');
});

test('what is tuned in the lobby holds on the game’s own page', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto('./join/');
  await phone.getByLabel('Letters on the big screen').fill((await page.locator('#code').innerText()).replace(/\s/g, ''));
  await phone.getByLabel('Your name').fill('Ana');
  await phone.getByRole('button', { name: 'Join' }).click();
  await phone.getByRole('button', { name: 'Tennis 2 at a time' }).click();
  await phone.getByRole('button', { name: 'Start Tennis' }).click();
  const hand = phone.frameLocator('#frame iframe');
  await hand.locator('#phone-pickup').click();
  const frame = phone.frames().find((f) => f.url().includes('return-machine'))!;
  await move(frame, READY, [READY]);
  await hand.getByRole('button', { name: 'It’s pointing at the' }).click();
  await hand.getByRole('button', { name: 'Tune my swing' }).click();
  await hand.getByRole('button', { name: 'Start: 4 normal swings' }).click();
  for (let n = 0; n < 4; n++) await swing(frame);
  await expect(hand.getByRole('heading', { name: 'Tuned to your swing' })).toBeVisible();
  await hand.getByRole('button', { name: 'Copy my last swings' }).click();
  await expect(hand.locator('.toast')).toContainText('Copied');
  expect(readRecording(await phone.evaluate(() => navigator.clipboard.readText())).moves.length).toBeGreaterThan(2);

  const alone = await context.newPage();
  await alone.goto('./tools/return-machine/');
  expect(await alone.evaluate(() => localStorage.getItem('plokmin:feel'))).toContain('"racket"');
});
