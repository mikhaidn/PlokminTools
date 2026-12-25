import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/topping-out/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

async function join(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:topping-out:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 844, height: 390 });
  await phone.goto(`${page.url()}#pad=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#player-link')).toHaveText(`Connected as ${name}`, { timeout: 15_000 });
  return phone;
}
const damage = (page: Page, player: 1 | 2) => page.locator(`.card[data-player="${player}"] .damage`);
const stage = (page: Page) => page.locator('.stage');
/** Presses a button on the phone's glass for a moment. */
async function press(phone: Page, key: string, ms = 60): Promise<void> {
  const box = (await phone.locator(`[data-key="${key}"]`).boundingBox())!;
  await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await phone.mouse.down();
  await phone.waitForTimeout(ms);
  await phone.mouse.up();
}

/** Holds the stick over to the right for good. */
async function walkOff(phone: Page): Promise<void> {
  const zone = (await phone.locator('.stick').boundingBox())!;
  await phone.mouse.move(zone.x + 200, zone.y + 200);
  await phone.mouse.down();
  await phone.mouse.move(zone.x + 300, zone.y + 200, { steps: 3 });
}

test('alone on the keyboard you get a Sandbag, which can be put back', async ({ page }) => {
  await page.goto(PAGE);
  await expect(page.locator('#who')).toContainText('Sandbag');
  await page.keyboard.press('Enter');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play');
  await expect(page.locator('.card').nth(1)).toContainText('Sandbag');
  await page.keyboard.press('k', { delay: 50 });
  await expect(damage(page, 2)).toHaveText('4%');
  await expect(damage(page, 1)).toHaveText('0%');
  await page.keyboard.press('r');
  await expect(damage(page, 2)).toHaveText('0%');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('target test runs against the clock, and starts over', async ({ page }) => {
  await page.goto(PAGE);
  await page.keyboard.press('t');
  await expect(page.locator('#call-detail')).toHaveText('Break all 10 targets');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await expect(page.locator('.card').nth(1)).toBeHidden();
  // The first one is across the slab.
  await page.keyboard.press('k', { delay: 50 });
  await expect(page.locator('.card').first()).toContainText('9 left');
  await page.keyboard.press('r');
  await expect(page.locator('.card').first()).toContainText('10 left');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Target test' })).toBeVisible();
});

test('a phone plays the Sandbag until a second one joins, and then they fight', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  const ana = await join(page, context, 'Ana');
  await expect(page.locator('#who')).toContainText('Ana');
  await expect(ana.locator('#pad-title')).toHaveText('You’re on the slab');
  await ana.getByRole('button', { name: 'Start' }).click();
  await expect(stage(page)).toHaveAttribute('data-phase', 'play');
  await expect(page.locator('.card').nth(1)).toContainText('Sandbag');
  // A rivet crosses the slab by itself.
  await press(ana, 'special');
  await expect(damage(page, 2)).toHaveText('4%');

  const ben = await join(page, context, 'Ben');
  await expect(page.locator('#call-detail')).toHaveText('Ana against Ben');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await expect(page.locator('.stocks .is-left')).toHaveCount(6);
  await expect(ben.locator('#pad-stocks .is-left')).toHaveCount(3);
  await press(ben, 'special');
  await expect(damage(page, 1)).toHaveText('4%');
  await expect(ana.locator('#pad-damage')).toHaveText('4%');

  // Ben walks off the edge, three times over.
  await walkOff(ben);
  await expect(page.locator('#call-title')).toHaveText('Ana wins', { timeout: 40_000 });
  await expect(ana.locator('#pad-title')).toHaveText('You win!');
  await expect(page.getByRole('heading', { name: 'Ana won' })).toBeVisible({ timeout: 10_000 });
  await expect(ana.getByRole('button', { name: 'Start' })).toBeVisible();
});

test('a third one waits for the next fight, and then it is everybody for themselves', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  await join(page, context, 'Ana');
  const ben = await join(page, context, 'Ben');
  await page.getByRole('button', { name: 'Fight' }).click();
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  const cleo = await join(page, context, 'Cleo');
  await expect(cleo.locator('#pad-detail')).toHaveText('You’re in the next one');
  await expect(page.locator('.card:visible')).toHaveCount(2);

  await page.bringToFront();
  // Among phones, an arrow key is nobody.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Escape');
  await expect(page.locator('#who li')).toHaveText([/^Ana/, /^Ben/, /^Cleo/]);
  await cleo.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#call-detail')).toHaveText('Three of you. The last one standing wins');
  await expect(page.locator('.stocks .is-left')).toHaveCount(9);
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });

  // Ben is out first. The other two go on.
  await walkOff(ben);
  await expect(ben.locator('#pad-detail')).toHaveText('2 still on the slab', { timeout: 40_000 });
  await expect(page.locator('.card.is-out')).toHaveText(/Ben/);
  await expect(stage(page)).toHaveAttribute('data-phase', 'play');
  await walkOff(cleo);
  await expect(page.locator('#call-title')).toHaveText('Ana wins', { timeout: 40_000 });
});

test('player 1 chooses the stage, on the page or on the phone, and it is remembered', async ({ page, context }) => {
  await page.goto(PAGE);
  await expect(page.getByRole('radio', { name: 'Slab' })).toBeChecked();
  await page.locator('#stages label', { hasText: 'Span' }).click();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Span' })).toBeChecked();
  await expect(page.locator('#site')).toHaveAttribute('data-stage', 'span');
  const ana = await join(page, context, 'Ana');
  await ana.getByRole('button', { name: 'Stage: Span' }).click();
  await expect(ana.getByRole('button', { name: 'Stage: Lifts' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Lifts' })).toBeChecked();
  await ana.getByRole('button', { name: 'Start' }).click();
  await expect(stage(page)).toHaveAttribute('data-phase', 'play');
  await expect(ana.getByRole('button', { name: /^Stage/ })).toBeHidden();
  await expect(page.locator('#site')).toHaveAttribute('data-stage', 'lifts');
});

test('two people share a keyboard', async ({ page }) => {
  await page.goto(PAGE);
  await page.keyboard.press('w');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#who')).toContainText('arrow keys');
  await page.keyboard.press('Enter');
  await expect(page.locator('#call-title')).toHaveText('Ready');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await page.keyboard.press('.', { delay: 50 });
  await expect(damage(page, 1)).toHaveText('4%');
});

test('phones tap along when the TV’s delay is checked', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  const ana = await join(page, context, 'Ana');
  await page.bringToFront();
  await page.getByRole('button', { name: 'Check this TV’s delay' }).click();
  await expect(ana.getByRole('heading', { name: 'Tap when the ball lands' })).toBeVisible();
  for (let i = 0; i < 3; i++) {
    await ana.mouse.click(400, 200);
    await ana.waitForTimeout(300);
  }
  await expect(page.locator('.delay-pips .is-on')).toHaveCount(1);
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(ana.getByRole('heading', { name: 'Tap when the ball lands' })).toBeHidden();
});

test.describe('on one phone alone', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  test('the buttons are on the fight itself', async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.getByRole('heading', { name: 'Play right here' })).toBeVisible();
    await expect(page.locator('#phone-state')).toBeHidden();
    await page.getByRole('button', { name: 'Practise' }).tap();
    await expect(stage(page)).toHaveAttribute('data-phase', 'play');
    await page.locator('[data-key="special"]').tap();
    await expect(damage(page, 2)).toHaveText('4%');

    // Swiped, it is another move: up is the winch.
    const { x, y } = (await page.locator('[data-key="special"]').boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const send = (type: string, ...touchPoints: { x: number; y: number }[]) => touch.send('Input.dispatchTouchEvent' as never, { type, touchPoints } as never);
    await send('touchStart', { x: x + 40, y: y + 60 });
    await send('touchMove', { x: x + 40, y: y + 20 });
    await expect(page.locator('[data-key="special"] .is-aimed')).toHaveCount(1);
    await send('touchEnd');
    await expect(page.locator('.key.is-down')).toHaveCount(0);
  });
});

/** Opens the lobby, and returns how to come in with a phone. */
async function openLobby(page: Page, context: BrowserContext): Promise<(name: string) => Promise<Page>> {
  await page.goto('./tools/lobby/');
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  return async (name) => {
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

test('alone in the lobby, target test is one of the choices', async ({ page, context }) => {
  test.setTimeout(60_000);
  const ana = await (await openLobby(page, context))('Ana');
  await ana.getByRole('button', { name: 'Topping Out Up to 8 people' }).click();
  await ana.getByRole('button', { name: 'Target test' }).click();
  await ana.getByRole('button', { name: 'Start Topping Out' }).click();
  const run = page.frameLocator('#frame iframe');
  await expect(run.locator('.stage')).toHaveAttribute('data-phase', 'play', { timeout: 20_000 });
  await expect(run.locator('.card').first()).toContainText('10 left');
  const pad = ana.frameLocator('#frame iframe');
  await expect(pad.locator('#pad-title')).toHaveText('10 left');
  await expect(pad.getByRole('button', { name: 'Start over' })).toBeVisible();
});

test('the lobby puts two on the slab, and hears who won', async ({ page, context }) => {
  test.setTimeout(90_000);
  const enter = await openLobby(page, context);
  const ana = await enter('Ana');
  const ben = await enter('Ben');
  await ana.getByRole('button', { name: 'Topping Out Up to 8 people' }).click();
  await expect(page.locator('.world.is-ahead')).toContainText('Topping Out');
  await ana.getByRole('button', { name: 'Lifts' }).click();
  await ana.getByRole('button', { name: 'Start Topping Out' }).click();

  const fight = page.frameLocator('#frame iframe');
  await expect(fight.locator('.stage')).toHaveAttribute('data-phase', 'play', { timeout: 20_000 });
  await expect(fight.locator('.card').nth(0)).toContainText('Ana');
  await expect(fight.locator('#site')).toHaveAttribute('data-stage', 'lifts');
  const pad = ben.frameLocator('#frame iframe');
  await expect(pad.locator('#pad-start')).toBeHidden();

  // Nothing moves while the host has the menu open.
  await ana.getByRole('button', { name: 'Menu' }).click();
  await expect(page.locator('#card-title')).toHaveText('Paused');
  const zone = (await pad.locator('.stick').boundingBox())!;
  const left = fight.locator('.card').nth(1).locator('.stocks .is-left');
  await ana.getByRole('button', { name: 'Carry on' }).click();
  await expect(left).toHaveCount(3);

  // Ben walks off the edge, three times over.
  await ben.mouse.move(zone.x + zone.width * 0.4, zone.y + zone.height * 0.7);
  await ben.mouse.down();
  await ben.mouse.move(zone.x + zone.width * 0.4 + 90, zone.y + zone.height * 0.7, { steps: 3 });
  await expect(page.locator('#card-title')).toHaveText('Ana wins', { timeout: 40_000 });
  await ana.getByRole('button', { name: 'Pick another game' }).click();
  await expect(page.locator('.person', { hasText: 'Ana' }).locator('.wins')).toHaveText('1 win');
});
