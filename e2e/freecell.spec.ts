import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

/**
 * The Parlor is another site, so this stands in for its FreeCell page and keeps to what its
 * site/js/shared.js promises. Whether the real one does is tested there (tests/e2e.py, together).
 */
const PARLOR = `<!doctype html><title>Stand-in</title>
<output id="moves"></output><output id="held"></output><output id="loudness"></output>
<button id="move">Move</button><button id="undo">Undo</button><button id="deal">New game</button><button id="pick">Pick up</button><button id="solve">Solve</button>
<script>
  const around = parent.parlorTable;
  let game = around.start ?? { deal: 1, moves: [], time: 0 };
  const $ = (id) => document.getElementById(id);
  const draw = () => {
    $('moves').textContent = game.deal + ': ' + game.moves.join(', ');
    if (game.moves.at(-1) === 'solved') around.won();
  };
  const change = (next) => { game = { ...game, ...next }; draw(); around.changed(game); };
  $('move').onclick = () => change({ moves: [...game.moves, 'move ' + (game.moves.length + 1)] });
  $('solve').onclick = () => change({ moves: [...game.moves, 'solved'] });
  $('undo').onclick = () => change({ moves: game.moves.slice(0, -1) });
  $('deal').onclick = () => change({ deal: game.deal + 1, moves: [] });
  $('pick').onclick = () => around.held(['QS']);
  draw();
  around.ready({
    now: () => game,
    follow: (g) => { if (g.moves.includes('cheat')) return false; game = g; draw(); return true; },
    point: (holds) => { $('held').textContent = holds.map((h) => h.name + ' ' + h.colour + ' ' + h.cards).join(); },
    loudness: (to) => { $('loudness').textContent = to; },
  });
</script>`;

// As in holdem.spec.ts: no internet, phones pair over a BroadcastChannel and then real WebRTC.
test.beforeEach(async ({ context }) => {
  await context.routeWebSocket(/^wss:/, () => {});
  await context.route('**/TheParlor/freecell/**', (route) => route.fulfill({ contentType: 'text/html', body: PARLOR }));
});

const table = (page: Page) => page.frameLocator('.frame iframe');
const press = (page: Page, name: string) => table(page).getByRole('button', { name }).click();

async function join(page: Page, context: BrowserContext, name: string): Promise<Page> {
  const secret = await page.evaluate(() => sessionStorage.getItem('plokmin:freecell:room'));
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 780 });
  await phone.goto(`${page.url()}#cards=${secret}`);
  await phone.getByLabel('Your name').fill(name);
  await phone.getByRole('button', { name: 'Sit down' }).click();
  await expect(table(phone).locator('#moves')).toBeVisible({ timeout: 15_000 });
  return phone;
}

test('two phones and the big screen play one game', async ({ page, context }) => {
  test.setTimeout(60_000);
  await page.goto('./tools/freecell/');
  await expect(page.locator('#panel')).toBeVisible();
  const ana = await join(page, context, 'Ana');
  await expect(page.locator('#panel')).toBeHidden();
  const ben = await join(page, context, 'Ben');
  const all = [page, ana, ben];
  const shows = async (moves: string) => {
    for (const p of all) await expect(table(p).locator('#moves')).toHaveText(moves);
  };

  // Quick moves on one phone, one from the other, and one on the big screen itself.
  await table(ana).locator('#move').evaluate((b: HTMLButtonElement) => [1, 2, 3].forEach(() => b.click()));
  await shows('1: move 1, move 2, move 3');
  await press(ben, 'Undo');
  await shows('1: move 1, move 2');
  await press(page, 'Move');
  await shows('1: move 1, move 2, move 3');

  // Whose card it is shows to everybody else, until they are done with it.
  await press(ana, 'Pick up');
  await expect(table(page).locator('#held')).toHaveText('Ana #ff6a2b QS');
  await expect(table(ben).locator('#held')).toHaveText('Ana #ff6a2b QS');
  await expect(table(ana).locator('#held')).toBeEmpty();
  await press(ana, 'Move');
  await expect(table(ben).locator('#held')).toBeEmpty();

  // The game outlives a reload of the big screen, and somebody who comes later gets it as it is.
  await shows('1: move 1, move 2, move 3, move 4');
  await page.reload();
  await expect(page.locator('#phone-state')).toHaveText('2 phones', { timeout: 15_000 });
  await shows('1: move 1, move 2, move 3, move 4');
  await ben.getByRole('button', { name: 'Leave' }).click();
  await expect(page.locator('#phone-state')).toHaveText('1 phone');
  all[2] = await join(page, context, 'Cleo');
  await press(all[2], 'New game');
  await shows('2: ');
});

test('it says so when The Parlor can’t be opened', async ({ page, context }) => {
  test.setTimeout(45_000);
  await context.route('**/TheParlor/freecell/**', (route) => route.fulfill({ contentType: 'text/html', body: 'An old page' }));
  await page.goto('./tools/freecell/');
  await expect(page.locator('#wait')).toHaveText('Getting the cards…');
  await expect(page.locator('#wait')).toContainText('didn’t open', { timeout: 20_000 });
});

test('from the lobby, everybody solves it together', async ({ page, context }) => {
  test.setTimeout(60_000);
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
  const inside = (p: Page) => p.frameLocator('#frame iframe').frameLocator('.frame iframe');
  // It shares a poster with the other card games, and the host says which.
  await ana.getByRole('button', { name: 'Cards' }).click();
  await expect(page.locator('.is-ahead')).toContainText('Hold’em. Ana can press Start');
  const tile = ana.locator('.choice', { hasText: 'Cards' }).locator('img');
  await expect(tile).toHaveAttribute('src', /holdem/);
  await ana.getByRole('button', { name: 'FreeCell', exact: true }).click();
  await expect(tile).toHaveAttribute('src', /freecell/);
  await expect(page.locator('.is-ahead')).toContainText('FreeCell. Ana can press Start');
  await ana.getByRole('button', { name: 'Start FreeCell' }).click();
  await inside(ben).getByRole('button', { name: 'Move' }).click({ timeout: 15_000 });
  await expect(inside(page).locator('#moves')).toHaveText('1: move 1');
  await expect(page.locator('#card')).toBeHidden();

  // Its sounds are The Parlor's, and the host's menu sets those as well.
  await expect(inside(page).locator('#loudness')).toHaveText('1');
  await ana.getByRole('button', { name: 'Menu', exact: true }).click();
  await ana.getByRole('group', { name: 'TV sound' }).filter({ visible: true }).getByRole('button', { name: 'Off' }).click();
  await expect(inside(page).locator('#loudness')).toHaveText('0');
  await expect(inside(ana).locator('#loudness')).toBeEmpty();
  await ana.getByRole('button', { name: 'Carry on' }).click();

  // Somebody who comes in now moves cards at once.
  const cleo = await enter('Cleo');
  await inside(cleo).getByRole('button', { name: 'Move' }).click({ timeout: 15_000 });
  await expect(inside(page).locator('#moves')).toHaveText('1: move 1, move 2');
  await inside(cleo).getByRole('button', { name: 'Pick up' }).click();
  await expect(inside(ana).locator('#held')).toHaveText('Cleo #62cf6a QS');
  await inside(ana).getByRole('button', { name: 'Solve' }).click();
  await expect(page.locator('#card-title')).toHaveText('Ana, Ben and Cleo solved it');
  await expect(ben.getByRole('heading', { name: 'You solved it!' })).toBeVisible();
});
