import type { BrowserContext, FrameLocator, Page } from '@playwright/test';
import { squareOf } from '../tools/chess/rules.ts';
import { expect, test } from './fixtures.ts';
import { fakePads, press } from './pads.ts';

// As in kendo.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

type Place = Page | FrameLocator;
const game = (page: Page) => page.frameLocator('#frame iframe');
const square = (at: Place, name: string) => at.locator(`.sq[data-at="${squareOf(name)}"]`);
/** Two taps, as most people do it. */
async function move(at: Place, from: string, to: string): Promise<void> {
  await square(at, from).click();
  await square(at, to).click();
}
const has = (at: Place, name: string, piece: string) => expect(square(at, name)).toHaveAttribute('aria-label', piece ? `${name}, ${piece}` : name);

async function joinLobby(context: BrowserContext, code: string, name: string): Promise<Page> {
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto('./join/');
  await phone.getByLabel('Letters on the big screen').fill(code);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
  return phone;
}
async function openLobby(page: Page): Promise<string> {
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  return (await page.locator('#code').innerText()).replace(/\s/g, '');
}

test('in the lobby two play, and the others have the board on their phones', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  const code = await openLobby(page);
  const ana = await joinLobby(context, code, 'Ana');
  const ben = await joinLobby(context, code, 'Ben');
  const cleo = await joinLobby(context, code, 'Cleo');
  await ana.locator('.choice', { hasText: 'Chess' }).click();
  await ana.getByRole('button', { name: 'Player 1', exact: true }).click();
  await ana.getByRole('button', { name: '5', exact: true }).click();
  await ana.getByRole('button', { name: 'Start Chess' }).click();

  const [tv, a, b, c] = [page, ana, ben, cleo].map(game) as [FrameLocator, FrameLocator, FrameLocator, FrameLocator];
  await expect(a.locator('#phone-now')).toContainText('Your move');
  await expect(b.locator('#phone-now')).toContainText('Ana to move');
  await expect(c.locator('#phone-now')).toContainText('You’re watching');
  await expect(tv.locator('#watching')).toHaveText('Watching: Cleo');
  // Everybody has their own side at the bottom.
  await expect(a.locator('.sq').last()).toHaveAttribute('aria-label', 'h1, white rook');
  await expect(b.locator('.sq').last()).toHaveAttribute('aria-label', 'a8, black rook');

  // Whoever watches can't move anything, and neither can somebody whose turn it isn't.
  await move(c, 'e2', 'e4');
  await move(b, 'e7', 'e5');
  await has(tv, 'e7', 'black pawn');
  await has(tv, 'e2', 'white pawn');
  await c.getByRole('button', { name: 'Turn the board' }).click();
  await expect(c.locator('.sq').last()).toHaveAttribute('aria-label', 'a8, black rook');

  await move(a, 'f2', 'f3');
  for (const at of [tv, b, c]) await has(at, 'f3', 'white pawn');
  await expect(b.locator('#phone-now')).toContainText('Your move');
  await move(b, 'e7', 'e5');
  await expect(tv.locator('#moves')).toHaveText('1.f3e5');

  // Somebody who comes in now watches as well.
  const dev = await joinLobby(context, code, 'Dev');
  await has(game(dev), 'e5', 'black pawn');
  await expect(tv.locator('#watching')).toHaveText('Watching: Cleo, Dev');
  // The menu stops the clocks, and nothing moves meanwhile.
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(cleo.locator('#held-text')).toHaveText('Ana has the menu open');
  const clock = await tv.locator('#below .clock').textContent();
  await page.waitForTimeout(1200);
  expect(await tv.locator('#below .clock').textContent()).toBe(clock);
  await ana.locator('#menu-close').click();

  await move(a, 'g2', 'g4');
  await expect(b.locator('#phone-now')).toContainText('Your move');
  await move(b, 'd8', 'h4');
  await expect(c.locator('#phone-now')).toContainText('Ben wins');
  await expect(tv.locator('#now')).toContainText('Checkmate');
  await expect(a.locator('#phone-now')).toContainText('Ben wins');
  // The last position stays for a moment, and then it is somebody else's turn.
  await expect(page.locator('#card-title')).toHaveText('Ben wins', { timeout: 12_000 });
  await expect(page.locator('#card-detail')).toHaveText('Next up: Cleo and Ana');
  await expect(page.locator('.person', { hasText: 'Ben' }).locator('.wins')).toHaveText('1 win');
  await ana.getByRole('button', { name: 'Start the next game' }).click();
  await expect(game(ana).locator('#phone-now')).toContainText('Your move');
  await expect(game(cleo).locator('#phone-now')).toContainText('Ana to move');
  await expect(game(ben).locator('#phone-now')).toContainText('You’re watching');
});

async function joinHere(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:chess:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#chess=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#player')).toHaveClass(/is-linked/, { timeout: 15_000 });
  return phone;
}

test('without the lobby: a draw by agreement, resigning, and a screen that reloads', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto('./tools/chess/');
  await page.locator('#white').selectOption('first');
  const ana = await joinHere(page, context, 'Ana');
  await expect(page.locator('#panel-text')).toHaveText('Ana plays against whoever is at this screen.');
  const ben = await joinHere(page, context, 'Ben');
  const cleo = await joinHere(page, context, 'Cleo');
  await expect(page.locator('#panel-text')).toHaveText('Ana plays Ben. 1 more watches.');
  await page.locator('#start').click();
  await move(ana, 'e2', 'e4');
  await has(page, 'e4', 'white pawn');

  await page.reload();
  await has(page, 'e4', 'white pawn');
  for (const phone of [ana, ben, cleo]) await expect(phone.locator('#player')).toHaveClass(/is-linked/, { timeout: 15_000 });
  await expect(cleo.locator('#phone-now')).toContainText('You’re watching');

  await ana.getByRole('button', { name: 'Offer draw' }).click();
  await expect(cleo.locator('#phone-now')).toContainText('Ana offers a draw');
  await ben.getByRole('button', { name: 'No', exact: true }).click();
  await expect(ana.getByRole('button', { name: 'Offer draw' })).toBeDisabled();
  await move(ben, 'd7', 'd5');
  await expect(ana.locator('#phone-now')).toContainText('Your move');
  // Resigning takes two taps.
  await ben.getByRole('button', { name: 'Resign' }).click();
  await expect(ben.locator('.toast')).toHaveText('Tap again to resign');
  await expect(page.locator('#now')).toContainText('Ana to move');
  await ben.getByRole('button', { name: 'Resign' }).click();
  await expect(page.locator('#now')).toContainText('Ben resigned');

  // Cleo has waited longest, so she is in the next one.
  await page.getByRole('button', { name: 'Another game' }).click();
  await expect(page.locator('#panel-text')).toHaveText('Cleo plays Ana. 1 more watches.');
});

test('two at one screen drag the pieces, and a pawn becomes what they choose', async ({ page }) => {
  await page.goto('./tools/chess/');
  await page.locator('#start').click();
  const drag = async (from: string, to: string) => {
    const [a, b] = [(await square(page, from).boundingBox())!, (await square(page, to).boundingBox())!];
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await page.mouse.up();
  };
  // Not there.
  await drag('a2', 'a5');
  await has(page, 'a2', 'white pawn');
  for (const [from, to] of [['a2', 'a4'], ['h7', 'h5'], ['a4', 'a5'], ['h5', 'h4'], ['a5', 'a6'], ['h4', 'h3'], ['a6', 'b7'], ['h3', 'g2']] as const) await drag(from, to);
  await drag('b7', 'a8');
  await page.getByRole('button', { name: 'Become a knight' }).click();
  await has(page, 'a8', 'white knight');
  await expect(page.locator('#moves .is-last')).toHaveText('bxa8=N');
  await expect(page.locator('#below .taken svg')).toHaveCount(2);
});

test('two gamepads at the big screen play from square to square', async ({ page, context }) => {
  await fakePads(context);
  await page.goto('./tools/chess/');
  await page.locator('#white').selectOption('first');
  await press(page, 'a', 0);
  await press(page, 'a', 1);
  await expect(page.locator('#panel-text')).toHaveText('Player 1 plays Player 2.');
  await page.locator('#start').click();
  // From the king to the pawn in front of it, and two squares on.
  await expect(square(page, 'e1')).toHaveClass(/is-cursor/);
  await press(page, 'up', 0);
  await press(page, 'a', 0);
  // The other one has to wait.
  await press(page, 'up', 1);
  await press(page, 'up', 0);
  await press(page, 'up', 0);
  await press(page, 'a', 0);
  await has(page, 'e4', 'white pawn');
  await expect(square(page, 'e8')).toHaveClass(/is-cursor/);
  await press(page, 'down', 1);
  await press(page, 'a', 1);
  await press(page, 'down', 1);
  await press(page, 'a', 1);
  await has(page, 'e6', 'black pawn');
});
