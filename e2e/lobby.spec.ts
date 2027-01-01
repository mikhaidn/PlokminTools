import type { BrowserContext, Page, WebSocketRoute } from '@playwright/test';
import { heardBy, levelOf, listen, tunesIn } from './ears.ts';
import { expect, test } from './fixtures.ts';

// As in kendo.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

/** Brokers that let everybody in and pass nothing on, which is enough to be online. */
const connectBrokers = (context: BrowserContext) =>
  context.routeWebSocket(/^wss:/, (ws) =>
    ws.onMessage((data) => {
      const type = (data as Buffer)[0]! >> 4;
      if (type === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
      if (type === 8) ws.send(Buffer.from([0x90, 3, 0, 1, 0]));
      if (type === 12) ws.send(Buffer.from([0xd0, 0]));
    }),
  );

/** Brokers that do pass messages on, to every page in the contexts they are given. */
function relayBrokers(): (context: BrowserContext) => Promise<void> {
  const joined = new Map<WebSocketRoute, string>();
  /** The topic, after a packet's length and whatever comes before the topic. */
  const topicIn = (data: Buffer, skip: number) => {
    let at = 1;
    while (data[at++]! & 128);
    at += skip;
    return data.toString('utf8', at + 2, at + 2 + data.readUInt16BE(at));
  };
  return (context) =>
    context.routeWebSocket(/^wss:/, (ws) => {
      ws.onMessage((message) => {
        const data = message as Buffer;
        const type = data[0]! >> 4;
        if (type === 1) ws.send(Buffer.from([0x20, 2, 0, 0]));
        if (type === 8) {
          joined.set(ws, `${ws.url()} ${topicIn(data, 2)}`);
          ws.send(Buffer.from([0x90, 3, 0, 1, 0]));
        }
        if (type === 3) for (const [other, topic] of joined) if (topic === `${ws.url()} ${topicIn(data, 0)}`) other.send(data);
        if (type === 12) ws.send(Buffer.from([0xd0, 0]));
      });
      ws.onClose(() => void joined.delete(ws));
    });
}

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

test('somebody alone practises against the wall, and checks the TV from the host’s menu', async ({ page, context }) => {
  const ana = await joinWith(context, await openLobby(page), 'Ana');
  await ana.getByRole('button', { name: 'Tennis 2 at a time' }).click();
  await ana.getByRole('button', { name: 'Wall practice' }).click();
  await ana.getByRole('button', { name: 'Start Tennis' }).click();
  await pickUp(ana);
  await expect(game(page).locator('.stage')).toHaveAttribute('data-game', 'practice');
  await expect(game(page).locator('.stage')).toHaveAttribute('data-phase', /ready|rally/);
  // Whoever walks in can still join.
  await expect(page.locator('#join-qr')).toBeVisible();
  await expect(page.locator('#join')).toContainText((await page.locator('#code').textContent())!);
  await expect(page.locator('#join')).toContainText('/PlokminTools/join');
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await ana.getByRole('button', { name: 'Check the TV’s delay' }).click();
  await expect(game(page).getByRole('heading', { name: 'Tap when the ball lands' })).toBeVisible();
  await expect(game(ana).getByRole('heading', { name: 'Tap when the ball lands' })).toBeVisible();
  await game(page).getByRole('button', { name: 'Close' }).click();
  await expect(game(ana).locator('#phone')).toHaveAttribute('data-step', 'play');
});

test('four people join with the code, vote, and play Kendo two at a time', async ({ page, context }) => {
  test.setTimeout(120_000);
  const code = await openLobby(page);
  const [ana, ben, cleo, dev] = [await joinWith(context, code, 'Ana'), await joinWith(context, code, 'Ben'), await joinWith(context, code, 'Cleo'), await joinWith(context, code, 'Dev')];
  await expect(page.locator('.person')).toHaveCount(4);
  await expect(person(page, 'Ana')).toHaveClass(/is-host/);
  await expect(ben.getByRole('heading', { name: 'Ana picks the game' })).toBeVisible();
  await expect(ben.locator('#start')).toBeHidden();

  // The host opens a vote. It is tied until their own vote.
  await ana.getByRole('button', { name: 'Hold a vote' }).click();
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
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await ana.getByRole('button', { name: 'Pick another game' }).click();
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
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await ana.getByRole('button', { name: 'Pick another game' }).click();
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
  await expect(ana.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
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

  // Cleo only stood in: the role is Ana's again when they come back, here with nothing but the name.
  await joinWith(context, code, 'Ana');
  await expect(person(page, 'Ana')).toHaveClass(/is-host/, { timeout: 15_000 });
  await expect(cleo.getByRole('heading', { name: 'Ana picks the game' })).toBeVisible();
});

test('the host runs a game from their phone: settings, pause, start over', async ({ page, context }) => {
  test.setTimeout(90_000);
  const code = await openLobby(page);
  const ana = await joinWith(context, code, 'Ana');
  const ben = await joinWith(context, code, 'Ben');
  const menu = ana.getByRole('button', { name: 'Menu', exact: true });
  await ana.getByRole('button', { name: 'Bowling' }).click();
  await ana.getByRole('button', { name: '5', exact: true }).click();
  await ana.getByRole('button', { name: 'Start Bowling' }).click();

  // While the menu is open the game doesn't start.
  await menu.click();
  await pickUp(ben);
  await expect(page.locator('#card-detail')).toHaveText('Ana has the menu open');
  await ana.getByRole('button', { name: 'Done' }).click();
  await expect(ben.getByRole('button', { name: 'Menu', exact: true })).toBeHidden();
  await pickUp(ana);
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  // Nothing of the game's own setup shows, and the setting has arrived.
  await expect(game(page).locator('.panel, .app-header').filter({ visible: true })).toHaveCount(0);
  await expect(game(page).locator('#sheet-1 td')).toHaveCount(6);

  await menu.click();
  await expect(page.locator('#card-title')).toHaveText('Paused');
  await expect(ben.locator('#held-text')).toHaveText('Ana has the menu open');
  const tick = async () => {
    await page.bringToFront();
    return game(page).locator('#net-stats').textContent();
  };
  await page.evaluate(() => document.querySelector('iframe')!.contentDocument!.querySelector('#net-stats')!.removeAttribute('hidden'));
  const before = await tick();
  await page.waitForTimeout(500);
  expect(await tick()).toBe(before);
  await ana.getByRole('button', { name: 'Carry on' }).click();
  await expect(ben.locator('#held')).toBeHidden();
  await expect.poll(tick).not.toBe(before);

  // The same two again, with a new setting, and nobody picks anything up.
  await menu.click();
  await ana.getByRole('button', { name: '3', exact: true }).click();
  await ana.getByRole('button', { name: 'Start over' }).click();
  await expect(game(page).locator('#sheet-2 td')).toHaveCount(4, { timeout: 15_000 });
});

test('the big screen has music before anybody has joined', async ({ page, context }) => {
  await listen(context);
  await openLobby(page);
  await page.locator('#floor').click();
  await expect.poll(() => tunesIn(page)).toBe(1);
  await expect.poll(() => levelOf(page)).toBeGreaterThan(0.002);
  await expect(page.getByRole('button', { name: 'Click for sound' })).toBeHidden();

  await page.getByRole('button', { name: 'Stop music' }).click();
  await expect.poll(() => tunesIn(page)).toBe(0);
  await page.getByRole('button', { name: 'Play music' }).click();
  await expect.poll(() => tunesIn(page)).toBe(1);

  // Browsing away, and back.
  const look = (away: boolean) => page.evaluate((hidden) => {
    Object.defineProperties(document, { hidden: { configurable: true, value: hidden }, visibilityState: { configurable: true, value: hidden ? 'hidden' : 'visible' } });
    document.dispatchEvent(new Event('visibilitychange'));
  }, away);
  await look(true);
  await expect.poll(() => tunesIn(page)).toBe(0);
  await expect.poll(() => levelOf(page)).toBeLessThan(0.0001);
  await look(false);
  await expect.poll(() => tunesIn(page)).toBe(1);
});

test('the host sets how loud the big screen is, in the lobby and in every game', async ({ page, context }) => {
  test.setTimeout(40_000);
  await listen(context);
  const code = await openLobby(page);
  const ana = await joinWith(context, code, 'Ana');
  const ben = await joinWith(context, code, 'Ben');
  const sound = (level: string) => ana.getByRole('group', { name: 'TV sound' }).filter({ visible: true }).getByRole('button', { name: level });

  // A browser lets a page make sound once somebody has pressed something on it.
  await ana.getByRole('button', { name: 'See the 2 people in the room' }).click();
  await expect(sound('Loud')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Shift');
  // Now the lobby's own music plays, and is the first thing heard.
  await expect.poll(() => tunesIn(page)).toBe(1);
  await expect.poll(() => levelOf(page)).toBeGreaterThan(0.002);
  expect((await heardBy(page)).count).toBe(1);
  await sound('Quiet').click();
  await expect.poll(() => heardBy(page)).toEqual({ loudness: expect.closeTo(0.2), count: 2 });
  await ben.getByRole('button', { name: 'See the 2 people in the room' }).click();
  await expect(ben.getByRole('heading', { name: 'In the room' })).toBeVisible();
  await expect(ben.getByRole('group', { name: 'TV sound' })).toBeHidden();
  await ben.getByRole('button', { name: 'Done' }).click();
  await ana.getByRole('button', { name: 'Done' }).click();

  // The host can also mute it without looking for that, and gets back what it was.
  const mute = ana.getByRole('button', { name: 'Mute the big screen', exact: true });
  const unmute = ana.getByRole('button', { name: 'Unmute the big screen', exact: true });
  await mute.click();
  await expect.poll(async () => (await heardBy(page)).loudness).toBe(0);
  await unmute.click();
  await expect.poll(async () => (await heardBy(page)).loudness).toBeCloseTo(0.2);
  await expect(ben.getByRole('button', { name: 'Mute the big screen' })).toBeHidden();

  // The game starts that loud, without anybody touching the big screen again.
  await ana.getByRole('button', { name: 'Cards' }).click();
  await ana.getByRole('button', { name: 'Hold’em', exact: true }).click();
  await ana.getByRole('button', { name: 'Start Hold’em' }).click();
  await expect(page.locator('#card')).toBeHidden({ timeout: 15_000 });
  await expect.poll(async () => (await heardBy(game(page))).count, { timeout: 15_000 }).toBeGreaterThan(0);
  expect((await heardBy(game(page))).loudness).toBeCloseTo(0.2);

  // It can be muted without holding the game still.
  await mute.click();
  await expect.poll(async () => (await heardBy(game(page))).loudness).toBe(0);
  await expect(page.locator('#card')).toBeHidden();
  await expect(ben.getByRole('button', { name: 'Mute the big screen' })).toBeHidden();
  await unmute.click();
  await expect.poll(async () => (await heardBy(game(page))).loudness).toBeCloseTo(0.2);

  // And follows the menu during the game, where it is no reason to start over.
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(sound('Quiet')).toHaveAttribute('aria-pressed', 'true');
  await sound('Off').click();
  await expect.poll(async () => (await heardBy(game(page))).loudness).toBe(0);
  await sound('Medium').click();
  await expect.poll(async () => (await heardBy(game(page))).loudness).toBeCloseTo(0.5);

  // Music plays while the game is on, unless the host would rather not.
  const music = (to: string) => ana.getByRole('group', { name: 'Music' }).filter({ visible: true }).getByRole('button', { name: to });
  await expect.poll(() => tunesIn(game(page))).toBe(1);
  expect(await tunesIn(page)).toBe(0);
  await music('Off').click();
  await expect.poll(() => tunesIn(game(page))).toBe(0);
  await music('On').click();
  await expect.poll(() => tunesIn(game(page))).toBe(1);
  await ana.getByRole('button', { name: 'Pick another game' }).click();
  await ana.getByRole('button', { name: 'See the 2 people in the room' }).click();
  await expect(sound('Medium')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => tunesIn(page)).toBe(1);
  await music('Off').click();
  await expect.poll(() => tunesIn(page)).toBe(0);
});

test('every game takes every setting the lobby offers', async ({ page, context }) => {
  test.setTimeout(120_000);
  const code = await openLobby(page);
  const ana = await joinWith(context, code, 'Ana');
  await joinWith(context, code, 'Ben');
  const chosen: [string, string, string][] = [['Tennis', 'Tour', '#level'], ['Shuriken', '90', '#seconds'], ['Mini Golf', '6', '#holes'], ['Drawing', 'Dealt', '#first'], ['Cards', '2,000', '#stack']];
  const values = ['tour', '90', '6', 'deal', '2000'];
  for (const [i, [name, value, select]] of chosen.entries()) {
    await ana.locator('.choice', { hasText: name }).click();
    await ana.getByRole('button', { name: value, exact: true }).click();
    await ana.locator('#start').click();
    await ana.getByRole('button', { name: 'Menu', exact: true }).or(ana.locator('#menu-button')).filter({ visible: true }).click();
    // The big screen may still be opening the game.
    await expect(async () => {
      if (await page.locator('#card-title').innerText() === 'Paused') return;
      await ana.locator('#menu-start').click({ timeout: 500 });
      await ana.getByRole('button', { name: 'Menu', exact: true }).filter({ visible: true }).click({ timeout: 500 });
      await expect(page.locator('#card-title')).toHaveText('Paused', { timeout: 500 });
    }).toPass({ timeout: 15_000 });
    if (select === '#stack') await expect(game(page).locator('.seat').first()).toContainText(/2,000|1,9\d0/);
    else await expect(game(page).locator(select)).toHaveValue(values[i]!);
    await ana.getByRole('button', { name: 'Pick another game' }).click();
  }
});

test('a game’s page from before the lobby is opened again', async ({ page, context }) => {
  test.setTimeout(45_000);
  // What a browser's cache did once: the first page that comes is an old one, which knows of no lobby.
  await context.route(/tools\/bowling\/\?v=[^-]+$/, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Scan this</h1>' }));
  const code = await openLobby(page);
  const ana = await joinWith(context, code, 'Ana');
  await ana.getByRole('button', { name: 'Bowling' }).click();
  await ana.getByRole('button', { name: 'Start Bowling' }).click();
  await expect(game(ana).getByRole('heading', { name: 'Scan this' })).toBeVisible();
  await pickUp(ana);
  await expect(page.locator('#card')).toBeHidden({ timeout: 15_000 });
  await expect(game(page).locator('#lane-1')).toBeVisible();
});

test('the big screen keeps its room when it reloads before anybody has joined', async ({ page, context }) => {
  const code = await openLobby(page);
  await page.reload();
  await expect(page.locator('#code')).toHaveAttribute('aria-label', `Room code ${[...code].join(' ')}`);
  await joinWith(context, code, 'Ana');
});

test('a phone with an old code says so, and gets in with the letters', async ({ page, context }) => {
  test.setTimeout(60_000);
  await connectBrokers(context);
  const code = await openLobby(page);
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto('./join/#room=AAAAAAAAAAAAAAAAAAAAAA');
  await phone.getByLabel('Your name').fill('Ana');
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.getByRole('heading', { name: 'Finding the room…' })).toBeVisible();
  await expect(phone.getByRole('button')).toHaveCount(0);
  await expect(phone.getByRole('heading', { name: 'No answer from the big screen' })).toBeVisible({ timeout: 15_000 });
  await phone.getByRole('button', { name: 'Type the four letters' }).click();
  await phone.getByLabel('Letters on the big screen').fill(code);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
  await expect(phone.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
});

test('a phone gets in although the big screen’s first answers are lost', async ({ page, context }) => {
  await page.addInitScript(() => {
    const { send } = RTCDataChannel.prototype;
    let lost = 0;
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: never) {
      if (String(data).startsWith('{"r":"room"') && lost++ < 2) return;
      send.call(this, data);
    };
  });
  const phone = await joinWith(context, await openLobby(page), 'Ana');
  await expect(phone.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
  await expect(person(page, 'Ana')).toHaveCount(1);
});

test('a phone that is connected but never hears about the room says so, with the facts', async ({ page, context }) => {
  test.setTimeout(45_000);
  await page.addInitScript(() => {
    const { send } = RTCDataChannel.prototype;
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: never) {
      if (!String(data).startsWith('{"r":"room"')) send.call(this, data);
    };
  });
  const code = await openLobby(page);
  const phone = await context.newPage();
  await phone.goto('./join/');
  await phone.getByLabel('Letters on the big screen').fill(code);
  await phone.getByLabel('Your name').fill('Ana');
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.getByRole('heading', { name: 'Connected, but the room didn’t open' })).toBeVisible({ timeout: 20_000 });
  await expect(phone.locator('#wait-facts')).toContainText('connected 1');
});

test('a TV with a browser from 2020 can host, for phones that scan and phones that type', async ({ browser }) => {
  test.setTimeout(60_000);
  // Two browsers as far as the pages can tell, so they only meet through the brokers.
  const [tvs, phones] = await Promise.all([browser.newContext(), browser.newContext()]);
  const relay = relayBrokers();
  await Promise.all([relay(tvs), relay(phones)]);
  await tvs.addInitScript(() => {
    delete (Crypto.prototype as Partial<Crypto>).randomUUID;
    delete (Object as Partial<ObjectConstructor>).hasOwn;
    for (const kind of [Array, String, Object.getPrototypeOf(Int8Array)]) for (const name of ['at', 'findLast', 'findLastIndex', 'toReversed', 'toSorted', 'toSpliced', 'with']) delete kind.prototype[name];
  });
  const tv = await tvs.newPage();
  const code = await openLobby(tv);
  await joinWith(phones, code, 'Ana');
  await expect(person(tv, 'Ana')).toBeVisible();
  const secret = await tv.evaluate(() => JSON.parse(sessionStorage.getItem('plokmin:lobby')!).secret as string);
  const ben = await phones.newPage();
  await ben.goto(`./join/#room=${secret}`);
  await ben.getByLabel('Your name').fill('Ben');
  await ben.getByRole('button', { name: 'Join' }).click();
  await expect(person(tv, 'Ben')).toBeVisible({ timeout: 15_000 });
  await Promise.all([tvs.close(), phones.close()]);
});

test('without internet both sides say so', async ({ page, context }) => {
  test.setTimeout(45_000);
  await openLobby(page);
  const phone = await context.newPage();
  await phone.goto('./join/#room=AAAAAAAAAAAAAAAAAAAAAA');
  await phone.getByLabel('Your name').fill('Ana');
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.getByRole('heading', { name: 'This phone seems offline' })).toBeVisible({ timeout: 15_000 });
  await phone.getByRole('button', { name: 'Type the four letters' }).click();
  await phone.getByLabel('Letters on the big screen').fill('BBBB');
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#join-note')).toContainText('This phone can’t reach the service', { timeout: 15_000 });
  await expect(page.locator('#way-in')).toHaveText('Phones can’t join: this screen seems offline', { timeout: 15_000 });
});

test('a big screen saves the lobby and the games that were opened, not the whole site', async ({ page, context }) => {
  await openLobby(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const saved = () => page.evaluate(async () => {
    const shell = (await caches.keys()).find((name) => name.startsWith('shell-'))!;
    return (await (await caches.open(shell)).keys()).map(({ url }) => new URL(url).pathname.replace('/PlokminTools/', ''));
  });
  const before = await saved();
  expect(before).toContain('tools/lobby/');
  expect(before.filter((file) => file.startsWith('tools/'))).toEqual(['tools/lobby/']);
  expect(before.join()).not.toMatch(/pdf|dojo/);

  await page.mouse.move(700, 500);
  await page.mouse.move(720, 520);
  await page.getByRole('button', { name: 'Play with the keyboard' }).click();
  await page.getByRole('button', { name: 'Topping Out' }).first().click();
  await page.getByRole('button', { name: 'Start Topping Out' }).click();
  await expect(game(page).locator('#site')).toBeVisible();
  await expect.poll(async () => (await saved()).filter((file) => file.startsWith('tools/'))).toEqual(['tools/lobby/', 'tools/topping-out/']);
  expect((await saved()).some((file) => file.startsWith('assets/topping-out-'))).toBe(true);

  // Both are there without the internet.
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#code span')).toHaveCount(4);
});

test('after a deploy the big screen reloads itself, but never during a game', async ({ page, context }) => {
  test.setTimeout(45_000);
  const code = await openLobby(page);
  const ana = await joinWith(context, code, 'Ana');
  await ana.locator('#start').click();
  await expect(page.locator('#card-title')).toBeVisible();
  // As the new service worker says it when it takes over.
  await page.evaluate(() => {
    document.body.dataset.old = '';
    navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { build: 'newer' } }));
  });
  await page.waitForTimeout(3500);
  await expect(page.locator('body')).toHaveAttribute('data-old');
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await ana.getByRole('button', { name: 'Pick another game' }).click();
  await expect(page.locator('body')).not.toHaveAttribute('data-old', { timeout: 10_000 });
  await expect(person(page, 'Ana')).not.toHaveClass(/is-away/, { timeout: 15_000 });
});

test('a wrong code says so, and the big screen runs from the command palette', async ({ page, context }) => {
  test.setTimeout(60_000);
  await connectBrokers(context);
  const code = await openLobby(page);
  const lost = await context.newPage();
  await lost.goto('./join/');
  await lost.getByRole('button', { name: 'Join' }).click();
  await expect(lost.locator('#join-note')).toHaveText('Type the four letters from the big screen');
  await lost.getByLabel('Letters on the big screen').fill(code === 'BBBB' ? 'CCCC' : 'BBBB');
  await lost.getByLabel('Your name').fill('Eve');
  await lost.getByRole('button', { name: 'Join' }).click();
  await expect(lost.locator('#join-note')).toContainText('No screen answers to', { timeout: 20_000 });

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
  await expect(page.locator('.world.is-ahead')).toContainText('Bowling');
  await joinWith(context, code, 'Ana');
  await expect(page.locator('.world.is-ahead')).toContainText('Bowling');
  await page.bringToFront();
  await command('start');
  await expect(page.locator('#card-title')).toHaveText('Pick up your bowling ball');
  await expect(page.locator('.palette')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#lobby')).toBeVisible();
});

test('the mouse runs the big screen, without being one of the players', async ({ page, context }) => {
  test.setTimeout(90_000);
  const code = await openLobby(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  // Nothing extra on a TV without a mouse.
  await expect(page.locator('#mouse-keys')).toBeHidden();
  await page.mouse.move(700, 500);
  await page.mouse.move(720, 520);
  await expect(button('Needs 1 more person')).toBeDisabled();
  await page.getByRole('button', { name: 'Kendo' }).click();
  await expect(page.locator('.world.is-ahead')).toContainText('Kendo');
  await expect(page.locator('.person')).toHaveCount(0);

  const ana = await joinWith(context, code, 'Ana');
  const ben = await joinWith(context, code, 'Ben');
  await page.bringToFront();
  await button('Hold a vote').click();
  await expect(ben.getByRole('heading', { name: 'What should we play?' })).toBeVisible();
  await button('End the vote').click();
  await page.getByRole('button', { name: 'Bowling' }).click();
  await button('Settings and people').click();
  const menu = page.getByRole('dialog', { name: 'Settings' });
  await menu.getByRole('button', { name: '5', exact: true }).click();
  await menu.getByRole('button', { name: 'Make Ben the host' }).click();
  await expect(person(page, 'Ben')).toHaveClass(/is-host/);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await button('Start Bowling').click();
  await Promise.all([pickUp(ana), pickUp(ben)]);
  await expect(page.locator('#card')).toBeHidden({ timeout: 10_000 });
  await expect(game(page).locator('#sheet-1 td')).toHaveCount(6);

  // The mouse is over the game now, and its button goes away again.
  await page.bringToFront();
  const menuButton = page.locator('#mouse-menu');
  await expect(menuButton).toHaveCSS('opacity', '0', { timeout: 10_000 });
  await page.mouse.move(500, 300);
  await page.mouse.move(520, 320);
  await expect(menuButton).toHaveCSS('opacity', '1');
  await menuButton.click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await expect(ana.locator('#held-text')).toHaveText('Ben has the menu open');
  await button('Carry on').click();
  await expect(ana.locator('#held')).toBeHidden();

  // The host's phone closes what the mouse opened.
  await page.mouse.move(500, 300);
  await menuButton.click();
  await ben.getByRole('button', { name: 'Carry on' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await page.mouse.move(520, 320);
  await menuButton.click();
  await page.getByRole('button', { name: 'Remove Ana' }).click();
  await expect(ana.getByRole('heading', { name: 'You’re out of the room' })).toBeVisible();
  await button('Pick another game').click();
  await expect(page.locator('#lobby')).toBeVisible();
  await expect(page.locator('#menu')).toBeHidden();
});

test('a lobby whose game was retired by a deploy goes on with another one', async ({ page }) => {
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).find((k) => sessionStorage.getItem(k)!.includes('"pick"')))).toBeTruthy();
  await page.addInitScript(() => {
    for (const k of Object.keys(sessionStorage)) sessionStorage.setItem(k, sessionStorage.getItem(k)!.replace(/"pick":"[^"]+"/, '"pick":"fetch"'));
  });
  await page.reload();
  await expect(page.locator('#code span')).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => Object.values({ ...sessionStorage }).some((v) => String(v).includes('"pick":"return-machine"')))).toBe(true);
});
