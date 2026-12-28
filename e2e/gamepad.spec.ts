import type { BrowserContext, Page } from '@playwright/test';
import { BOARD, gridOf, homeOf } from '../tools/jigsaw/cut.ts';
import { deal } from '../tools/jigsaw/table.ts';
import { nextPicture } from '../tools/jigsaw/text.ts';
import { expect, test } from './fixtures.ts';
import { fakePads, hold, letGo, press, shakes, unplug } from './pads.ts';

// As in kendo.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(async ({ context }) => {
  await context.routeWebSocket(/^wss:/, () => {});
  await fakePads(context);
});

const game = (page: Page) => page.frameLocator('#frame iframe');
const marked = (page: Page) => page.locator('#pad-menu .is-marked');

async function openPhone(context: BrowserContext, url: string): Promise<Page> {
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(url);
  return phone;
}
/** Moves the first gamepad's hand on the jigsaw this far, in table units: most of the way with the stick, the rest with the cross. */
const travel = (page: Page, x: number, y: number) =>
  page.evaluate(
    async ([x, y]) => {
      const pads = (window as unknown as { fakePads: unknown[] }).fakePads;
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const show = (axes: number[], down: number) => void (pads[0] = { index: 0, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === down, value: 0 })) });
      for (const [axis, far] of [x, y].entries()) {
        let left = far;
        while (Math.abs(left) > 2) {
          const [way, quick] = [Math.sign(left), Math.abs(left) > 60];
          const since = performance.now();
          show(quick ? (axis ? [0, way] : [way, 0]) : [0, 0], quick ? -1 : axis ? (way < 0 ? 12 : 13) : way < 0 ? 14 : 15);
          await frame();
          left -= (way * (quick ? 950 : 150) * Math.min(50, performance.now() - since)) / 1000;
        }
        show([0, 0], -1);
        await frame();
        await frame();
      }
    },
    [x, y] as const,
  );
const secretOf = (page: Page, name: string) => page.evaluate((n) => sessionStorage.getItem(`plokmin:${n}:room`), name);

test('two gamepads run the lobby without a phone: join, choose, fight, pause, and go back', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('./tools/lobby/');
  await expect(page.locator('#floor')).toContainText('Got a gamepad? Press any button.');
  await press(page, 'x');
  await press(page, 'a', 1);
  await expect(page.locator('.person')).toHaveText(['Pad 1', 'Pad 2']);

  // The host's gamepad and a mouse share a corner. It is for whichever was used last.
  await page.mouse.move(700, 600);
  await page.mouse.move(720, 620);
  await expect(page.locator('#mouse-keys')).toBeVisible();
  await expect(page.locator('#pad-menu')).toBeHidden();
  await press(page, 'b');
  await expect(page.locator('#mouse-keys')).toBeHidden();
  await expect(page.locator('#pad-menu')).toBeVisible();

  // Only the first one is the host.
  await press(page, 'right', 1);
  const front = page.locator('.world.is-ahead');
  await expect(front).toContainText('Tennis');
  // The posters hang in a grid. Down goes to another row, and up comes back.
  const height = (name: string) => page.locator('.world', { hasText: name }).evaluate((el) => Number(el.style.getPropertyValue('--y')));
  await press(page, 'down');
  await expect(front).not.toContainText('Tennis');
  expect(await front.evaluate((el) => Number(el.style.getPropertyValue('--y')))).toBeGreaterThan(await height('Tennis'));
  await press(page, 'up');
  await expect(front).toContainText('Tennis');
  await expect(marked(page)).toHaveCount(0);
  await press(page, 'x');
  await press(page, 'right');
  await expect(marked(page)).toHaveText('SpeedClub');
  await press(page, 'b');
  await expect(marked(page)).toHaveCount(0);
  await press(page, 'right');
  await press(page, 'a');

  // Each says when they have read what the buttons do.
  await expect(game(page).locator('.stage')).toBeVisible();
  await expect(page.locator('#pad-help')).toContainText('A: cut down');
  await press(page, 'a');
  await expect(page.locator('#card-people .is-ready')).toHaveText(['Pad 1 ✓']);
  await press(page, 'a', 1);
  await expect(page.locator('#card')).toBeHidden();
  await expect(game(page).locator('#call-title')).toHaveText('Begin!', { timeout: 10_000 });
  // One of them only watches, so the other wins.
  await expect(async () => {
    await press(page, 'a');
    await expect(game(page).locator('#call-title')).toHaveText(/^Pad 1 (scores|wins)/, { timeout: 700 });
  }).toPass({ timeout: 15_000 });
  expect(await shakes(page)).toBeGreaterThan(0);

  await press(page, 'start');
  await expect(page.locator('#card-title')).toHaveText('Paused');
  await expect(page.locator('#card-pads')).toContainText('A: Carry on');
  await press(page, 'a');
  await expect(page.locator('#card-title')).not.toHaveText('Paused');
  // Out of batteries, and back in the same place.
  await unplug(page, 1);
  await expect(page.locator('.person', { hasText: 'Pad 2' })).toHaveClass(/is-away/);
  await press(page, 'b', 1);
  await expect(page.locator('.person', { hasText: 'Pad 2' })).not.toHaveClass(/is-away/);
  await press(page, 'start');
  await press(page, 'y');
  // They know the buttons by now, so it starts by itself.
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  await press(page, 'start');
  await press(page, 'b');
  await expect(front).toContainText('Kendo');
});

test('a phone and a gamepad share the lobby, and games with something to hide are for phones', async ({ page, context }) => {
  await page.goto('./tools/lobby/');
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const ana = await openPhone(context, './join/');
  await ana.getByLabel('Letters on the big screen').fill(code);
  await ana.getByLabel('Your name').fill('Ana');
  await ana.getByRole('button', { name: 'Join' }).click();
  await expect(ana.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
  await page.bringToFront();
  await press(page, 'a');
  await expect(page.locator('.person')).toHaveText(['Ana', 'Pad 1']);

  // Ana has a gamepad too, paired with her phone. It works the buttons there.
  await ana.bringToFront();
  await ana.getByRole('button', { name: /^Cards/ }).click();
  await ana.getByRole('button', { name: 'Hold’em', exact: true }).click();
  await expect(ana.locator('#start')).toHaveText('Needs 1 more phone');
  await ana.getByRole('button', { name: /^Bowling/ }).click();
  await expect(ana.locator('#start')).toHaveText('Start Bowling');
  await press(ana, 'a');
  await expect(ana.locator('.pad-focus')).toHaveText('Start Bowling');
  await press(ana, 'a');
  // Any button picks up the ball, instead of a tap and pointing at the screen.
  await expect(game(ana).locator('#phone')).toHaveAttribute('data-step', /pickup|play/);
  await press(ana, 'x');
  await expect(game(ana).locator('#phone')).toHaveAttribute('data-input', 'pad');
  await page.bringToFront();
  await press(page, 'a');
  await expect(page.locator('#card')).toBeHidden();

  // Start is the menu, on the phone as well.
  await ana.bringToFront();
  await press(ana, 'start');
  await expect(ana.locator('#menu-title')).toHaveText('Paused');
  await press(ana, 'start');
  await expect(ana.locator('#phone')).toHaveAttribute('data-view', 'game');
});

test('one gamepad bowls at the big screen, with nothing paired', async ({ page }) => {
  await page.goto('./tools/bowling/');
  await expect(page.locator('.tip-pad')).toContainText('Press any of its buttons to join');
  await press(page, 'a');
  await expect(page.locator('#phone-state')).toHaveText('1 gamepad connected');
  await press(page, 'start');
  await expect(page.locator('.stage')).toContainText('Stick to aim', { timeout: 10_000 });
  await hold(page, { keys: ['a'] });
  await expect(page.locator('.stage')).toContainText('Let go of A to bowl');
  await page.waitForTimeout(700);
  await letGo(page);
  // It knocks something over, and the score says so.
  await expect(page.locator('.sheet .total').first()).not.toHaveText('0', { timeout: 15_000 });
  await press(page, 'back');
  await expect(page.locator('#panel')).toBeVisible();
});

test('two gamepads each have a hand on the jigsaw, and one of them puts the first piece in its place', async ({ page }) => {
  const ROLL = 0.5;
  await page.addInitScript((roll) => void (Math.random = () => roll), ROLL);
  await page.goto('./tools/jigsaw/');
  await press(page, 'a');
  await press(page, 'a', 1);
  await expect(page.locator('#phone-state')).toHaveText('2 gamepads connected');
  await press(page, 'start');
  await expect(page.locator('#progress')).toHaveText(/^0 of 48/);
  // As dealt, so it is known where the first piece lies.
  const table = deal({ picture: nextPicture('any', null, ROLL), size: 48, seed: Math.floor(ROLL * 2 ** 31), guide: true });
  await page.waitForTimeout(3000);
  const { w, h } = gridOf(48);
  const [home, off] = [homeOf(48, 0), table.groups.get(0)!];
  await travel(page, home.x + off.x + w / 2 - (BOARD.x + BOARD.w / 16), home.y + off.y + h / 2 - (BOARD.y + BOARD.h * 0.6));
  await press(page, 'a');
  await expect(page.locator('#crew .is-busy')).toHaveText('Player 1');
  await travel(page, -off.x, -off.y);
  await press(page, 'a');
  await expect(page.locator('#progress')).toHaveText(/^1 of 48/);
  await expect(page.locator('#crew li').first()).toHaveText('Player 11');
});

test('a gamepad paired with a phone: putting, and starting a fight', async ({ page, context }) => {
  test.setTimeout(60_000);
  // Mini Golf, without picking up the phone first.
  await page.goto('./tools/mini-golf/');
  const golfer = await openPhone(context, `${page.url()}#putter=${await secretOf(page, 'mini-golf')}`);
  await expect(golfer.locator('#phone-link')).toContainText('as player 1', { timeout: 15_000 });
  await press(golfer, 'a');
  await expect(golfer.locator('#phone')).toHaveAttribute('data-input', 'pad');
  await expect(golfer.locator('.phone-pad')).toContainText('Hold A: swing back');
  await press(golfer, 'start');
  await page.bringToFront();
  await expect(page.locator('#hint-1')).toContainText('Tap the phone to lock the line', { timeout: 10_000 });
  await golfer.bringToFront();
  await hold(golfer, { keys: ['a'] });
  await golfer.waitForTimeout(600);
  await letGo(golfer);
  await expect(golfer.locator('#phone-title')).not.toHaveText('Your turn');
  await golfer.close();

  // Topping Out, from the name to the fight. The first press marks a button, the second presses it.
  await page.goto('./tools/topping-out/');
  const rigger = await openPhone(context, `${page.url()}#pad=${await secretOf(page, 'topping-out')}`);
  await rigger.getByLabel('Your name').fill('Ana');
  await press(rigger, 'a');
  await press(rigger, 'a');
  await expect(rigger.locator('#player-link')).toHaveText('Connected as Ana', { timeout: 15_000 });
  await press(rigger, 'a');
  await press(rigger, 'a');
  await expect(rigger.locator('#player')).toHaveAttribute('data-playing', '');
  await page.bringToFront();
  await expect(page.locator('#panel')).toBeHidden();
});

test('a Hold’em hand is played with a gamepad on the phone, cards and all', async ({ page, context }) => {
  await page.goto('./tools/holdem/');
  const url = `${page.url()}#hand=${await secretOf(page, 'holdem')}`;
  const sit = async (name: string) => {
    const phone = await openPhone(context, url);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Sit down' }).click();
    await expect(phone.locator('#player-link')).toHaveText(`Connected as ${name}`, { timeout: 15_000 });
    return phone;
  };
  const [ana, ben] = [await sit('Ana'), await sit('Ben')];
  await ben.locator('.hand-actions').getByRole('button', { name: 'Start the game' }).click();
  await expect(ana.locator('.hand-call h1')).toHaveText('Your turn');
  await ana.bringToFront();
  // The first press only marks a button, so nobody bets by accident.
  await press(ana, 'a');
  await expect(ana.locator('.pad-focus')).toHaveCount(1);
  await expect(ana.locator('.hand-call h1')).toHaveText('Your turn');
  const button = ana.locator('.pad-focus');
  await expect(button).toHaveText('Call 10');
  // Up to the cards, for a look at them.
  await press(ana, 'up');
  await press(ana, 'a');
  await expect(ana.locator('.hand-cards .pl-card[aria-label="Face-down card"]')).toHaveCount(0);
  await press(ana, 'down');
  await expect(button).toHaveText('Call 10');
  await press(ana, 'left');
  await expect(button).toHaveText('Fold');
  await press(ana, 'a');
  await expect(ana.locator('.hand-call h1')).not.toHaveText('Your turn');
});
