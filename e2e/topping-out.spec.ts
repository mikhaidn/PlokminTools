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
  const zone = (await phone.locator('.stick:visible').boundingBox())!;
  const [x, y] = [zone.x + zone.width * 0.4, zone.y + zone.height * 0.7];
  await phone.mouse.move(x, y);
  await phone.mouse.down();
  await phone.mouse.move(x + 100, y, { steps: 3 });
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

test('whom you play is chosen on the page, on the phone, or with Grab, and is remembered', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  await page.keyboard.press('w');
  await page.locator('#who').getByRole('button', { name: 'Rigger' }).click();
  await page.reload();
  await page.keyboard.press('w');
  await expect(page.locator('#who').getByRole('button', { name: 'Glazier' })).toBeVisible();

  // In the same browser, so it is the same somebody who remembers.
  const ana = await join(page, context, 'Ana');
  await ana.getByRole('button', { name: 'Fighter: Glazier' }).click();
  await expect(ana.getByRole('button', { name: 'Fighter: Rigger' })).toBeVisible();
  await expect(page.locator('#who li').nth(1)).toContainText('Rigger');
  await ana.reload();
  await expect(ana.getByRole('button', { name: 'Fighter: Rigger' })).toBeVisible({ timeout: 15_000 });
  await ana.getByRole('button', { name: 'Fighter: Rigger' }).click();
  await expect(page.locator('#who li').nth(1)).toContainText('Glazier');

  await page.bringToFront();
  await page.keyboard.press('Enter');
  const fighters = page.locator('.card .fighter');
  await expect(fighters.nth(1)).toHaveText(/^Glazier/);
  await page.keyboard.press('h', { delay: 50 });
  await expect(fighters.nth(0)).toHaveText(/^Rigger/);
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await expect(fighters.nth(0)).toBeHidden();
  await expect(ana.getByRole('button', { name: /^Fighter/ })).toBeHidden();
  // The laser stings a little less than the rivet.
  await press(ana, 'special');
  await expect(damage(page, 1)).toHaveText('3%');
  await page.keyboard.press('Escape');
  await expect(page.locator('#who li').nth(0)).toContainText('Rigger');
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

test.describe('the buttons on glass', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  test('can be laid out another way, and do what they say', async ({ page }) => {
    await page.goto(PAGE);
    await page.locator('#fighters label', { hasText: 'Glazier' }).tap();
    for (const [name, count] of [['Shoulders', 5], ['Classic', 4], ['Rows', 5]] as const) {
      await page.locator('#layouts label', { hasText: name }).tap();
      await expect(page.locator('#thumbs .key')).toHaveCount(count);
    }
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Rows' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Glazier' })).toBeChecked();
    await page.locator('#layouts label', { hasText: 'Shoulders' }).tap();
    await page.getByRole('button', { name: 'Practise' }).tap();
    await expect(stage(page)).toHaveAttribute('data-phase', 'play');
    // First, while they are still where they began and look at the Sandbag.
    await page.locator('#thumbs [data-key="special"]').tap();
    await expect(damage(page, 2)).toHaveText('3%');

    // Shield is on the left, with the stick still free, and lights up while it is held.
    const middle = async (selector: string) => {
      const { x, y, width, height } = (await page.locator(`#thumbs ${selector}`).boundingBox())!;
      return { x: x + width / 2, y: y + height / 2 };
    };
    const touch = await page.context().newCDPSession(page);
    const send = (type: string, ...touchPoints: { x: number; y: number; id: number }[]) => touch.send('Input.dispatchTouchEvent' as never, { type, touchPoints } as never);
    const [shield, jump, stick] = [{ ...(await middle('[data-key="shield"]')), id: 1 }, { ...(await middle('[data-key="jump"]')), id: 2 }, { x: 150, y: 300, id: 3 }];
    await send('touchStart', shield);
    await send('touchStart', shield, jump);
    await send('touchStart', shield, jump, stick);
    await expect(page.locator('#thumbs .key.is-down')).toHaveCount(2);
    await expect(page.locator('#thumbs .stick')).toHaveClass(/is-held/);
    await send('touchEnd');
    await expect(page.locator('#thumbs .key.is-down')).toHaveCount(0);
  });
});

test.describe('two phones and no big screen', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  test('both see the fight on their own, and play in it', async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.goto(PAGE);
    // Everything takes a while to get here, and still counts from when it was done.
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('lag 120');
    await page.keyboard.press('Enter');
    const ana = await join(page, context, 'Ana');
    await ana.setViewportSize({ width: 390, height: 780 });
    await expect(page.locator('#who')).toContainText('this screen');
    await expect(page.locator('#who li')).toHaveCount(2);
    await ana.getByRole('button', { name: 'Start' }).tap();

    const own = (player: 1 | 2) => ana.locator(`#own-cards .card[data-player="${player}"]`);
    await expect(ana.locator('#own-call')).toContainText('Player 1 against Ana');
    await expect(ana.locator('#own-site')).toBeVisible();
    await expect(ana.getByRole('button', { name: 'Buttons only' })).toBeHidden();
    await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
    await ana.locator('[data-key="special"]').tap();
    await expect(own(1).locator('.damage')).toHaveText('4%');
    await expect(damage(page, 1)).toHaveText('4%');
    await page.locator('[data-key="special"]').tap();
    await expect(damage(page, 2)).toHaveText('4%');
    await expect(own(2).locator('.damage')).toHaveText('4%');

    await page.bringToFront();
    await walkOff(page);
    await expect(ana.locator('#own-call')).toContainText('Ana wins', { timeout: 40_000 });
    await expect(page.locator('#call-title')).toHaveText('Ana wins');
    await expect(ana.getByRole('button', { name: 'Start' })).toBeVisible({ timeout: 10_000 });
  });

  test('a tablet that is only for watching leaves the fight to the others', async ({ page, context }) => {
    test.setTimeout(60_000);
    await page.goto(PAGE);
    await join(page, context, 'Ana');
    await join(page, context, 'Ben');
    await page.getByRole('button', { name: 'Take out Player 1' }).tap();
    await expect(page.locator('#who li')).toHaveText([/^Ana/, /^Ben/, 'Play on this screen too']);
    await page.getByRole('button', { name: 'Fight' }).tap();
    await expect(page.locator('#call-detail')).toHaveText('Ana against Ben');
    await expect(page.locator('#thumbs')).toBeHidden();
    await page.getByRole('button', { name: 'Stop' }).tap();
    await page.getByRole('button', { name: 'Play on this screen too' }).tap();
    await expect(page.locator('#who li')).toHaveText([/^Ana/, /^Ben/, /^Player 3/]);
  });
});

test('with a big screen, a phone shows the fight as well, or only the buttons', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  const ana = await join(page, context, 'Ana');
  await ana.getByRole('button', { name: 'Start' }).click();
  await expect(ana.locator('#own-site')).toBeVisible();
  await expect(ana.locator('#own-cards .card').nth(1)).toContainText('Sandbag');
  await press(ana, 'special');
  await expect(damage(page, 2)).toHaveText('4%');
  await expect(ana.locator('#own-cards .damage').nth(1)).toHaveText('4%');
  await ana.getByRole('button', { name: 'Reset Sandbag' }).click();
  await expect(ana.locator('#own-cards .damage').nth(1)).toHaveText('0%');

  await ana.getByRole('button', { name: 'Buttons only' }).click();
  await expect(ana.locator('#own-site')).toBeHidden();
  await expect(ana.locator('#pad-damage')).toBeVisible();
  await ana.reload();
  await expect(ana.locator('#pad-damage')).toBeVisible({ timeout: 15_000 });
  await expect(ana.locator('#own-site')).toBeHidden();
  await ana.getByRole('button', { name: 'Show the fight' }).click();
  await expect(ana.locator('#own-site')).toBeVisible();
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
  // Whom they played last time: both, because here they share a browser.
  await ben.evaluate(() => localStorage.setItem('plokmin:topping-out:fighter', 'glazier'));
  await ana.getByRole('button', { name: 'Start Topping Out' }).click();
  await expect(page.frameLocator('#frame iframe').locator('.card:visible .fighter')).toHaveText([/^Glazier/, /^Glazier/], { timeout: 20_000 });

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
