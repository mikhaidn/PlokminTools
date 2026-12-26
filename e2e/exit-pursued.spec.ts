import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakePads, hold, press } from './pads.ts';

const PAGE = './tools/exit-pursued/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

async function join(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:exit-pursued:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 844, height: 390 });
  await phone.goto(`${page.url()}#foil=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#player-link')).toHaveText(`Connected as ${name}`, { timeout: 15_000 });
  return phone;
}
const stage = (page: Page) => page.locator('.stage');
const title = (page: Page) => page.locator('#call-title');

test('alone on the keyboard you rehearse with the understudy', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator('#who')).toContainText('Understudy');
  await page.getByLabel('Understudy').selectOption('keen');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Player 1 & Understudy');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await expect(title(page)).toHaveText('En garde!');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Understudy')).toHaveValue('keen');
});

test('two people share a keyboard, until one of them gets away', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  await page.keyboard.press('w');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#who')).toContainText('arrow keys');
  await expect(page.getByLabel('Understudy')).toBeHidden();
  await page.getByLabel('Sets').selectOption('3');
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  // Player 2 only ever runs for the wrong side. Player 1 goes the same way, lunging and jumping.
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('d');
  await expect(async () => {
    await page.keyboard.press('f', { delay: 60 });
    await page.waitForTimeout(250);
    await page.keyboard.press(' ', { delay: 200 });
    await page.waitForTimeout(150);
    await expect(stage(page)).toHaveAttribute('data-phase', 'over', { timeout: 1 });
  }).toPass({ timeout: 60_000, intervals: [0] });
  await expect(title(page)).toHaveText('Player 1 wins');
  await expect(title(page)).toHaveText('Exit, pursued');
  await expect(page.getByRole('heading', { name: 'Player 1 got away' })).toBeVisible({ timeout: 10_000 });
});

test('two phones: a thrown sword gives the right of way', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  const ana = await join(page, context, 'Ana');
  await expect(page.locator('#who')).toContainText('Ana');
  await expect(ana.locator('#pad-title')).toHaveText('You’re on');
  const ben = await join(page, context, 'Ben');
  await expect(ana.locator('#pad-detail')).toHaveText('Against Ben');
  await ana.getByRole('button', { name: 'Curtain up' }).click();
  await expect(title(page)).toHaveText('Ana & Ben');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });

  // Ben’s blade is in the middle, so a high one gets past it.
  const row = (await ana.locator('.height[data-guard="2"]').boundingBox())!;
  await ana.mouse.move(row.x + 60, row.y + row.height / 2);
  await ana.mouse.down();
  await expect(ana.locator('.height.is-held')).toContainText('High');
  await ana.mouse.move(row.x + 200, row.y + row.height / 2, { steps: 3 });
  await ana.mouse.up();
  await expect(page.locator('#track .is-open')).toHaveText(/Ana/);
  await expect(ana.locator('#pad-title')).toHaveText('Run!');
  await expect(ana.locator('.blade')).toContainText('No sword!');
  await expect(ben.locator('#pad-title')).toHaveText('Stop them!', { timeout: 10_000 });
  await expect(ben.locator('.blade')).toContainText('Tap a height to lunge');
  // Ben has a button for it, too. Ana stands there with no blade to stop it.
  await ben.locator('.toss').click();
  await expect(ben.locator('.toss')).toHaveText('No sword!');
  await expect(page.locator('#track .is-open')).toHaveText(/Ben/);
});

test.describe('on one phone alone', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  test('both thumbs are on the play itself', async ({ page }) => {
    await page.goto(PAGE);
    await page.getByRole('button', { name: 'Rehearse' }).tap();
    await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
    const box = async (of: string) => (await page.locator(of).boundingBox())!;
    const [feet, low] = [await box('#thumbs .feet'), await box('#thumbs .height[data-guard="0"]')];
    const touch = await page.context().newCDPSession(page);
    const send = (type: string, ...touchPoints: { x: number; y: number; id: number }[]) => touch.send('Input.dispatchTouchEvent' as never, { type, touchPoints } as never);
    const foot = { x: feet.x + 70, y: feet.y + 90, id: 1 };
    const sword = { x: low.x + 60, y: low.y + low.height / 2, id: 2 };
    await send('touchStart', foot);
    await send('touchMove', { ...foot, x: foot.x - 28 });
    await expect(page.locator('.cross')).toHaveAttribute('data-going', 'left');
    // The other thumb at the same time.
    await send('touchStart', { ...foot, x: foot.x - 28 }, sword);
    await expect(page.locator('.height.is-held')).toContainText('Low');
    await expect(page.locator('.cross')).toHaveAttribute('data-going', 'left');
    await send('touchEnd');
    await expect(page.locator('.feet.is-held')).toHaveCount(0);
  });
});

test('the lobby puts two on stage, and hears who got away', async ({ page, context }) => {
  test.setTimeout(90_000);
  await fakePads(context);
  await page.goto('./tools/lobby/');
  await press(page, 'x');
  await press(page, 'a', 1);
  await expect(page.locator('.person')).toHaveText(['Pad 1', 'Pad 2']);
  await page.locator('.world', { hasText: 'Exit, Pursued' }).click();
  await expect(page.locator('.world.is-ahead')).toContainText('Exit, Pursued');
  // Into its settings, for the short one.
  await press(page, 'x');
  await press(page, 'left');
  await expect(page.locator('#pad-menu .is-marked')).toHaveText('Sets3');
  await press(page, 'b');
  await press(page, 'a');
  await expect(page.locator('#pad-help')).toContainText('A: lunge');
  await press(page, 'a');
  await press(page, 'a', 1);
  await expect(page.locator('#card')).toBeHidden();

  const play = page.frameLocator('#frame iframe');
  await expect(play.locator('.stage')).toHaveAttribute('data-phase', 'play', { timeout: 20_000 });
  await expect(play.locator('#track')).toContainText('Pad 1');
  await hold(page, { left: [1, 0] }, 1);
  await expect(async () => {
    await hold(page, { left: [1, 0], keys: ['a'] });
    await hold(page, { left: [1, 0] });
    await page.waitForTimeout(200);
    await hold(page, { left: [1, 0], keys: ['x'] });
    await page.waitForTimeout(150);
    await hold(page, { left: [1, 0] });
    await page.waitForTimeout(100);
    await expect(play.locator('.stage')).toHaveAttribute('data-phase', 'over', { timeout: 1 });
  }).toPass({ timeout: 60_000, intervals: [0] });
  await expect(page.locator('#card-title')).toHaveText('Pad 1 wins', { timeout: 15_000 });
  await expect(page.locator('.person', { hasText: 'Pad 1' }).locator('.wins')).toHaveText('1 win');
});
