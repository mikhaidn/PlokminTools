import type { BrowserContext, FrameLocator, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const PAGE = './tools/paperweight/';

// As in return-machine.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

async function join(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:paperweight:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 664 });
  await phone.goto(`${page.url()}#draw=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(phone.locator('#player-link')).toHaveText(`Connected as ${name}`, { timeout: 15_000 });
  return phone;
}

/** Draws a line across the page. `on` is where the page's elements are: the phone itself, or a frame on it. */
async function scribble(phone: Page, on: Page | FrameLocator = phone): Promise<void> {
  const box = (await on.getByRole('img', { name: 'Your drawing' }).boundingBox())!;
  await phone.mouse.move(box.x + 60, box.y + 40);
  await phone.mouse.down();
  await phone.mouse.move(box.x + 160, box.y + 220, { steps: 4 });
  await phone.mouse.up();
}
/** How much of a canvas has something on it. */
const inked = (on: Page, selector: string) =>
  on.locator(selector).evaluate((c) => {
    const canvas = c as HTMLCanvasElement;
    return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.filter((v, i) => i % 4 === 3 && v > 0).length;
  });
/** Everybody who can votes for that corner. */
async function vote(phones: Page[], corner: 'left' | 'right'): Promise<void> {
  for (const phone of phones) {
    const choice = phone.locator('.choice').nth(corner === 'left' ? 0 : 1);
    if (await choice.isVisible()) await choice.click();
  }
}

test('three phones write titles, draw fighters and judge them, and the best one gets the belt', async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.goto(PAGE);
  await expect(page.getByRole('heading', { name: 'Everyone needs a phone' })).toBeVisible();
  const names = ['Ana', 'Bo', 'Cy'];
  const phones: Page[] = [];
  for (const name of names) {
    await expect(page.locator('#start')).toBeDisabled();
    phones.push(await join(page, context, name));
  }
  const [ana, bo, cy] = phones as [Page, Page, Page];
  await bo.getByRole('button', { name: 'Everyone’s here, start' }).click();

  // Titles: your own, or the box's.
  await ana.getByLabel('Your title').fill('secret naps');
  await ana.getByRole('button', { name: 'Hand it in' }).click();
  await expect(ana.getByText('Waiting for')).toBeVisible();
  await expect(page.locator('#crew .is-done')).toHaveText('Ana: ready');
  await bo.getByRole('button', { name: 'Hand it in' }).click();
  await expect(bo.locator('.toast')).toContainText('take the title from the box');
  const card = bo.getByRole('button', { name: 'Or take this one from the box' });
  const offered = (await card.locator('strong').textContent())!;
  await card.click();
  await bo.getByRole('button', { name: 'Hand it in' }).click();
  await cy.getByLabel('Your title').fill('soup');
  await cy.keyboard.press('Enter');

  // Nobody draws for their own title, and the big screen gives none away.
  await expect(page.getByRole('heading', { name: 'Draw your first fighter' })).toBeVisible();
  await expect(page.locator('.stage')).not.toContainText('secret');
  const titles = [['secret naps', ana], [offered, bo], ['soup', cy]] as const;
  for (const [title, phone] of titles) await expect(phone.locator('.page .loud')).not.toHaveText(title);

  // A phone that reloads gets its unfinished fighter back, name and all.
  await ana.getByRole('button', { name: 'Ready to fight' }).click();
  await expect(ana.locator('.toast')).toContainText('Draw somebody first');
  await scribble(ana);
  await ana.getByLabel('Your fighter’s name').fill('Ana 1');
  const before = await inked(ana, '.paper-room .paper');
  await expect.poll(() => ana.evaluate(() => document.activeElement?.tagName)).toBe('INPUT');
  await ana.waitForTimeout(500); // typed words go out a moment after the last key
  await ana.reload();
  await expect(ana.getByLabel('Your fighter’s name')).toHaveValue('Ana 1', { timeout: 20_000 });
  await expect.poll(async () => Math.abs((await inked(ana, '.paper-room .paper')) - before)).toBeLessThan(before / 20);

  for (const round of [1, 2]) {
    for (const [i, phone] of phones.entries()) {
      await expect(phone.locator('.page-head')).toContainText(`Fighter ${round} of 2`);
      if (round > 1 || i) await scribble(phone);
      await phone.getByLabel('Your fighter’s name').fill(`${names[i]} ${round}`);
      await phone.getByRole('button', { name: 'Ready to fight' }).click();
    }
  }

  // The first bout, in its own time.
  await expect(page.locator('#bout-step')).toContainText('Bout 1 of 3');
  await expect(page.locator('#name-1')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#middle')).toHaveText('0 of 1 voted', { timeout: 15_000 });
  const fighters = [await page.locator('#name-0').textContent(), await page.locator('#name-1').textContent()];
  const judge = names.findIndex((name) => !fighters.some((f) => f!.startsWith(name)));
  for (const [i, phone] of phones.entries()) {
    if (i === judge) await expect(phone.locator('.choice')).toHaveCount(2);
    else await expect(phone.getByRole('heading', { name: 'is in the ring' })).toBeVisible();
  }
  // The judge has both drawings, and not who drew them.
  for (const n of [0, 1]) await expect.poll(() => phones[judge]!.locator('.choice canvas').nth(n).evaluate((c) => (c as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height).data.some((v) => v > 0))).toBe(true);
  await vote(phones, 'right');
  await expect(page.locator('#middle')).toHaveText('0–1', { timeout: 5000 });
  await expect(page.getByRole('heading', { name: `${fighters[1]} wins!` })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('#bout-detail')).toContainText('Drawn by');

  // The others faster, and then the final, for a title nobody drew for.
  await page.bringToFront();
  for (const bout of ['Bout 2 of 3', 'Bout 3 of 3', 'The final']) {
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#bout-step')).toContainText(bout);
    for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowRight');
    await expect(page.locator('#middle')).toHaveText('0 of 1 voted');
    await expect.poll(async () => (await Promise.all(phones.map((p) => p.locator('.ballot').isVisible()))).filter(Boolean).length).toBe(1);
    await vote(phones, 'left');
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('.stage')).toHaveAttribute('data-beat', 'result');
  }
  await expect(page.locator('#bout-title')).toContainText('takes the belt!');
  const champion = (await page.locator('#bout-title').textContent())!.replace(' takes the belt!', '');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: `${champion.slice(0, -2)} takes the belt` })).toBeVisible();
  await expect(page.locator('#champions figure')).toHaveCount(1);
  await expect(page.locator('#card li')).toHaveCount(5);
  await cy.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByRole('heading', { name: 'Make up a title' })).toBeVisible();
});

test('in the lobby, three can start it, somebody who comes in late still votes, and the winner counts', async ({ page, context }) => {
  test.setTimeout(120_000);
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
  const code = (await page.locator('#code').innerText()).replace(/\s/g, '');
  const people: Page[] = [];
  const enter = async (name: string) => {
    const phone = await context.newPage();
    await phone.setViewportSize({ width: 390, height: 780 });
    await phone.goto('./join/');
    await phone.getByLabel('Letters on the big screen').fill(code);
    await phone.getByLabel('Your name').fill(name);
    await phone.getByRole('button', { name: 'Join' }).click();
    await expect(phone.locator('#phone')).toHaveClass(/is-linked/, { timeout: 15_000 });
    people.push(phone);
  };
  await enter('Ana');
  await enter('Ben');
  // On the Drawing poster, two get Crossed Lines, and three get this.
  const ana = people[0]!;
  await ana.getByRole('button', { name: 'Drawing' }).click();
  await expect(ana.locator('#start')).toHaveText('Start Crossed Lines');
  await enter('Cat');
  await ana.getByRole('button', { name: 'Paperweight', exact: true }).click();
  await ana.getByRole('button', { name: 'Dealt' }).click();
  await ana.getByRole('button', { name: 'Start Paperweight' }).click();

  const screen = page.frameLocator('#frame iframe');
  const mine = (phone: Page) => phone.frameLocator('#frame iframe');
  for (const round of [1, 2]) {
    for (const phone of people) {
      await expect(mine(phone).locator('.page-head')).toContainText(`Fighter ${round} of 2`, { timeout: 15_000 });
      await scribble(phone, mine(phone));
      await mine(phone).getByRole('button', { name: 'Ready to fight' }).click();
    }
  }
  await expect(screen.locator('#bout-step')).toContainText('Bout 1 of 3');
  await enter('Dee');
  await expect(mine(people[3]!).locator('.ballot')).toBeVisible({ timeout: 20_000 });
  await expect(screen.locator('#middle')).toHaveText('0 of 2 voted');

  // Through the rest with what the host has in the menu.
  const hurry = async () => {
    await ana.getByRole('button', { name: 'Menu', exact: true }).filter({ visible: true }).click();
    await ana.getByRole('button', { name: 'Don’t wait any longer' }).click();
  };
  await mine(people[3]!).locator('.choice').first().click();
  await expect(screen.locator('#middle')).toHaveText('1 of 2 voted');
  await hurry();
  await expect(screen.locator('.stage')).toHaveAttribute('data-beat', 'result', { timeout: 10_000 });
  await expect(async () => {
    if (await screen.locator('#end').isVisible()) return;
    await hurry();
    throw new Error('not yet');
  }).toPass({ timeout: 60_000, intervals: [50] });
  // Somebody has the belt, and the lobby says so.
  await expect(page.locator('#card')).toBeVisible();
  await expect(page.locator('#card')).not.toHaveClass(/is-strip/);
  await expect(page.locator('#card-title')).toContainText(/wins|tie/);
});
