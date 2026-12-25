import type { BrowserContext, FrameLocator, Page } from '@playwright/test';
import { whole, type Camera } from '../tools/jigsaw/camera.ts';
import { gridOf, homeOf, type Size } from '../tools/jigsaw/cut.ts';
import { deal, drop, grab, move, type Table } from '../tools/jigsaw/table.ts';
import { nextPicture } from '../tools/jigsaw/text.ts';
import { expect, test } from './fixtures.ts';

// As in kendo.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(({ context }) => context.routeWebSocket(/^wss:/, () => {}));

const ROLL = 0.5;
/** The big screen always deals this puzzle, so the test knows where every piece lies. */
const dealt = (size: Size): Table => deal({ picture: nextPicture('any', null, ROLL), size, seed: Math.floor(ROLL * 2 ** 31), guide: true });
const fixDeal = (page: Page) => page.addInitScript((roll) => void (Math.random = () => roll), ROLL);

/** Drags pieces on a page whose camera is known, and keeps count of where everything lies. */
class Player {
  constructor(
    private readonly page: Page,
    private readonly canvas: ReturnType<FrameLocator['locator']>,
    private readonly game: { table: Table },
    private readonly camera: (box: { w: number; h: number }) => Camera = whole,
  ) {}

  /** The middle of a piece, `off` away from where it belongs. */
  private async point(piece: number, off: { x: number; y: number }): Promise<[number, number]> {
    const box = (await this.canvas.boundingBox())!;
    const { x, y, scale } = this.camera({ w: box.width, h: box.height });
    const { size } = this.game.table;
    const [home, { w, h }] = [homeOf(size, piece), gridOf(size)];
    return [box.x + (home.x + off.x + w / 2 - x) * scale, box.y + (home.y + off.y + h / 2 - y) * scale];
  }
  private lies(piece: number) {
    return this.game.table.groups.get(this.game.table.of[piece]!)!;
  }
  async take(piece: number): Promise<void> {
    await this.page.mouse.move(...(await this.point(piece, this.lies(piece))));
    await this.page.mouse.down();
  }
  async carry(piece: number, x: number, y: number): Promise<void> {
    await this.page.mouse.move(...(await this.point(piece, { x, y })), { steps: 4 });
  }
  async put(piece: number, x: number, y: number): Promise<void> {
    await this.take(piece);
    await this.carry(piece, x, y);
    await this.page.mouse.up();
    this.game.table = drop(move(grab(this.game.table, { hand: 0, piece })!, 0, x, y), 0).table;
  }
}

async function join(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:jigsaw:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 780, height: 460 });
  await phone.goto(`${page.url()}#piece=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Join' }).click();
  await expect(phone.locator('#player')).toHaveClass(/is-linked/, { timeout: 15_000 });
  return phone;
}

test('two phones and a mouse solve one puzzle, and see who is holding what', async ({ page, context }) => {
  test.setTimeout(90_000);
  await fixDeal(page);
  await page.goto('./tools/jigsaw/');
  await page.getByLabel('Size').selectOption('24');
  const ana = await join(page, context, 'Ana');
  const ben = await join(page, context, 'Ben');
  await expect(page.locator('#panel-text')).toHaveText('Ana, Ben are at the table.');
  await ana.getByRole('button', { name: 'Start' }).click();
  await expect(page.locator('#progress')).toHaveText('0 of 24');
  await expect(ben.locator('#phone-progress')).toHaveText('0 of 24');
  // Everybody comes closer once it has fallen apart, and can go back to see all of it.
  for (const phone of [ana, ben]) {
    await phone.bringToFront();
    await phone.getByRole('button', { name: 'Whole table' }).click();
    await expect(phone.getByRole('button', { name: 'Closer' })).toBeVisible();
    await phone.waitForTimeout(700);
  }

  const game = { table: dealt(24) };
  const tv = new Player(page, page.locator('#table'), game);
  const [a, b] = [ana, ben].map((phone) => new Player(phone, phone.locator('#phone-canvas'), game)) as [Player, Player];
  const chip = page.locator('#crew li', { hasText: 'Ana' });

  // While Ana holds a piece, the big screen says so and Ben can't have it.
  await ana.bringToFront();
  await a.take(0);
  await a.carry(0, -100, 300);
  await expect(chip).toHaveClass(/is-busy/);
  // A page in the background hardly runs, so what Ana did has to get out first.
  await ana.waitForTimeout(400);
  await ben.bringToFront();
  game.table = move(grab(game.table, { hand: 0, piece: 0 })!, 0, -100, 300);
  await b.take(0);
  await expect(ben.locator('.toast')).toHaveText('Ana has that one');
  await ben.mouse.up();
  await ana.bringToFront();
  await ana.mouse.up();
  await expect(chip).not.toHaveClass(/is-busy/);
  game.table = drop(game.table, 0).table;

  // Beside the board two pieces join, and then move as one.
  await ben.bringToFront();
  await b.put(1, -104, 304);
  await expect(page.locator('#progress')).toHaveText('2 of 24');
  await b.put(1, 0, 0);
  await expect(page.locator('#crew li', { hasText: 'Ben' })).toHaveText('Ben2');

  // The puzzle outlives a reload of the big screen, and the phones come back by themselves.
  await page.bringToFront();
  await page.reload();
  await expect(page.locator('#progress')).toHaveText('2 of 24');
  await expect(page.locator('#phone-state')).toHaveText('2 phones', { timeout: 20_000 });
  await expect(ana.locator('#player')).toHaveClass(/is-linked/);

  for (let piece = 2; piece < 24; piece++) {
    const [player, on] = [[tv, page], [a, ana], [b, ben]][piece < 14 ? 0 : 1 + (piece % 2)] as [Player, Page];
    await on.bringToFront();
    await player.put(piece, 3, -3);
  }
  await expect(page.locator('#progress')).toHaveText(/^Solved in \d+:\d\d$/);
  for (const phone of [ana, ben]) await expect(phone.locator('#phone-progress')).toHaveText(/^Solved in/);
  await ben.bringToFront();
  await ben.getByRole('button', { name: 'Another one' }).click();
  await expect(ana.locator('#phone-progress')).toHaveText('0 of 24');
});

test('a phone moves and zooms the table with its fingers, and looks at the picture', async ({ page, context }) => {
  await page.goto('./tools/jigsaw/');
  const ana = await join(page, context, 'Ana');
  await ana.setViewportSize({ width: 390, height: 780 });
  await ana.getByRole('button', { name: 'Start' }).click();
  await expect(ana.getByRole('button', { name: 'Whole table' })).toBeVisible({ timeout: 10_000 });
  await ana.getByRole('button', { name: 'Picture' }).click();
  await expect(ana.locator('#lid canvas')).toBeVisible();
  await ana.locator('#lid').click();
  await expect(ana.locator('#lid')).toBeHidden();
  // Two fingers together bring all of it into sight again.
  await ana.waitForTimeout(700);
  await ana.locator('#phone-canvas').evaluate((canvas) => {
    const send = (type: string, pointerId: number, y: number) => canvas.dispatchEvent(new PointerEvent(type, { pointerId, clientX: 200, clientY: y, pointerType: 'touch', bubbles: true }));
    canvas.setPointerCapture = () => undefined;
    send('pointerdown', 1, 160);
    send('pointerdown', 2, 700);
    for (let i = 1; i <= 10; i++) {
      send('pointermove', 1, 160 + i * 25);
      send('pointermove', 2, 700 - i * 25);
    }
    send('pointerup', 1, 410);
    send('pointerup', 2, 450);
  });
  await expect(ana.getByRole('button', { name: 'Closer' })).toBeVisible();
  await expect(page.locator('#progress')).toHaveText('0 of 48');
});

test('from the lobby, everybody solves it together', async ({ page, context }) => {
  test.setTimeout(90_000);
  await fixDeal(page);
  await page.goto('./tools/lobby/');
  await expect(page.locator('#code span')).toHaveCount(4);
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
  const [ana, ben] = [await enter('Ana'), await enter('Ben')];
  const inside = (p: Page) => p.frameLocator('#frame iframe');
  await ana.locator('.choice', { hasText: 'Jigsaw' }).click();
  await ana.getByRole('button', { name: '24', exact: true }).click();
  await ana.getByRole('button', { name: 'Start Jigsaw' }).click();
  await expect(inside(page).locator('#progress')).toHaveText('0 of 24', { timeout: 15_000 });
  await expect(inside(ben).locator('#phone-progress')).toHaveText('0 of 24');
  await expect(inside(page).locator('.panel, .app-header').filter({ visible: true })).toHaveCount(0);

  // The host's menu tidies up too.
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(ana.getByRole('button', { name: 'Lay loose pieces side by side' })).toBeVisible();
  await ana.getByRole('button', { name: 'Carry on' }).click();

  // Somebody who comes in now is at the table at once.
  const cleo = await enter('Cleo');
  await expect(inside(cleo).locator('#phone-progress')).toHaveText('0 of 24', { timeout: 15_000 });
  await expect(inside(page).locator('#crew')).toContainText('Cleo');

  await page.bringToFront();
  await page.waitForTimeout(2600);
  const game = { table: dealt(24) };
  const tv = new Player(page, inside(page).locator('#table'), game);
  for (let piece = 0; piece < 24; piece++) await tv.put(piece, 2, 2);
  await expect(page.locator('#card-title')).toHaveText('Ana, Ben and Cleo solved it');
  await expect(ben.getByRole('heading', { name: 'You solved it!' })).toBeVisible();
});
