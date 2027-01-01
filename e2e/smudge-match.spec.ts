import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/smudge-match/';
const KEY = 'plokmin:smudge-match';

/** Short fights, so that a whole match fits in a test. */
const QUICK = 'seconds=1.5';
const remember = (page: Page, kept: object) => page.addInitScript(([key, text]) => localStorage.setItem(key!, text!), [KEY, JSON.stringify(kept)]);
const news = (page: Page) => page.locator('#news');

/** Where a place on the page is on the screen. `reach` is how far the page goes from its middle. */
async function onPage(page: Page, reach: number): Promise<(x: number, y: number) => [number, number]> {
  const box = (await page.locator('#page').boundingBox())!;
  const s = Math.min(box.width, box.height) / (reach * 2 + 3.4);
  return (x, y) => [box.x + box.width / 2 + x * s, box.y + box.height / 2 + y * s];
}

test('somebody alone learns to drag, tap and hold, and is then shown a page with everybody’s plans on it', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Read ahead' }).click();
  const at = await onPage(page, 7.5);
  const count = page.locator('#hud-count');

  await expect(count).toHaveText('Lesson 1 of 3');
  await page.mouse.move(...at(-4, 0));
  await page.mouse.down();
  await page.mouse.move(...at(7, 0), { steps: 12 });
  await page.mouse.up();

  await expect(count).toHaveText('Lesson 2 of 3', { timeout: 15_000 });
  await page.mouse.click(...at(5, 0));

  await expect(count).toHaveText('Lesson 3 of 3', { timeout: 15_000 });
  await page.mouse.move(...at(0, 0));
  await page.mouse.down();
  await expect(count).toHaveText('Page 1 · ●●●', { timeout: 15_000 });
  await page.mouse.up();
  // It takes a moment to work out a page that can be done.
  await expect(page.locator('#hud-text')).toHaveText('Their plans are in pencil. Ruin all of them with one stroke.');

  // From now on it remembers that it has taught that.
  await page.reload();
  await page.getByRole('button', { name: 'Read ahead' }).click();
  await expect(count).toHaveText('Page 1 · ●●●');
});

test('the clock waits for somebody alone, and a wrong stroke costs a try', async ({ page }) => {
  await remember(page, { taught: true, feel: QUICK });
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Read ahead' }).click();
  await expect(page.locator('#hud-text')).not.toBeEmpty();
  await page.waitForTimeout(2500);
  await expect(page.locator('#hud-count')).toHaveText('Page 1 · ●●●');
  // Off the page, so that they only stand there, which never does it.
  for (const left of ['●●○', '●○○']) {
    await page.mouse.move(30, 700);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator('#hud-count')).toHaveText(`Page 1 · ${left}`, { timeout: 15_000 });
    await page.waitForTimeout(1100);
  }
});

test('two people on one phone each draw on their own half, and get a comic out of it', async ({ page }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({ width: 390, height: 780 });
  await remember(page, { feel: QUICK, choices: { people: 2, computers: 1, skill: 'easy', pages: 1 } });
  await page.goto(PAGE);
  await expect(page.getByText('Sit across from each other')).toBeVisible();
  await page.getByRole('button', { name: 'Fight', exact: true }).click();
  await expect(news(page)).toContainText('Page 1');
  // Both fingers at once, one on each half, for as long as it goes on.
  const draw = () =>
    page.locator('#page').evaluate(async (canvas) => {
      canvas.setPointerCapture = () => undefined;
      const say = (type: string, id: number, x: number, y: number) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
      for (const [id, y] of [[1, 585], [2, 195]] as const) say('pointerdown', id, 195, y);
      for (let i = 1; i < 12; i++) {
        await new Promise((done) => setTimeout(done, 40));
        for (const [id, y] of [[1, 585], [2, 195]] as const) say('pointermove', id, 195 + 12 * Math.sin(i), y + i * 4);
      }
      for (const [id, y] of [[1, 585], [2, 195]] as const) say('pointerup', id, 195, y);
    });
  await expect(async () => {
    await draw();
    await expect(page.getByRole('button', { name: 'Rematch' })).toBeVisible({ timeout: 200 });
  }).toPass({ timeout: 55_000 });
  await expect(page.locator('#print-title')).toContainText('the last word');
  await expect(page.locator('#print-text')).toContainText(/Bandit: \d/);
  await expect(page.locator('#comic canvas')).toBeVisible();

  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Keep this page' }).click();
  expect((await saved).suggestedFilename()).toBe('smudge-match.png');
  await page.getByRole('button', { name: 'Rematch' }).click();
  await expect(page.locator('#print')).toBeHidden();
});

test('the feel can be tuned with sliders and as text, and stays', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Tune the feel' }).first().click();
  const knock = page.getByRole('slider', { name: 'Knockback' });
  await expect(knock).toHaveValue('17');
  await knock.focus();
  await page.keyboard.press('ArrowRight');
  const text = page.getByLabel('Feel as text');
  await expect(text).toHaveValue('knock=18');
  await text.fill('ink=50 knock=900');
  await page.getByRole('button', { name: 'Use' }).click();
  await expect(knock).toHaveValue('32');
  await page.reload();
  await page.getByRole('button', { name: 'Tune the feel' }).first().click();
  await expect(text).toHaveValue('ink=50 knock=32');
  await page.getByRole('button', { name: 'Back to usual' }).click();
  await expect(text).toHaveValue('');
});

test('it can be paused, and left', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Fight', exact: true }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('heading', { name: 'Hold that thought' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#hold')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Back to the cover' }).click();
  await expect(page.getByRole('button', { name: 'Read ahead' })).toBeVisible();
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

  test('somebody draws on their phone, the computer fills the page, and everybody gets a copy of the comic', async ({ page, context }) => {
    test.setTimeout(120_000);
    await page.goto('./tools/lobby/');
    await page.evaluate(([key, text]) => localStorage.setItem(key!, text!), [KEY, JSON.stringify({ feel: QUICK })]);
    await expect(page.locator('#code span')).toHaveCount(4);
    const ana = await enter(page, context, 'Ana');
    await ana.locator('.choice', { hasText: 'Smudge Match' }).click();
    await ana.locator('fieldset, .setting, label, div').filter({ hasText: /^Pages/ }).last().getByRole('button', { name: '1', exact: true }).click();
    await ana.getByRole('button', { name: 'Start Smudge Match' }).click();
    const title = inside(ana).locator('#pad-title');
    await expect(title).toHaveText('Find yourself', { timeout: 20_000 });
    await expect(title).toHaveText('Draw!', { timeout: 10_000 });
    const pad = (await inside(ana).locator('#pad-page').boundingBox())!;
    await ana.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
    await ana.mouse.down();
    await ana.mouse.move(pad.x + pad.width / 2 + 60, pad.y + pad.height / 2, { steps: 5 });
    await ana.mouse.up();
    await expect(title).toHaveText('Eyes up', { timeout: 10_000 });

    await page.bringToFront();
    await expect(inside(page).locator('#comic canvas')).toBeVisible({ timeout: 70_000 });
    await expect(inside(page).locator('#print-text')).toContainText(/Ana: \d+ points?/);
    await expect(inside(page).locator('#print-text')).toContainText(/Ember: \d+ points?/);
    await expect(inside(page).getByRole('button', { name: 'Rematch' })).toBeHidden();
    await expect(inside(ana).getByRole('img', { name: 'The page that was printed' })).toBeVisible({ timeout: 10_000 });
    await expect(inside(ana).getByRole('button', { name: 'Keep this page' })).toBeVisible();
    // Then the lobby has the screen again.
    await expect(page.locator('#card')).toBeVisible({ timeout: 25_000 });
  });
});
