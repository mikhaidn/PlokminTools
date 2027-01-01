import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/crossed-lines/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

async function join(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:crossed-lines:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 664 });
  await phone.goto(`${page.url()}#play=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(phone.locator('#player-link')).toHaveText(`Connected as ${name}`, { timeout: 15_000 });
  return phone;
}

/** Draws a line on the page, in parts of its width. */
async function stroke(phone: Page, ...points: [number, number][]): Promise<void> {
  const box = (await phone.getByRole('img', { name: 'Your drawing' }).boundingBox())!;
  for (const [i, [x, y]] of points.entries()) {
    await phone.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 4 });
    if (!i) await phone.mouse.down();
  }
  await phone.mouse.up();
}
/** How much of a canvas has something on it. */
const inked = (phone: Page, name: string) =>
  phone.getByRole('img', { name }).evaluate((c) => {
    const canvas = c as HTMLCanvasElement;
    return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.filter((v, i) => i % 4 === 3 && v > 0).length;
  });
/** Plays what is left of a game of several rounds, with nobody writing or drawing a thing. */
async function skipToEnd(page: Page): Promise<void> {
  await page.bringToFront();
  await expect(async () => {
    const hurry = page.getByRole('button', { name: 'Don’t wait any longer' });
    if (await hurry.isVisible()) await hurry.click({ timeout: 500 });
    else await page.keyboard.press('ArrowRight');
    await expect(page.locator('#end')).toBeVisible({ timeout: 50 });
  }).toPass({ timeout: 20_000, intervals: [50] });
}
const passOn = (phone: Page) => phone.getByRole('button', { name: 'Pass it on' }).click();

test('three phones write, draw and guess, and the screen shows how every line went', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { name: 'Everyone needs a phone' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start' })).toBeDisabled();
  const phones: Page[] = [];
  for (const name of ['Ana', 'Bo', 'Cy']) phones.push(await join(page, context, name));
  await expect(page.getByRole('heading', { name: '3 are in' })).toBeVisible();
  await phones[1]!.getByRole('button', { name: 'Everyone’s here, start' }).click();

  // Everyone writes, and nobody's words are on the shared screen.
  for (const [i, phone] of phones.entries()) {
    await phone.getByLabel('Your words').fill(`secret ${i}`);
    await passOn(phone);
  }
  await expect(page.getByRole('heading', { name: 'Draw what it says' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('secret');

  // Each phone has somebody else's words, and only those.
  const given = await Promise.all(phones.map((p) => p.locator('.slip-words').textContent()));
  expect(given.toSorted()).toEqual(['secret 0', 'secret 1', 'secret 2']);
  given.forEach((words, i) => expect(words).not.toBe(`secret ${i}`));

  // Drawing: undo takes back a stroke, and undoing a clear brings the page back.
  const [ana, bo, cy] = phones as [Page, Page, Page];
  await stroke(ana, [0.2, 0.2], [0.8, 0.8]);
  const one = await inked(ana, 'Your drawing');
  await ana.getByRole('button', { name: 'red pen' }).click();
  await ana.getByRole('button', { name: 'thick line' }).click();
  await stroke(ana, [0.8, 0.2], [0.2, 0.8]);
  const two = await inked(ana, 'Your drawing');
  expect(two).toBeGreaterThan(one);
  await ana.getByRole('button', { name: 'Clear the page' }).click();
  expect(await inked(ana, 'Your drawing')).toBe(0);
  await ana.getByRole('button', { name: 'Undo' }).click();
  expect(Math.abs((await inked(ana, 'Your drawing')) - two)).toBeLessThan(two / 50);

  // A phone that reloads gets its seat, its words and its unfinished drawing back.
  await ana.reload();
  await expect(ana.locator('.slip-words')).toHaveText(given[0]!, { timeout: 20_000 });
  await expect.poll(async () => Math.abs((await inked(ana, 'Your drawing')) - two)).toBeLessThan(two / 50);
  await passOn(ana);
  await expect(ana.getByText('Waiting for')).toBeVisible();
  await expect(page.locator('.crew-slip.is-done')).toHaveCount(1);

  // An empty page can't be passed on.
  await passOn(bo);
  await expect(bo.locator('.toast')).toContainText('Draw something first');
  await stroke(bo, [0.5, 0.2], [0.5, 0.8]);
  await passOn(bo);
  await stroke(cy, [0.2, 0.5], [0.8, 0.5]);
  await passOn(cy);

  await expect(page.getByRole('heading', { name: 'Say what you see' })).toBeVisible();
  for (const phone of phones) {
    await expect.poll(() => inked(phone, 'The drawing to guess')).toBeGreaterThan(100);
    await phone.getByLabel('Your words').fill('a guess');
    await phone.keyboard.press('Enter');
  }

  // The reveal: whoever started the line turns its pages, the others stamp them.
  await expect(page.locator('.strip .slip')).toHaveCount(1);
  const starter = phones[Number(/\d/.exec((await page.locator('.strip .slip .hand').textContent())!)![0])]!;
  const other = phones.find((p) => p !== starter)!;
  await expect(other.getByRole('button', { name: 'Next page' })).toBeHidden();
  await other.getByRole('button', { name: 'Ha!' }).click();
  await expect(page.locator('.strip .mark')).toHaveText('Ha!');
  await starter.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('.strip .slip')).toHaveCount(2);
  await starter.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('#verdict')).toContainText('It started as “secret');
  await starter.getByRole('button', { name: 'Next line' }).click();
  await expect(page.locator('#reveal-count')).toHaveText('Round 1 of 3 · Line 2 of 3');

  await page.bringToFront();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Next round' })).toBeVisible();
  await page.keyboard.press('Space');

  // Three people go again, and the end has the lines and the stamps of every round.
  await expect(page.locator('#work-step')).toHaveText('Round 2 of 3 · Page 1 of 3');
  await expect(ana.getByRole('heading', { name: 'Write something to draw' })).toBeVisible();
  await skipToEnd(page);
  await expect(page.getByRole('heading', { name: 'Where every line ended up' })).toBeVisible();
  await expect(page.locator('#lines li')).toHaveCount(9);
  await expect(page.locator('#favourite-text')).toHaveText('Most stamps: 1');
  await cy.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByRole('heading', { name: 'Write something to draw' })).toBeVisible();
});

test('two phones can choose words from the box or be dealt them, and a game waits for nobody who joins late', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  const ana = await join(page, context, 'Ana');
  const bo = await join(page, context, 'Bo');
  await page.bringToFront();
  await page.keyboard.press('Enter');

  // Nothing chosen yet, so there is nothing to pass on.
  await passOn(ana);
  await expect(ana.locator('.toast')).toContainText('take the words from the box');
  const card = ana.getByRole('button', { name: 'Or take this from the box' });
  const offered = (await card.locator('.hand').textContent())!;
  await ana.getByLabel('Your words').fill('mine');
  await card.click();
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  // The choice is still there after a reload, and typing takes it back.
  await ana.reload();
  await expect(card).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  await ana.getByLabel('Your words').fill('mine after all');
  await expect(card).toHaveAttribute('aria-pressed', 'false');
  await card.click();
  await passOn(ana);
  await bo.getByLabel('Your words').fill('a fine hat');
  await passOn(bo);
  // Two draw their own.
  await expect(ana.locator('.slip-from')).toContainText('From the box · 2 of 3');
  await expect(ana.locator('.slip-words')).toHaveText(offered);
  await expect(bo.locator('.slip-from')).toContainText('From you · 2 of 3');
  await expect(bo.locator('.slip-words')).toHaveText('a fine hat');

  // Without the choice, everyone draws straight away.
  await page.bringToFront();
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.locator('#first').selectOption('deal');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(ana.locator('.slip-from')).toContainText('From the box · 1 of 2');
  const cy = await join(page, context, 'Cy');
  await expect(cy.getByRole('heading', { name: 'Hold the line' })).toBeVisible();
  for (const phone of [ana, bo]) {
    await stroke(phone, [0.3, 0.3], [0.7, 0.3], [0.5, 0.7]);
    await passOn(phone);
  }
  await expect(ana.locator('.slip-from')).toContainText('From Bo · 2 of 2');
  await page.bringToFront();
  await page.getByRole('button', { name: 'Don’t wait any longer' }).click();
  // Nobody guessed, so each line is a card and a drawing.
  await expect(page.locator('#reveal')).toBeVisible();
  // It takes two to throw everyone's drawings away.
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.toast')).toContainText('Once more to stop');
  await expect(page.locator('#reveal')).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(cy.getByRole('button', { name: 'Everyone’s here, start' })).toBeVisible();

  // The screen reloads while one phone is gone for good: the others come back, and that seat isn't lost.
  await bo.close();
  await page.reload();
  await expect(page.locator('#phone-state')).toHaveText('2 phones connected', { timeout: 20_000 });
  await expect(page.locator('#joined .is-gone')).toHaveText('Bo');
  await expect(page.locator('#joined li')).toHaveText(['Ana', 'Cy'], { timeout: 30_000 });
});

test('in the lobby, it starts by itself, uses the lobby’s names, and keeps its own ending', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const people: Page[] = [];
  for (const name of ['Ana', 'Ben']) {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    people.push(phone);
  }
  const ana = people[0]!;
  await ana.getByRole('button', { name: 'Drawing' }).click();
  await ana.getByRole('button', { name: 'Start Crossed Lines' }).click();

  const screen = page.frameLocator('#frame iframe');
  await expect(screen.getByRole('heading', { name: 'Write something to draw' })).toBeVisible({ timeout: 15_000 });
  for (const phone of people) {
    const mine = phone.frameLocator('#frame iframe');
    await mine.getByRole('button', { name: 'Or take this from the box' }).click();
    await mine.getByRole('button', { name: 'Pass it on' }).click();
  }
  await expect(screen.getByRole('heading', { name: 'Draw what it says' })).toBeVisible();
  await expect(screen.locator('#crew')).toContainText('Ana');
  for (const phone of people) {
    const mine = phone.frameLocator('#frame iframe');
    const box = (await mine.getByRole('img', { name: 'Your drawing' }).boundingBox())!;
    await phone.mouse.move(box.x + 50, box.y + 50);
    await phone.mouse.down();
    await phone.mouse.move(box.x + 200, box.y + 200, { steps: 4 });
    await phone.mouse.up();
    await mine.getByRole('button', { name: 'Pass it on' }).click();
  }
  for (const phone of people) {
    const mine = phone.frameLocator('#frame iframe');
    await mine.getByLabel('Your words').fill('a line');
    await mine.getByRole('button', { name: 'Pass it on' }).click();
  }
  // Two lines of three pages, and then two more rounds that nobody answers. Only their owners turn them.
  await expect(screen.locator('#reveal')).toBeVisible();
  const turner = async () => {
    const hurry = screen.getByRole('button', { name: 'Don’t wait any longer' });
    if (await hurry.isVisible()) return hurry.click({ timeout: 500 });
    for (const phone of people) {
      const turn = phone.frameLocator('#frame iframe').getByRole('button', { name: /^(Next page|Next line|Next round|Finish)$/ });
      if (await turn.isVisible()) await turn.click({ timeout: 500 });
    }
  };
  await expect(async () => {
    await turner();
    await expect(screen.locator('#end')).toBeVisible({ timeout: 200 });
  }).toPass({ timeout: 20_000, intervals: [100] });
  await expect(screen.getByRole('heading', { name: 'Where every line ended up' })).toBeVisible();
  await expect(screen.getByRole('button', { name: 'Play again' })).toBeHidden();
  await expect(page.locator('#card')).toHaveClass(/is-strip/);
  // Another one, without joining again.
  await ana.getByRole('button', { name: 'Play again' }).click();
  await expect(screen.getByRole('heading', { name: 'Write something to draw' })).toBeVisible({ timeout: 15_000 });
});

test.describe('on one phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  test('it goes around, and hides each page until the next player has it', async ({ page }) => {
    await page.goto(PAGE);
    await expect(page.getByRole('heading', { name: 'Pass it around' })).toBeVisible();
    await page.locator('#people').selectOption('2');
    await page.getByRole('button', { name: 'Start' }).tap();

    await expect(page.getByRole('heading', { name: 'Player 1 starts' })).toBeVisible();
    await page.getByRole('button', { name: 'I’ve got it' }).tap();
    const card = page.getByRole('button', { name: 'Or take this from the box' });
    const idea = (await card.locator('.hand').textContent())!;
    await card.tap();
    await passOn(page);

    // Player 1 draws it too, so the phone stays where it is.
    await expect(page.locator('.slip-words')).toHaveText(idea);
    await stroke(page, [0.2, 0.2], [0.8, 0.8]);
    await passOn(page);

    await expect(page.getByRole('heading', { name: 'Pass it to Player 2' })).toBeVisible();
    await expect(page.locator('.pad')).toBeHidden();
    await page.getByRole('button', { name: 'I’ve got it' }).tap();
    expect(await inked(page, 'The drawing to guess')).toBeGreaterThan(100);
    await page.getByLabel('Your words').fill(idea.toUpperCase());
    await passOn(page);

    for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next page' }).tap();
    await expect(page.locator('#verdict')).toHaveText('It got through!');
    await page.getByRole('button', { name: 'Next round' }).tap();

    // The other one starts the second round, and the first one the third.
    for (const [round, first, second, last] of [[2, 2, 1, 'Next round'], [3, 1, 2, 'Finish']] as const) {
      await expect(page.getByRole('heading', { name: `Round ${round}: Player ${first} starts` })).toBeVisible();
      await page.getByRole('button', { name: 'I’ve got it' }).tap();
      await card.tap();
      await passOn(page);
      await stroke(page, [0.2, 0.2], [0.8, 0.8]);
      await passOn(page);
      await expect(page.getByRole('heading', { name: `Pass it to Player ${second}` })).toBeVisible();
      await page.getByRole('button', { name: 'I’ve got it' }).tap();
      await page.getByLabel('Your words').fill('a guess');
      await passOn(page);
      for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next page' }).tap();
      await page.getByRole('button', { name: last }).tap();
    }
    await expect(page.locator('#lines li')).toHaveCount(3);
    await expect(page.getByRole('heading', { name: 'Where every line ended up' })).toBeVisible();
  });
});
