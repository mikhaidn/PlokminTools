import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { fakePads, hold, letGo, press } from './pads.ts';

const PAGE = './tools/six-ball-monty/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(async ({ context, page }) => {
  await context.routeWebSocket(/^wss:/, () => {});
  // The balls of a match come from this. Dropping them blindly clears a colour now and then, and
  // with some balls that goes on for minutes. With these the table is full after some thirty.
  await page.addInitScript(() => {
    Math.random = () => 0.6;
  });
});

async function join(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:six-ball-monty:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#table=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#player-link')).toHaveText(`Connected as ${name}`, { timeout: 15_000 });
  return phone;
}
const stage = (page: Page) => page.locator('.stage');

/** A finger on the phone's table, from its middle. */
async function drag(phone: Page, dx: number, dy: number, steps: number): Promise<void> {
  await phone.mouse.move(200, 400);
  await phone.mouse.down();
  await phone.mouse.move(200 + dx, 400 + dy, { steps });
  await phone.mouse.up();
}
/** Drops one piece on the other, always in the middle, until the table is full. */
async function lose(drop: () => Promise<unknown>, over: () => Promise<boolean>): Promise<void> {
  for (let n = 0; n < 60 && !(await over()); n++) await drop();
}
const isOver = (page: Page) => async () => (await stage(page).getAttribute('data-phase')) !== 'play';

test('alone at the keyboard you play Monty, who wins if you only pile up', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(PAGE);
  await expect(page.locator('#who')).toContainText('Monty');
  await page.keyboard.press('Enter');
  await expect(page.locator('#call-title')).toHaveText('Rack ’em');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await lose(async () => {
    await page.keyboard.press('Space');
    await page.waitForTimeout(250);
  }, isOver(page));
  await expect(page.locator('#call-title')).toHaveText('Monty wins');
  await expect(page.getByRole('heading', { name: 'Monty won' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Play Monty' })).toBeVisible();
});

test('practice is for one, and the choice is remembered', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByLabel('On your own').selectOption('practice');
  await expect(page.getByLabel('Monty', { exact: true })).toBeHidden();
  await page.reload();
  await expect(page.locator('#who li')).toHaveCount(1);
  await page.getByRole('button', { name: 'Practise' }).click();
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('two people share a keyboard, and between games see what they made and who has won how many', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  await page.keyboard.press('d');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#who')).toContainText('arrow keys');
  await expect(page.locator('#results')).toBeHidden();
  for (const wins of ['1', '2']) {
    await page.getByRole('button', { name: 'Rack ’em' }).click();
    await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
    await lose(async () => {
      await page.keyboard.press('/');
      await page.waitForTimeout(250);
    }, isOver(page));
    await expect(page.locator('#call-title')).toHaveText('Player 1 wins');
    await expect(page.locator('#results tbody th')).toHaveText(['Player 1', 'Player 2'], { timeout: 10_000 });
    await expect(page.locator("#results [data-of='wins']")).toHaveText([wins, '0'], { timeout: 10_000 });
  }
});

test('a phone plays Monty until a second one joins, and then they play each other', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  const ana = await join(page, context, 'Ana');
  await expect(page.locator('#who')).toContainText('Ana');
  await expect(ana.locator('#pad-title')).toHaveText('You’re in');
  await ana.getByRole('button', { name: 'Rack ’em' }).click();
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await expect(ana.locator('#player')).toHaveAttribute('data-playing', '');

  const ben = await join(page, context, 'Ben');
  await expect(stage(page)).toHaveAttribute('data-phase', 'ready');
  await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
  await expect(ben.locator('#player')).toHaveAttribute('data-playing', '');
  const cleo = await join(page, context, 'Cleo');
  await expect(cleo.locator('#pad-detail')).toHaveText('You’re in the next one');

  await ben.bringToFront();
  await lose(async () => {
    await drag(ben, 0, 160, 3);
    await ben.waitForTimeout(250);
  }, isOver(page));
  await expect(page.locator('#call-title')).toHaveText('Ana wins');
  await expect(ana.locator('#pad-title')).toHaveText('You win!');
  await expect(ben.locator('#pad-detail')).toHaveText('You came 2nd');
  await expect(page.locator('#who li')).toHaveText([/^Ana/, /^Ben/, /^Cleo/], { timeout: 10_000 });
  // Everybody sees how it went, also who only watched.
  for (const where of [page.locator('#results'), ben.locator('#pad-results'), cleo.locator('#pad-results')]) {
    await expect(where.locator('tbody th')).toHaveText(['Ana', 'Ben'], { timeout: 10_000 });
    await expect(where.locator("[data-of='wins']")).toHaveText(['1', '0'], { timeout: 10_000 });
  }
});

test('a gamepad on the phone plays too', async ({ page, context }) => {
  test.setTimeout(60_000);
  await fakePads(context);
  await page.goto(PAGE);
  const ana = await join(page, context, 'Ana');
  await ana.bringToFront();
  await letGo(ana);
  await ana.getByRole('button', { name: 'Rack ’em' }).click();
  await expect(ana.locator('#player')).toHaveAttribute('data-playing', '', { timeout: 10_000 });
  await hold(ana, { left: [-1, 0] });
  await letGo(ana);
  await lose(async () => {
    await press(ana, 'y');
    await ana.waitForTimeout(200);
  }, isOver(page));
  await expect(page.locator('#call-title')).toHaveText('Monty wins');
});

test.describe('on one phone alone', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  test('the table itself is the controller', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(PAGE);
    await page.getByRole('button', { name: 'Play Monty' }).tap();
    await expect(page.locator('#touch-help')).toBeVisible();
    await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
    const touch = await page.context().newCDPSession(page);
    const send = (type: string, ...touchPoints: { x: number; y: number }[]) => touch.send('Input.dispatchTouchEvent' as never, { type, touchPoints } as never);
    await page.touchscreen.tap(300, 500);
    await lose(async () => {
      // Without waiting in between: a flick is judged by how fast it is.
      await Promise.all([send('touchStart', { x: 200, y: 400 }), send('touchMove', { x: 200, y: 470 }), send('touchMove', { x: 200, y: 540 }), send('touchEnd')]);
      await page.waitForTimeout(250);
    }, isOver(page));
    await expect(page.locator('#call-title')).toHaveText('Monty wins');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});

test.describe('two phones and no big screen', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  test('each plays on their own, and sees both tables', async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.goto(PAGE);
    // Everything takes a while to get here, and still counts from when it was done.
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type('lag 120');
    await page.keyboard.press('Enter');
    const ana = await join(page, context, 'Ana');
    await expect(page.locator('#who li')).toHaveText([/^Player 1.*this screen/, /^Ana/]);
    await ana.getByRole('button', { name: 'Rack ’em' }).tap();
    await expect(stage(page)).toHaveAttribute('data-phase', 'play', { timeout: 10_000 });
    await expect(ana.locator('#own')).toBeVisible();
    await expect(ana.locator('#player')).toHaveAttribute('data-playing', '');
    await lose(async () => {
      await drag(ana, 0, 160, 3);
      await ana.waitForTimeout(250);
    }, isOver(page));
    await expect(page.locator('#call-title')).toHaveText('Player 1 wins');
    await expect(ana.locator('#pad-title')).toHaveText('Player 1 wins');
    await expect(ana.locator('#pad-detail')).toHaveText('You came 2nd');
    await expect(ana.getByRole('button', { name: 'Rack ’em' })).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('a room full of phones', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  test('eight gather, all see who is in, start together, and the last one standing wins', async ({ page, context }) => {
    test.setTimeout(120_000);
    await page.goto(PAGE);
    await page.getByLabel('What you’re called').fill('Hal');
    await page.getByLabel('What you’re called').blur();
    await expect(page.locator('#who')).toContainText('Hal');
    const phones: Page[] = [];
    for (const name of ['Ana', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus']) phones.push(await join(page, context, name));
    for (const phone of phones) {
      await expect(phone.locator('#pad-detail')).toHaveText('All eight are in. Anybody can start.');
      await expect(phone.locator('#pad-who li')).toHaveText([/^Hal/, /^Ana/, /^Ben/, /^Cleo/, /^Dev/, /^Eli/, /^Fay/, /^Gus/]);
    }
    await expect(phones[2]!.locator('#pad-who li', { hasText: 'you' })).toHaveText(/^Cleo/);
    await phones[2]!.bringToFront();
    await phones[2]!.getByRole('button', { name: 'Rack ’em' }).tap();
    for (const phone of phones) {
      await expect(phone.locator('#player')).toHaveAttribute('data-playing', '', { timeout: 10_000 });
      await expect(phone.locator('#pad-who')).toBeHidden();
    }
    // Everybody but Hal piles up, one after the other.
    for (const phone of phones) {
      await phone.bringToFront();
      await lose(async () => {
        await drag(phone, 0, 160, 3);
        await phone.waitForTimeout(100);
      }, async () => !(await phone.locator('#player').evaluate((el) => el.hasAttribute('data-playing'))));
    }
    await expect(page.locator('#call-title')).toHaveText('Hal wins');
    await expect(phones[6]!.locator('#pad-title')).toHaveText('Hal wins');
    await expect(phones[6]!.locator('#pad-detail')).toHaveText('You came 2nd');
  });
});

test('the lobby gives everybody a table, and hears who won', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('./tools/lobby/');
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const enter = async (name: string) => {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    return phone;
  };
  const ana = await enter('Ana');
  const ben = await enter('Ben');
  await ana.getByRole('button', { name: '6 Ball Monty Up to 8 people' }).click();
  await expect(page.locator('.world.is-ahead')).toContainText('6 Ball Monty');
  await ana.getByRole('button', { name: 'Quick' }).click();
  await ana.getByRole('button', { name: 'Start 6 Ball Monty' }).click();

  const match = page.frameLocator('#frame iframe');
  await expect(match.locator('.stage')).toHaveAttribute('data-phase', 'play', { timeout: 20_000 });
  const pad = ben.frameLocator('#frame iframe');
  await expect(pad.locator('#player')).toHaveAttribute('data-playing', '');
  await ben.bringToFront();
  await lose(async () => {
    await drag(ben, 0, 160, 3);
    await ben.waitForTimeout(250);
  }, async () => (await match.locator('.stage').getAttribute('data-phase')) !== 'play');
  await expect(page.locator('#card-title')).toHaveText('Ana wins', { timeout: 15_000 });
  // The lobby counts the wins, of all its games.
  await expect(match.locator('#results tbody th')).toHaveText(['Ana', 'Ben']);
  await expect(match.locator('#results thead th')).toHaveText(['Last game', 'Popped', 'Shapes', 'Eights', 'Chain']);
  await ana.getByRole('button', { name: 'Pick another game' }).click();
  await expect(page.locator('.person', { hasText: 'Ana' }).locator('.wins')).toHaveText('1 win');
});
