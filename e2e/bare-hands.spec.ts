import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { asked, knowLag, putMannequins, tell, type Mannequin } from './mannequin.ts';

const PAGE = './tools/bare-hands/';

test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const room = (page: Page) => page.locator('#room');
const shows = (page: Page, view: string, timeout = 15_000) => expect(room(page)).toHaveAttribute('data-view', view, { timeout });
const game = (page: Page) => page.frameLocator('#frame iframe');
const player = (doing: Mannequin['doing'] = 'stand', x = 0.5, size = 0.3): Mannequin => ({ x, size, doing });

const keep = (page: Page, options: object) => page.addInitScript((o) => localStorage.setItem('plokmin:bare-hands', JSON.stringify({ options: o })), options);

async function turnOn(page: Page): Promise<void> {
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Turn the camera on' }).click();
  // Without a graphics card the first pictures take so long that the check would rather have more light.
  await expect(async () => {
    if ((await page.locator('.camera-check[data-step="verdict"]').count()) > 0) await tell(page, 'up');
    await shows(page, 'menu', 1000);
  }).toPass({ timeout: 60_000 });
  await tell(page, 'stand');
}

test('hands choose a game, play it, leave it, come back and go on to the next', async ({ page }) => {
  test.setTimeout(180_000);
  await putMannequins(page, [player()]);
  await knowLag(page);
  await keep(page, { windfall: { seconds: '30' } });
  await turnOn(page);
  await expect(page.locator('#line')).toHaveText('Hold a hand over a game to play it');

  await tell(page, 'left');
  await shows(page, 'ready');
  await expect(page.locator('.middle h2')).toHaveText('Windfall');
  await tell(page, 'swing');
  await expect(page.locator('.setting').first()).toContainText('1');
  await shows(page, 'play', 30_000);
  const score = game(page).locator('#score-1');
  await expect(score).toContainText('You');
  await expect.poll(async () => Number(await score.locator('b').innerText()), { timeout: 25_000 }).toBeGreaterThan(1);

  // Whoever walks away finds the game as it was.
  await page.evaluate(() => {
    const w = window as typeof window & { mannequins?: unknown[]; gone?: unknown[] };
    w.gone = w.mannequins!.splice(0);
  });
  await shows(page, 'away');
  const clock = await game(page).locator('#clock').innerText();
  await page.evaluate(() => {
    const w = window as typeof window & { mannequins?: unknown[]; gone?: unknown[] };
    w.mannequins!.push(...w.gone!);
  });
  await tell(page, 'left');
  await expect(game(page).locator('#clock')).toHaveText(clock);
  await shows(page, 'play');

  await tell(page, 'swing');
  await shows(page, 'over', 60_000);
  await expect(page.locator('.middle h2')).toHaveText(/^\d+ points?$/);
  await tell(page, 'stand');
  await expect(page.locator('.poster')).toContainText('Long Gone');
  await page.waitForTimeout(800);
  await tell(page, 'right');
  await shows(page, 'ready');
  await tell(page, 'bat');
  await shows(page, 'play', 30_000);
  await expect(game(page).locator('.stage')).toHaveAttribute('data-phase', /ready|playing/, { timeout: 15_000 });

  // One camera, one permission and one check for all of it.
  expect(await asked(page)).toBe(1);
  await expect(page.locator('.camera-check')).toHaveCount(0);
  await expect(page.locator('#frame iframe').contentFrame().locator('.camera-check')).toHaveCount(0);
  await page.locator('.leave').click();
  await shows(page, 'menu');
  await expect(page.locator('#frame iframe')).toHaveCount(0);
});

test('whoever stands there plays, and a hand can change that', async ({ page }) => {
  test.setTimeout(120_000);
  await putMannequins(page, [player('stand', 0.26, 0.22), player('stand', 0.74, 0.22)]);
  await knowLag(page);
  await turnOn(page);
  await expect(page.locator('#line')).toContainText('Two of you');
  await page.locator('.poster', { hasText: 'Long Gone' }).click();
  await shows(page, 'ready');
  const settings = page.locator('.setting');
  await expect(settings.nth(0)).toContainText('2');
  await expect(settings.nth(1)).toContainText('Side by side');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('option versus duel');
  await page.keyboard.press('Enter');
  await expect(settings.nth(1)).toContainText('Pitch to each other');
  // Alone there is nobody to pitch to.
  await settings.nth(0).click();
  await expect(settings.nth(1)).not.toContainText('Pitch to each other');
  await settings.nth(0).click();
  await shows(page, 'play', 30_000);
  await expect(game(page).locator('#score-1')).toContainText('Left');
  await expect(game(page).locator('#score-2')).toContainText('Right');
  await page.keyboard.press('Escape');
  await shows(page, 'menu');
});

test('mini golf is there too, putted with both hands', async ({ page }) => {
  test.setTimeout(120_000);
  await putMannequins(page, [player()]);
  await knowLag(page);
  await turnOn(page);
  await tell(page, 'right');
  await shows(page, 'ready');
  await expect(page.locator('.middle h2')).toHaveText('Mini Golf');
  await tell(page, 'stand');
  // Alone there are no turns to take.
  await expect(page.locator('.setting')).toHaveCount(2);
  await shows(page, 'play', 30_000);
  await expect(game(page).locator('#hint-1')).toContainText('Put your hands together', { timeout: 20_000 });
  await tell(page, 'putt');
  await expect(game(page).locator('.putts')).toHaveText('1', { timeout: 30_000 });
  expect(await asked(page)).toBe(1);
});

test('without a camera it says so, and where to play instead', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotFoundError'));
  });
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Turn the camera on' }).click();
  await expect(page.locator('.door')).toContainText('There is no camera here');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
  await page.getByRole('link', { name: 'Windfall' }).click();
  await expect(page).toHaveURL(/tools\/windfall\/$/);
  await page.getByRole('link', { name: 'Bare Hands' }).click();
  await expect(page).toHaveURL(/tools\/bare-hands\/$/);
});

test('a phone that scans the code is the camera of a screen that has none', async ({ page, context }) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotFoundError'));
    localStorage.setItem('plokmin:camera-lag', JSON.stringify({ ms: 150, of: 'Phone: Mannequin' }));
  });
  await keep(page, { windfall: { seconds: '30' } });
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Turn the camera on' }).click();
  await expect(page.locator('.door')).toContainText('There is no camera here');
  await expect(page.getByRole('img', { name: 'Code to scan with a phone' })).toBeVisible();
  const code = await page.evaluate(() => sessionStorage.getItem('plokmin:bare-hands:camera'));

  const phone = await context.newPage();
  await phone.setViewportSize({ width: 780, height: 390 });
  await putMannequins(phone, [player()]);
  await phone.goto(`${PAGE}#camera=${code}`);
  await phone.getByRole('button', { name: 'Turn the camera on' }).click();
  await expect(phone.getByRole('heading')).toHaveText('This phone is the camera', { timeout: 60_000 });
  // Nobody touches the big screen.
  await expect(async () => {
    if ((await page.locator('.camera-check[data-step="verdict"]').count()) > 0) await tell(phone, 'up');
    await shows(page, 'menu', 1000);
  }).toPass({ timeout: 60_000 });
  await tell(phone, 'stand');
  await expect(page.locator('#line')).toHaveText('Hold a hand over a game to play it');
  await tell(phone, 'left');
  await shows(page, 'ready');
  await tell(phone, 'swing');
  await shows(page, 'play', 30_000);
  const score = game(page).locator('#score-1');
  await expect.poll(async () => Number(await score.locator('b').innerText()), { timeout: 25_000 }).toBeGreaterThan(1);

  // A phone that drops out holds the game, and finds back by itself.
  await phone.reload();
  await shows(page, 'away');
  await expect(page.locator('.middle')).toContainText('Nothing comes from the phone');
  await phone.getByRole('button', { name: 'Turn the camera on' }).click();
  await expect(page.locator('.middle')).toContainText('Everybody left', { timeout: 60_000 });
  await tell(phone, 'left');
  await shows(page, 'play', 30_000);

  await page.keyboard.press('Escape');
  await shows(page, 'menu');
  await page.getByRole('button', { name: 'Turn the camera off' }).click();
  await expect(phone.getByRole('heading')).toHaveText('The big screen has turned the camera off');
  await expect(phone.locator('video')).toHaveCount(0);

  // And the other way around.
  await phone.getByRole('button', { name: 'Turn the camera on' }).click();
  // The check comes first, or on a fast computer the games already.
  await expect(page.locator('.camera-check, .posters')).toBeVisible({ timeout: 60_000 });
  await phone.getByRole('button', { name: 'Stop' }).click();
  await shows(page, 'off');
  await expect(page.locator('.door')).toContainText('The phone stopped being the camera');
});

test('in the lobby the camera stays on from one camera game to the next, and off for the others', async ({ page, context }) => {
  test.setTimeout(150_000);
  await putMannequins(page, [player()]);
  await knowLag(page);
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto('./join/');
  await phone.getByLabel('Letters on the big screen').fill(code);
  await phone.getByLabel('Your name').fill('Ana');
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
  const run = async (line: string) => {
    await page.keyboard.press('Control+k');
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  const eye = page.locator('video.camera-eye');
  const stage = game(page).locator('.stage');
  await run('pick windfall');
  await run('start');
  await expect(stage).toHaveAttribute('data-phase', 'playing', { timeout: 60_000 });
  await run('back');
  await expect(eye).toHaveCount(1);
  await run('pick long-gone');
  await run('start');
  await expect(stage).not.toHaveAttribute('data-phase', 'idle', { timeout: 60_000 });
  expect(await asked(page)).toBe(1);
  await run('back');
  await run('pick bowling');
  await run('start');
  await expect(eye).toHaveCount(0);
});
