import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Everything on the one phone in your hand: no code to scan, no second device.
test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

type XY = readonly [x: number, y: number];

/** Real touches, one finger per path, all moving at once. The last stop is where they lift. */
async function touch(page: Page, paths: readonly (readonly XY[])[], ms = 90): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const at = (i: number) => paths.map((p, id) => ({ x: p[i]![0], y: p[i]![1], id }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i < paths[0]!.length; i++) {
    await page.waitForTimeout(ms / paths[0]!.length);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const line = ([x0, y0]: XY, [x1, y1]: XY): XY[] => Array.from({ length: 7 }, (_, i) => [x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6]);

test('tennis: a swipe on the court is a swing, and so is a tap', async ({ page }) => {
  await page.goto('./tools/return-machine/');
  await expect(page.locator('#phone-state')).toHaveText('Swipe to play');
  await expect(page.getByText('Swipe anywhere on the court')).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).tap();
  const stage = page.locator('.stage');
  await expect(stage).toHaveAttribute('data-phase', 'serve', { timeout: 10_000 });
  await page.waitForTimeout(600);
  await touch(page, [line([300, 500], [90, 400])]);
  await expect(page.locator('#call-detail')).toHaveText(/early|late|perfect/, { timeout: 8000 });

  await expect(page.locator('#score')).toContainText('2/10', { timeout: 8000 });
  await expect(stage).toHaveAttribute('data-phase', 'serve', { timeout: 8000 });
  await page.waitForTimeout(600);
  await page.touchscreen.tap(200, 450);
  await expect(page.locator('#call-detail')).toHaveText(/early|late|perfect/, { timeout: 8000 });
});

test('kendo: starts with sparring, and a swipe cuts', async ({ page }) => {
  await page.goto('./tools/kendo/');
  await expect(page.getByRole('heading', { name: 'Spar with Sensei' })).toBeVisible();
  await page.getByRole('button', { name: 'Quick cuts' }).tap();
  await page.getByRole('button', { name: 'Start' }).tap();
  await expect(page.locator('.stage')).toHaveAttribute('data-phase', 'target', { timeout: 10_000 });
  await page.waitForTimeout(150);
  await touch(page, [line([200, 200], [205, 480])]);
  await expect(page.locator('#call-title')).toHaveText(/^\d+ ms$|^Wrong way$/);
});

test('kendo: two people share one phone, each on their own half', async ({ page }) => {
  await page.goto('./tools/kendo/');
  await page.getByRole('button', { name: 'Duel for two' }).tap();
  await page.getByRole('button', { name: 'Start' }).tap();
  const call = page.locator('#call-title');
  await expect(call).toHaveText('Begin!', { timeout: 10_000 });
  // At the same moment.
  await touch(page, [line([100, 250], [100, 450]), line([290, 250], [290, 450])]);
  await expect(call).toHaveText('Clash');
  await expect(call).toBeHidden();
  // Player 2's finger rests at the top of their half while player 1 cuts down into it.
  const rest: XY = [290, 120];
  // Both fingers stay on the glass well after the swipe, which mustn't hold the cut back.
  await Promise.all([
    expect(call).toHaveText('Blocked'),
    touch(page, [[...Array<XY>(6).fill([100, 250]), ...line([100, 250], [100, 450]), ...Array<XY>(12).fill([100, 450])], Array<XY>(25).fill(rest)], 1200),
  ]);
});

test('bowling: flick up the lane, alone or passing the phone around', async ({ page }) => {
  await page.goto('./tools/bowling/');
  await expect(page.getByRole('heading', { name: 'Just you' })).toBeVisible();
  await page.getByLabel('Players').selectOption('2');
  await page.getByRole('button', { name: 'Start' }).tap();
  const lane = page.locator('#lane-1');
  await expect(page.locator('#hint-1')).toHaveText('Player 1: Flick up the lane to bowl');

  // Down the lane isn't a throw. Up it is.
  await touch(page, [line([195, 300], [195, 500])]);
  await expect(lane).toHaveAttribute('data-phase', 'ready');
  await touch(page, [line([195, 500], [197, 220])]);
  await expect(lane).toHaveAttribute('data-phase', 'rolling');
  await expect(page.locator('#call-1')).toContainText(/pins|Strike|Split/, { timeout: 12_000 });

  // From far to the right, leaning right: the gutter.
  await expect(lane).toHaveAttribute('data-phase', 'ready', { timeout: 10_000 });
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Step right' }).tap();
  await touch(page, [line([195, 500], [260, 260])]);
  await expect(page.locator('#call-1')).toContainText('Gutter ball', { timeout: 12_000 });
});

test('bowling: with a lane each, a finger bowls on the lane it touches', async ({ page }) => {
  await page.goto('./tools/bowling/');
  await page.getByRole('button', { name: 'A lane each' }).tap();
  await page.getByLabel('Players').selectOption('2');
  await page.getByRole('button', { name: 'Start' }).tap();
  await page.locator('#lane-2').getByRole('button', { name: 'Step left' }).tap();
  await touch(page, [line([195, 640], [195, 420])]);
  await expect(page.locator('#lane-2')).toHaveAttribute('data-phase', 'rolling');
  await expect(page.locator('#lane-1')).toHaveAttribute('data-phase', 'ready');
});

test('fishing: a swipe casts, and a finger winds the reel', async ({ page }) => {
  await page.goto('./tools/fishing/');
  await page.getByRole('button', { name: 'Start' }).tap();
  const hint = page.locator('#hint');
  await expect(hint).toHaveText('Pull down, then flick up to cast', { timeout: 10_000 });
  await touch(page, [line([195, 420], [200, 200])]);
  const creel = page.locator('#creel-1');
  await expect(creel).toHaveAttribute('data-line', /out|bite|fight/, { timeout: 5000 });
  const reel = (await page.locator('#deck-dial').boundingBox())!;
  const r = reel.width / 2;
  const round = Array.from({ length: 60 }, (_, i): XY => [reel.x + r + Math.cos(i * 0.7) * r * 0.7, reel.y + r + Math.sin(i * 0.7) * r * 0.7]);
  await expect(async () => {
    if ((await creel.getAttribute('data-line')) !== 'in') await touch(page, [round], 1500);
    expect(await creel.getAttribute('data-line')).toBe('in');
  }).toPass({ timeout: 25_000, intervals: [50] });
});

test('mini golf: pull back on the green, alone or passing the phone around', async ({ page }) => {
  await page.goto('./tools/mini-golf/');
  await expect(page.getByRole('heading', { name: 'Just you' })).toBeVisible();
  await page.getByLabel('Players').selectOption('2');
  await page.getByRole('button', { name: 'Start' }).tap();
  await expect(page.locator('#hint-1')).toHaveText('Player 1: Pull back anywhere and let go', { timeout: 15_000 });
  await page.getByRole('button', { name: 'Turn right' }).tap();
  // Pushing isn't a putt. Pulling is.
  await touch(page, [line([195, 400], [195, 250])]);
  await expect(page.locator('#pane-1')).toHaveAttribute('data-phase', 'ready');
  await touch(page, [line([195, 300], [195, 360])]);
  await expect(page.locator('#board tr').first().locator('.putts')).toHaveText('1');
  await expect(page.locator('#hint-1')).toContainText('Player 2:', { timeout: 15_000 });
});
