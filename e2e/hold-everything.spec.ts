import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/hold-everything/';
const KEY = 'plokmin:hold-everything';
/** Little time to draw, so that a whole session fits in a test. */
const QUICK = 'seconds=5';
const remember = (page: Page, kept: object) => page.addInitScript(([key, text]) => localStorage.setItem(key!, text!), [KEY, JSON.stringify(kept)]);
/** The same jobs every time, and none of them lets a scribble get away with it. */
const sameJobs = (to: Page | BrowserContext) => to.addInitScript(() => location.pathname.includes('hold-everything') && (Math.random = () => 0.37));
const news = (page: Page) => page.locator('#news');

/** On with it, whatever it is. */
async function hurry(page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('hurry');
  await page.keyboard.press('Enter');
}

/** Where a place in the kitchen is on a canvas that only has the job on it, as on a phone, or a wide one. The floor is at 0. */
const spotIn = (box: { x: number; y: number; width: number; height: number }) => {
  const s = Math.min(box.width / 10.6, box.height / 11.9);
  return (x: number, y: number): [number, number] => [box.x + box.width / 2 + x * s, box.y + box.height + (y - 1.2) * s];
};
async function draw(page: Page, at: (x: number, y: number) => [number, number], ...spots: [number, number][]): Promise<void> {
  await page.mouse.move(...at(...spots[0]!));
  await page.mouse.down();
  for (const spot of spots.slice(1)) await page.mouse.move(...at(...spot), { steps: 6 });
  await page.mouse.up();
}

test('somebody alone practises: nothing holds without a line, and a cover over the egg does', async ({ page }) => {
  test.setTimeout(75_000);
  await remember(page, { job: 'roof', level: 1 });
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Practise', exact: true }).click();
  await expect(news(page)).toContainText('Bad weather');
  const at = spotIn((await page.locator('#kitchen').boundingBox())!);
  // The first touch only ends the looking, and the clock waits for the next.
  await page.waitForTimeout(600);
  await page.mouse.click(...at(4, -9));
  await draw(page, at, [3.4, -9.6], [4.2, -9.6]);
  await expect(news(page)).toContainText('Your last lines are still there', { timeout: 20_000 });
  await expect(news(page)).toContainText('Bad weather', { timeout: 10_000 });
  await page.waitForTimeout(2200);
  await draw(page, at, [-2.6, -0.4], [-2, -3], [0, -4.2], [2, -3], [2.6, -0.4]);
  await expect(news(page)).toContainText('Another one like it', { timeout: 20_000 });
});

test('two people draw on one tablet at the same time, until the eggs are gone, and get a fridge', async ({ page }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({ width: 820, height: 1100 });
  await remember(page, { people: 2, feel: QUICK });
  await sameJobs(page);
  await page.goto(PAGE);
  await expect(page.getByText('Two fingers at once')).toBeVisible();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  // Both at once, out of harm's way, so that it always goes wrong.
  const scribble = () =>
    page.locator('#kitchen').evaluate(async (canvas) => {
      canvas.setPointerCapture = () => undefined;
      const say = (type: string, id: number, x: number, y: number) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
      for (const id of [1, 2]) say('pointerdown', id, id * 250, 260);
      for (let i = 1; i < 6; i++) for (const id of [1, 2]) say('pointermove', id, id * 250 + i * 8, 260);
      for (const id of [1, 2]) say('pointerup', id, id * 250 + 40, 260);
    });
  const again = page.getByRole('button', { name: 'Once more' });
  await expect(async () => {
    if (await again.isVisible()) return;
    await scribble();
    await hurry(page);
    throw new Error('not yet');
  }).toPass({ timeout: 60_000, intervals: [50] });
  // It may have ended while the palette was open.
  if (await page.locator('.palette').isVisible()) await page.keyboard.press('Escape');
  await expect(page.locator('#end-text')).toContainText(/[01] of 6 jobs done, [56] eggs fried/);
  await expect(page.locator('#awards')).toContainText('Blue');
  await expect(page.locator('#fridge canvas')).toBeVisible();
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Keep the picture' }).click();
  expect((await saved).suggestedFilename()).toBe('hold-everything.png');
  await again.click();
  await expect(page.locator('#end')).toBeHidden();
});

test('it can be paused, shows one way to do it, and can be left', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Wobbly table' }).click();
  await page.getByRole('button', { name: 'Practise', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Holding' })).toBeVisible();
  await page.getByRole('button', { name: 'Show me one way' }).click();
  await expect(page.locator('#hold')).toBeHidden();
  await page.getByRole('button', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
});

test('the feel can be tuned with sliders and as text, and stays', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Tune the feel' }).first().click();
  const ink = page.getByRole('slider', { name: 'Ink', exact: true });
  await expect(ink).toHaveValue('1');
  await ink.focus();
  await page.keyboard.press('ArrowRight');
  const text = page.getByLabel('Feel as text');
  await expect(text).toHaveValue('ink=1.05');
  await text.fill('glue=0.8 ink=90');
  await page.getByRole('button', { name: 'Use' }).click();
  await expect(ink).toHaveValue('2');
  await page.reload();
  await page.getByRole('button', { name: 'Tune the feel' }).first().click();
  await expect(text).toHaveValue('ink=2 glue=0.8');
  await page.getByRole('button', { name: 'Back to usual' }).click();
  await expect(text).toHaveValue('');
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

  test('two people lose every egg together, and both get the picture', async ({ page, context }) => {
    test.setTimeout(120_000);
    await sameJobs(context);
    await page.goto('./tools/lobby/');
    await page.evaluate(([key, text]) => localStorage.setItem(key!, text!), [KEY, JSON.stringify({ feel: QUICK })]);
    await expect(page.locator('#code span')).toHaveCount(4);
    const ana = await enter(page, context, 'Ana');
    const ben = await enter(page, context, 'Ben');
    await ana.locator('.choice', { hasText: 'Hold Everything' }).click();
    await ana.getByRole('button', { name: 'Start Hold Everything' }).click();
    const title = (p: Page) => inside(p).locator('#pad-title');
    await expect(title(ana)).toHaveText('Draw!', { timeout: 25_000 });
    const at = spotIn((await inside(ana).locator('#pad').boundingBox())!);
    await Promise.all([draw(ana, at, [-4, -9], [-3, -9]), draw(ben, at, [3, -9], [4, -9])]);
    await expect(title(ana)).toHaveText('Hands off!', { timeout: 10_000 });
    await expect(inside(ben).locator('#pad-text')).toContainText('Once more, all together. 5 eggs left.', { timeout: 20_000 });

    // Through the rest with what the host has in the menu.
    await page.bringToFront();
    await expect(async () => {
      if (await inside(page).locator('#fridge canvas').isVisible()) return;
      await ana.getByRole('button', { name: 'Menu', exact: true }).filter({ visible: true }).click({ timeout: 2000 });
      await ana.getByRole('button', { name: 'Don’t wait any longer' }).click({ timeout: 2000 });
      throw new Error('not yet');
    }).toPass({ timeout: 90_000, intervals: [50] });
    await expect(inside(page).locator('#end-text')).toContainText(/[01] of 6 jobs done, [56] eggs fried/);
    await expect(inside(page).locator('#awards')).toContainText('Ben');
    await expect(inside(page).getByRole('button', { name: 'Once more' })).toBeHidden();
    for (const p of [ana, ben]) await expect(inside(p).getByRole('img', { name: 'The fridge' })).toBeVisible({ timeout: 10_000 });
    // Then the lobby has the screen again.
    await expect(page.locator('#card')).toBeVisible({ timeout: 25_000 });
  });
});
