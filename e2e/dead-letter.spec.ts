import type { BrowserContext, FrameLocator, Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/dead-letter/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

async function join(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:dead-letter:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 664 });
  await phone.goto(`${page.url()}#sitter=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(phone.locator('#player-link')).toHaveText(`Connected as ${name}`, { timeout: 15_000 });
  return phone;
}

/** The letters are this far from the middle, next to the edge of the picture (RIM in table.ts). */
const OUT = 1 / 1.27;
const boardOf = (on: Page | FrameLocator): Locator => on.getByRole('img', { name: 'The spirit board' });
/** Puts the mouse on the planchette, in the middle. */
async function hold(phone: Page, on: Page | FrameLocator = phone): Promise<void> {
  const box = (await boardOf(on).boundingBox())!;
  await phone.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await phone.mouse.down();
}
/** Drags it to a letter, wherever that is on this board. */
async function pullTo(phone: Page, letter: string, on: Page | FrameLocator = phone): Promise<void> {
  const box = (await boardOf(on).boundingBox())!;
  const letters = (await boardOf(on).getAttribute('aria-label'))!.split(': ')[1]!.split(' ');
  const turn = (letters.indexOf(letter) / letters.length) * Math.PI * 2;
  const r = (box.width / 2) * OUT;
  await phone.mouse.move(box.x + box.width / 2 + Math.sin(turn) * r, box.y + box.height / 2 - Math.cos(turn) * r, { steps: 4 });
}
const isFake = (phone: Page) => phone.getByRole('heading', { name: 'You’re a fake' }).isVisible();

test('three phones move one planchette, and whoever was the fake comes out at the end', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { name: 'Scan to take a seat' })).toBeVisible();
  const names = ['Ana', 'Bo', 'Cy'];
  const phones: Page[] = [];
  for (const name of names) {
    await expect(page.locator('#start')).toBeDisabled();
    phones.push(await join(page, context, name));
  }
  await phones[1]!.getByRole('button', { name: 'Everyone’s here, start' }).click();

  // One of them knows everything. The big screen gives nothing away.
  await expect(boardOf(phones[0]!)).toBeVisible();
  const fakes = await Promise.all(phones.map(isFake));
  expect(fakes.filter(Boolean)).toHaveLength(1);
  const fake = fakes.indexOf(true);
  const honest = phones.filter((_, i) => i !== fake);
  // The struck letter is the true one.
  const truth = (await phones[fake]!.locator('.tile').evaluateAll((all) => all.map((t) => t.querySelector('s')?.textContent ?? t.textContent)))!.join('');
  await expect(page.locator('.stage')).not.toContainText(truth);
  await expect(page.locator('#word')).toHaveAttribute('aria-label', 'Nothing yet');

  // It waits for the last finger.
  await hold(phones[0]!);
  await hold(phones[1]!);
  await expect(phones[0]!.getByText('Waiting for the others')).toBeVisible();
  await expect(page.locator('.stage')).toHaveAttribute('data-phase', 'touch');
  await hold(phones[2]!);
  await expect(page.locator('.stage')).toHaveAttribute('data-phase', 'slide', { timeout: 5000 });
  for (const phone of phones) await pullTo(phone, truth[0]!);
  await expect(page.locator('#word')).toHaveAttribute('aria-label', truth[0]!, { timeout: 10_000 });

  // Between letters everybody lets go and takes hold again.
  for (const phone of phones) await phone.mouse.up();
  await expect(page.locator('.stage')).toHaveAttribute('data-phase', 'slide', { timeout: 5000 });
  await hold(phones[fake]!);
  await pullTo(phones[fake]!, truth[1]!);
  await honest[0]!.getByRole('button', { name: names[fake]! }).click();
  await expect(page.getByRole('heading', { name: 'Hands off' }).or(page.locator('#notice'))).toHaveText(`Hands off, ${names[fake]}!`);
  await expect(phones[fake]!.getByText('made you let go')).toBeVisible();
  await phones[fake]!.mouse.up();
  await expect(honest[0]!.getByText('You’ve used your “hands off”')).toBeVisible();

  // The rest by hand, and then the vote.
  await page.bringToFront();
  while ((await page.locator('.stage').getAttribute('data-phase')) !== 'accuse') await page.keyboard.press('ArrowRight');
  for (const phone of honest) await phone.getByRole('button', { name: names[fake]! }).click();
  await expect(page.locator('.stamp-mark').filter({ hasText: 'Voted' })).toHaveCount(2);
  await phones[fake]!.getByRole('button', { name: 'Nobody. It was just the board.' }).click();
  await expect(page.locator('#notice')).toHaveText(`${names[fake]} was the fake`, { timeout: 8000 });
  await expect(page.locator('.stamp', { hasText: names[fake]! })).toContainText('Fake');
  await expect(honest[0]!.getByRole('heading', { name: `${names[fake]} was the fake` })).toBeVisible();

  // Somebody who reloads gets their chair back, and their letters.
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#step')).toHaveText('Word 2 of 5');
  const before = await phones[0]!.locator('.tiles').getAttribute('aria-label');
  await phones[0]!.reload();
  await expect(phones[0]!.locator('.tiles')).toHaveAttribute('aria-label', before!, { timeout: 20_000 });
});

test('somebody alone practises with four computers, on one phone', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 664 });
  await page.goto(PAGE);
  await page.getByRole('button', { name: 'Practise alone' }).click();
  const view = page.locator('.hand .page');
  await expect(view).toHaveAttribute('data-view', 'touch');
  await expect(page.locator('.stage')).toBeHidden();
  await hold(page);
  await expect(view).toHaveAttribute('data-view', 'slide', { timeout: 10_000 });
  // Everything fits, also the stamps under the board.
  await expect(page.locator('.hand .stamp').last()).toBeInViewport({ ratio: 1 });
  await expect(view).toHaveAttribute('data-view', 'stamp', { timeout: 20_000 });
  await page.mouse.up();

  while ((await view.getAttribute('data-view')) !== 'accuse') await page.keyboard.press('ArrowRight');
  // They say what they had, and don't decide for you.
  await expect(page.locator('.hand .stamp-note').filter({ hasText: /letter|along/ })).toHaveCount(4, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Nobody. It was just the board.' })).toBeInViewport({ ratio: 1 });
  await page.locator('.hand .stamp').first().click();
  await expect(view).toHaveAttribute('data-view', 'reveal', { timeout: 20_000 });
  await expect(boardOf(page)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('This is what you all did')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByRole('heading', { name: 'Scan to take a seat' })).toBeVisible();
});

test('the feel can be tuned, and keeps', async ({ page }) => {
  await page.goto(PAGE);
  await page.getByText('Tune the feel').click();
  const speed = page.getByLabel('How fast it slides');
  await speed.fill('2');
  await page.reload();
  await page.getByText('Tune the feel').click();
  await expect(speed).toHaveValue('2');
  await page.getByRole('button', { name: 'Back to normal' }).click();
  await expect(speed).toHaveValue('1.15');
});

test('in the lobby computers take the empty chairs', async ({ page, context }) => {
  test.setTimeout(90_000);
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
  await phone.locator('.choice', { hasText: 'Dead Letter' }).click();
  await phone.locator('#start').click();

  const tv = page.frameLocator('#frame iframe');
  const hand = phone.frameLocator('#frame iframe');
  await expect(tv.locator('.people .stamp')).toHaveCount(4, { timeout: 20_000 });
  await expect(tv.locator('.panel, .app-header').filter({ visible: true })).toHaveCount(0);
  await phone.bringToFront();
  await expect(boardOf(hand)).toBeVisible();
  await hold(phone, hand);
  await expect(tv.locator('.stage')).toHaveAttribute('data-phase', 'slide', { timeout: 10_000 });
  // The computers spell by themselves.
  await expect(tv.locator('#word')).toHaveAttribute('aria-label', /^[A-Z]/, { timeout: 20_000 });
  await phone.mouse.up();
});
