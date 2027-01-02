import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakePads, press } from './pads.ts';

// Jigsaw and FreeCell have this in their own tests.
// As in lobby.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const game = (page: Page) => page.frameLocator('#frame iframe');
const pickUp = (phone: Page) => game(phone).locator('#phone-pickup').click();

async function room(page: Page, context: BrowserContext) {
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  return async (name: string): Promise<Page> => {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    return phone;
  };
}

for (const { name, chips } of [
  { name: 'Shuriken', chips: '#score-1, #score-2' },
  { name: 'Fishing', chips: '#creels li' },
]) {
  test(`${name} takes somebody in the middle`, async ({ page, context }) => {
    const enter = await room(page, context);
    const ana = await enter('Ana');
    await ana.locator('.choice', { hasText: name }).click();
    await ana.getByRole('button', { name: `Start ${name}` }).click();
    await pickUp(ana);
    await expect(game(page).locator('.stage')).not.toHaveAttribute('data-phase', 'idle');
    await expect(page.locator('#card')).toBeHidden();

    const ben = await enter('Ben');
    await pickUp(ben);
    await expect(game(ben).locator('#phone')).toHaveAttribute('data-step', 'play');
    await expect(game(ben).locator('#phone')).toHaveAttribute('data-player', '2');
    await expect(game(page).locator(chips).filter({ hasText: 'Ben' })).toHaveCount(1);
  });
}

test('a game that hasn’t started yet takes them too, and one that has is started over with them', async ({ page, context }) => {
  const enter = await room(page, context);
  const ana = await enter('Ana');
  await ana.getByRole('button', { name: 'Kendo 2 at a time' }).click();
  await ana.getByRole('button', { name: 'Start Kendo' }).click();
  await expect(page.locator('#card-title')).toHaveText('Pick up your sword');
  const ben = await enter('Ben');
  await pickUp(ana);
  await pickUp(ben);
  await expect(page.locator('#card')).toBeHidden();
  await expect(game(page).locator('.stage')).toContainText('Ben');

  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await ana.getByRole('button', { name: 'Pick another game' }).click();
  await ana.locator('.choice', { hasText: 'Bowling' }).click();
  await ana.getByRole('button', { name: 'Start Bowling' }).click();
  await expect(page.locator('#card')).toBeHidden();
  const cleo = await enter('Cleo');
  await expect(cleo.getByRole('heading', { name: 'You’re in the next one' })).toBeVisible();
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await ana.getByRole('button', { name: 'Start over' }).click();
  await pickUp(cleo);
  await expect(page.locator('#card')).toBeHidden();
  await expect(game(page).locator('.stage')).toContainText('Cleo');
});

test('Hold’em deals them in from the next hand', async ({ page, context }) => {
  const enter = await room(page, context);
  const ana = await enter('Ana');
  await enter('Ben');
  await ana.locator('.choice', { hasText: 'Cards' }).click();
  await ana.getByRole('button', { name: 'Start Hold’em' }).click();
  await expect(game(ana).locator('.hand-call h1')).toHaveText('Your turn', { timeout: 15_000 });
  const cleo = await enter('Cleo');
  await expect(game(page).locator('#seat-3')).toContainText('Cleo');
  await expect(game(cleo).locator('.hand-cards .pl-card')).toHaveCount(0);
  await game(ana).locator('.hand-actions').getByRole('button', { name: 'Fold' }).click();
  await expect(game(page).locator('#hand-text')).toContainText('Hand 2', { timeout: 15_000 });
  await expect(game(cleo).locator('.hand-cards .pl-card')).toHaveCount(2);
});

test('a gamepad is in as soon as one of its buttons is pressed', async ({ page, context }) => {
  await fakePads(context);
  const enter = await room(page, context);
  const ana = await enter('Ana');
  await ana.locator('.choice', { hasText: 'Shuriken' }).click();
  await ana.getByRole('button', { name: 'Start Shuriken' }).click();
  await pickUp(ana);
  await expect(page.locator('#card')).toBeHidden();
  await page.bringToFront();
  await expect(page.locator('#pad-help')).toBeHidden();
  await press(page, 'x');
  await expect(game(page).locator('#score-2')).toContainText('Pad 1');
  await expect(page.locator('#pad-help')).toBeVisible();
  // Its star flies too. Whether it hits anything is up to what goes by, and nobody else throws.
  await game(page).locator('#net-stats').evaluate((stats) => stats.removeAttribute('hidden'));
  await press(page, 'a');
  await expect(game(page).locator('#net-stats')).toContainText('throw arrived');
});
