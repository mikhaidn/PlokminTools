import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// As in lobby.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const game = (page: Page) => page.frameLocator('#frame iframe');

async function joinLobby(page: Page, context: BrowserContext): Promise<Page> {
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
  return phone;
}

for (const { name, choice, buttons = false } of [
  { name: 'Kendo', choice: 'Kendo 2 at a time' },
  { name: 'Shuriken', choice: 'Shuriken Up to 8 people' },
  { name: 'Topping Out', choice: 'Topping Out Up to 8 people', buttons: true },
]) {
  test(`the host can check the TV’s delay in the middle of ${name}`, async ({ page, context }) => {
    const ana = await joinLobby(page, context);
    await ana.getByRole('button', { name: choice }).click();
    await ana.getByRole('button', { name: `Start ${name}` }).click();
    if (!buttons) await game(ana).locator('#phone-pickup').click();
    await expect(game(page).locator('#panel')).toBeHidden();
    await ana.getByRole('button', { name: 'Menu', exact: true }).click();
    await ana.getByRole('button', { name: 'Check the TV’s delay' }).click();
    await expect(game(page).getByRole('heading', { name: 'Tap when the ball lands' })).toBeVisible();
    await expect(game(ana).getByRole('heading', { name: 'Tap when the ball lands' })).toBeVisible();
    await game(page).getByRole('button', { name: 'Close' }).click();
    await expect(game(ana).getByRole('heading', { name: 'Tap when the ball lands' })).toBeHidden();
    await expect(game(ana).locator(buttons ? '#player' : '#phone')).toHaveAttribute('data-step', 'play');
    await expect(game(page).locator('#panel')).toBeHidden();
  });
}

test('on a slow screen a cut counts from what was on it', async ({ page }) => {
  await page.goto('./tools/kendo/');
  await page.evaluate(() => localStorage.setItem('plokmin:screen-delay', '300'));
  await page.reload();
  await expect(page.locator('#delay-text')).toHaveText('Allowing for 300 ms.');
  await page.getByRole('button', { name: 'Quick cuts' }).click();
  await page.getByRole('button', { name: 'Start' }).click();
  // Within 300 ms nobody can have seen the pole yet, so this was a guess.
  await page.locator('.stage').evaluate(
    (stage) =>
      new Promise<void>((done) => {
        new MutationObserver((_, watching) => {
          if ((stage as HTMLElement).dataset.phase !== 'target') return;
          watching.disconnect();
          setTimeout(() => {
            document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
            done();
          }, 200);
        }).observe(stage, { attributeFilter: ['data-phase'] });
      }),
  );
  await expect(page.locator('#call-title')).toHaveText('Too early');
});
