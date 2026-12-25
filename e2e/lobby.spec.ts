import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// As in kendo.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const game = (page: Page) => page.frameLocator('#frame iframe');
const person = (tv: Page, name: string) => tv.locator('.person', { hasText: name });

async function openLobby(page: Page): Promise<string> {
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  return (await page.locator('#code').innerText()).replace(/\s/g, '');
}

async function joinWith(context: BrowserContext, code: string, name: string): Promise<Page> {
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto('./join/');
  await phone.getByLabel('Letters on the big screen').fill(code.toLowerCase());
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
  return phone;
}

/** Without sensors the phone goes straight to swiping. */
const pickUp = (phone: Page) => game(phone).locator('#phone-pickup').click();

async function swipe(phone: Page, from: [number, number], to: [number, number]): Promise<void> {
  const pad = (await game(phone).locator('#pad').boundingBox())!;
  const at = ([x, y]: [number, number]) => [pad.x + pad.width * x, pad.y + pad.height * y] as const;
  await phone.mouse.move(...at(from));
  await phone.mouse.down();
  await phone.mouse.move(...at(to), { steps: 6 });
  await phone.mouse.up();
}

test('four people join with the code, vote, and play Kendo two at a time', async ({ page, context }) => {
  test.setTimeout(120_000);
  const code = await openLobby(page);
  const [ana, ben, cleo, dev] = [await joinWith(context, code, 'Ana'), await joinWith(context, code, 'Ben'), await joinWith(context, code, 'Cleo'), await joinWith(context, code, 'Dev')];
  await expect(page.locator('.person')).toHaveCount(4);
  await expect(person(page, 'Ana')).toHaveClass(/is-host/);
  await expect(ben.getByRole('heading', { name: 'Ana picks the game' })).toBeVisible();
  await expect(ben.locator('#start')).toBeHidden();

  // The host opens a vote. It is tied until their own vote.
  await ana.getByRole('button', { name: 'Let everyone vote' }).click();
  await ben.getByRole('button', { name: 'Bowling' }).click();
  await cleo.getByRole('button', { name: 'Kendo' }).click();
  await expect(page.locator('#floor')).toHaveText('Pick a game on your phone. 2 of 4 have voted.');
  await expect(ana.locator('#start')).toHaveText('It’s a tie, so your vote decides');
  await expect(ana.locator('#start')).toBeDisabled();
  await ana.getByRole('button', { name: 'Kendo' }).click();
  await ana.getByRole('button', { name: 'Start Kendo' }).click();

  // The first two play, and the other two are told when it is their turn.
  await expect(page.locator('#card-title')).toHaveText('Pick up your swords');
  await expect(cleo.getByRole('heading', { name: 'You’re up next' })).toBeVisible();
  await Promise.all([pickUp(ana), pickUp(ben)]);
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  await expect(page.locator('#next')).toHaveText('Next up: Cleo and Dev');
  await expect(game(page).locator('#score-1')).toContainText('Ana');
  await page.bringToFront();
  await expect(async () => {
    await swipe(ana, [0.5, 0.2], [0.5, 0.8]);
    await expect(page.locator('#card-title')).toHaveText('Ana wins', { timeout: 500 });
  }).toPass({ timeout: 60_000, intervals: [100] });
  await expect(person(page, 'Ana').locator('.wins')).toHaveText('1 win');
  await expect(ana.getByRole('heading', { name: 'You win!' })).toBeVisible();

  // One press for the next pair, and nobody joins again.
  await ana.getByRole('button', { name: 'Start the next game' }).click();
  await expect(game(cleo).locator('#phone-pickup')).toBeVisible();
  await expect(game(dev).locator('#phone-pickup')).toBeVisible();
  await expect(ana.getByRole('heading', { name: 'You’re up next' })).toBeVisible();
  await ana.getByRole('button', { name: 'Back to the lobby' }).click();
  await expect(page.locator('#lobby')).toBeVisible();
});

test('a phone that has picked up a racket keeps it from game to game', async ({ page, context }) => {
  test.setTimeout(60_000);
  await context.grantPermissions(['accelerometer', 'gyroscope']);
  const code = await openLobby(page);
  const ana = await joinWith(context, code, 'Ana');
  const ben = await joinWith(context, code, 'Ben');
  // Sensors report all the time, to the page and to the game inside it.
  for (const phone of [ana, ben]) {
    await phone.evaluate(() =>
      setInterval(() => {
        for (const w of [window, document.querySelector('iframe')?.contentWindow as typeof window | undefined]) {
          if (!w?.DeviceOrientationEvent) continue;
          w.dispatchEvent(new w.DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 15, gamma: 0 }));
          w.dispatchEvent(new w.DeviceMotionEvent('devicemotion', { rotationRate: { alpha: 1, beta: 0, gamma: 0 }, interval: 16 }));
        }
      }, 20),
    );
  }
  await ana.getByRole('button', { name: 'Start Tennis' }).click();
  for (const phone of [ana, ben]) {
    await pickUp(phone);
    await game(phone).locator('[data-for=aim] button').click();
  }
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  await expect(game(page).locator('.score').first()).toBeVisible();

  // The next game starts without anybody touching their phone.
  await ana.getByRole('button', { name: 'Back to the lobby' }).click();
  await ana.getByRole('button', { name: 'Kendo' }).click();
  await ana.getByRole('button', { name: 'Start Kendo' }).click();
  await expect(page.locator('#game')).toBeVisible();
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  await expect(game(ana).locator('#phone')).toHaveAttribute('data-input', 'motion');
});

test('a dropped phone and a reloaded screen both find their way back', async ({ page, context }) => {
  test.setTimeout(90_000);
  const code = await openLobby(page);
  const ana = await joinWith(context, code, 'Ana');
  const ben = await joinWith(context, code, 'Ben');
  const cleo = await joinWith(context, code, 'Cleo');
  await ana.getByRole('button', { name: 'Bowling' }).click();
  await ana.getByRole('button', { name: 'Start Bowling' }).click();
  await Promise.all([ana, ben, cleo].map(pickUp));
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  await expect(game(ben).locator('#phone')).toHaveAttribute('data-player', '2');

  // Ben's phone reloads in the middle of the game, and is the same player as before.
  await ben.reload();
  await pickUp(ben);
  await expect(game(ben).locator('#phone')).toHaveAttribute('data-player', '2', { timeout: 15_000 });
  await expect(game(ben).locator('#phone-title')).not.toHaveText('Ready');

  // The big screen reloads: the game is gone, but not the people, and the code is the same.
  await page.reload();
  await expect(page.locator('#code')).toHaveAttribute('aria-label', `Room code ${[...code].join(' ')}`);
  await expect(page.locator('.person')).toHaveCount(3);
  await expect(page.locator('.person.is-away')).toHaveCount(0, { timeout: 20_000 });
  await expect(ana.getByRole('heading', { name: 'You’re the host. Pick a game.' })).toBeVisible();
});

test('the host can hand over, remove someone, and is replaced when they leave', async ({ page, context }) => {
  test.setTimeout(60_000);
  const code = await openLobby(page);
  const ana = await joinWith(context, code, 'Ana');
  const ben = await joinWith(context, code, 'Ben');
  const cleo = await joinWith(context, code, 'Cleo');

  await ana.getByRole('button', { name: 'See the 3 people' }).click();
  await ana.getByRole('button', { name: 'Remove Cleo' }).click();
  await expect(cleo.getByRole('heading', { name: 'You’re out of the room' })).toBeVisible();
  await expect(page.locator('.person')).toHaveCount(2);
  await cleo.getByRole('button', { name: 'Join again' }).click();
  await cleo.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.locator('.person')).toHaveCount(3, { timeout: 15_000 });

  await ana.getByRole('button', { name: 'Make Ben the host' }).click();
  await expect(person(page, 'Ben')).toHaveClass(/is-host/);
  await expect(ana.getByRole('heading', { name: 'Ben picks the game' })).toBeVisible();

  await ben.getByRole('button', { name: 'See the 3 people' }).click();
  await ben.getByRole('button', { name: 'Leave the room' }).click();
  await expect(person(page, 'Ana')).toHaveClass(/is-host/);

  // Going quiet passes it on too, a little later.
  await ana.close();
  await expect(person(page, 'Cleo')).toHaveClass(/is-host/, { timeout: 25_000 });
  await expect(cleo.getByRole('button', { name: 'Start Tennis' })).toBeVisible();
});

test('a wrong code says so, and the big screen runs from the command palette', async ({ page, context }) => {
  test.setTimeout(45_000);
  const code = await openLobby(page);
  const lost = await context.newPage();
  await lost.goto('./join/');
  await lost.getByRole('button', { name: 'Join' }).click();
  await expect(lost.locator('#join-note')).toHaveText('Type the four letters from the big screen');
  await lost.getByLabel('Letters on the big screen').fill(code === 'BBBB' ? 'CCCC' : 'BBBB');
  await lost.getByLabel('Your name').fill('Eve');
  await lost.getByRole('button', { name: 'Join' }).click();
  await expect(lost.locator('#join-note')).toContainText('No room is called', { timeout: 20_000 });

  await page.bringToFront();
  const command = async (line: string) => {
    await page.keyboard.press('ControlOrMeta+k');
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  };
  await command('start');
  await expect(page.locator('.palette').getByRole('status')).toHaveText('Nobody has joined yet');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Bowling' }).click();
  await expect(page.locator('.world.is-ahead')).toHaveCount(0);
  await joinWith(context, code, 'Ana');
  await expect(page.locator('.world.is-ahead')).toContainText('Bowling');
  await page.bringToFront();
  await command('start');
  await expect(page.locator('#card-title')).toHaveText('Pick up your bowling ball');
  await page.keyboard.press('Escape');
  await expect(page.locator('#lobby')).toBeVisible();
});
