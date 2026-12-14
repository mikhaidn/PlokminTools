import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { makePdf } from './make-pdf.ts';

async function run(page: Page, line: string) {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByLabel('Command', { exact: true }).fill(line);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeHidden();
}
const editor = (page: Page) => page.getByRole('textbox', { name: 'Notes' });
/** Saves are debounced. */
const settle = (page: Page) => page.waitForTimeout(700);

async function openViewer(page: Page, name = 'paper.pdf', pages = 8) {
  await page.goto('./tools/pdf-viewer/');
  await page.locator('#file-input').setInputFiles({ name, mimeType: 'application/pdf', buffer: makePdf(pages) });
  await expect(page.locator('.pane')).toHaveCount(1);
}

test.describe('alone', () => {
  test('scratch keeps what you type; save-as names it and starts a fresh scratch', async ({ page }) => {
    await page.goto('./tools/notes/');
    await editor(page).fill('First thought\n\nSecond thought');
    await settle(page);
    await page.reload();
    await expect(editor(page)).toHaveValue('First thought\n\nSecond thought');
    await expect(page.locator('#buffer-name')).toHaveText('Scratch');

    await run(page, 'save-as Reading list');
    await expect(page.locator('#buffer-name')).toHaveText('Reading list');
    await expect(editor(page)).toHaveValue('First thought\n\nSecond thought');
    const buffers = page.getByRole('list', { name: 'Buffers' });
    await buffers.getByText('Scratch').click();
    await expect(editor(page)).toHaveValue('');
    await buffers.getByText('Reading list').click();
    await expect(editor(page)).toHaveValue('First thought\n\nSecond thought');

    await run(page, 'clear');
    await expect(editor(page)).toHaveValue('');
    await expect(page.locator('#buffer-name')).toHaveText('Reading list');
  });

  test('new-buffer from the sidebar, and commands with no viewer explain themselves', async ({ page }) => {
    await page.goto('./tools/notes/');
    await page.getByPlaceholder('New buffer…').fill('Ideas');
    await page.keyboard.press('Enter');
    await expect(page.locator('#buffer-name')).toHaveText('Ideas');
    await editor(page).fill(':goto 3');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(editor(page)).toHaveValue(':goto 3\n  → ✗ No PDF viewer open');
  });
});

test.describe('beside the viewer', () => {
  test(':lines and page links drive the viewer', async ({ page, context }) => {
    await openViewer(page);
    const notes = await context.newPage();
    await notes.goto('./tools/notes/');
    await expect(notes.locator('#viewer-status')).toHaveText('Viewer: paper.pdf · p. 1');

    await editor(notes).fill('Methods start on p.5\n:goto 3');
    await notes.keyboard.press('ControlOrMeta+Enter');
    await expect(editor(notes)).toHaveValue('Methods start on p.5\n:goto 3\n  → Done');
    await expect(page.locator('.pane-pos')).toHaveText('p. 3 · 3/8');
    await expect(notes.locator('#viewer-status')).toHaveText('Viewer: paper.pdf · p. 3');

    // ⌘-click the link (the caret lands inside "p.5").
    const box = (await notes.locator('.hl-ref').boundingBox())!;
    await notes.keyboard.down('ControlOrMeta');
    await notes.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await notes.keyboard.up('ControlOrMeta');
    await expect(page.locator('.pane-pos')).toHaveText('p. 5 · 5/8');

    // ⌘⇧↵ runs every : line, replacing old results rather than stacking them.
    await editor(notes).fill(':goto 2\n  → old\n:zoom 150%');
    await notes.keyboard.press('ControlOrMeta+Shift+Enter');
    await expect(editor(notes)).toHaveValue(':goto 2\n  → Done\n:zoom 150%\n  → Done');
    await expect(page.locator('.pane-zoom')).toHaveText('150%');
  });

  test('annotate ties each new paragraph to the page you are on', async ({ page, context }) => {
    await openViewer(page, 'thesis.pdf', 10);
    await page.evaluate(() => (window as any).__pdfViewer.palette.exec('goto 4'));
    const notes = await context.newPage();
    await notes.goto('./tools/notes/');
    await expect(notes.locator('#viewer-status')).toContainText('thesis.pdf');
    await run(notes, 'pair');
    await expect(notes.locator('#pair-banner')).toContainText('Annotating thesis.pdf · p. 4');
    await expect(notes.locator('#buffer-name')).toHaveText('thesis');

    await editor(notes).fill('Key claim here');
    await settle(notes);
    await page.evaluate(() => (window as any).__pdfViewer.palette.exec('goto 7'));
    await expect(notes.locator('#pair-banner')).toContainText('p. 7');
    await editor(notes).press('End');
    await editor(notes).pressSequentially('\n\nCounterpoint');
    await settle(notes);

    await run(notes, 'all-notes');
    const list = notes.getByRole('list', { name: 'Notes' });
    await expect(list.locator('.all-group')).toHaveText(['thesis.pdf']);
    await expect(list.locator('.all-note')).toHaveCount(2);
    await expect(list.locator('.all-note').nth(0)).toContainText('p. 4');
    await expect(list.locator('.all-note').nth(0)).toContainText('Key claim here');
    await expect(list.locator('.all-note').nth(1)).toContainText('p. 7');

    // Clicking a note shows its page in the viewer.
    await list.getByText('Key claim here').click();
    await expect(page.locator('.pane-pos')).toHaveText('p. 4 · 4/10');

    const download = notes.waitForEvent('download');
    await notes.getByRole('button', { name: 'Export Markdown' }).click();
    expect((await download).suggestedFilename()).toMatch(/^notes-\d{4}-\d{2}-\d{2}\.md$/);
  });

  test('annotate in the viewer opens a paired notes window', async ({ page }) => {
    await openViewer(page, 'book.pdf', 5);
    const popup = page.waitForEvent('popup');
    await page.locator('.pane-body').click();
    await page.keyboard.press('ControlOrMeta+Shift+a');
    const notes = await popup;
    await expect(notes.locator('#pair-banner')).toContainText('Annotating book.pdf · p. 1');
  });
});

test('each paragraph shows its page; clicking the label re-pins it to the viewer’s page', async ({ page, context }) => {
  await openViewer(page, 'labels.pdf', 10);
  await page.evaluate(() => (window as any).__pdfViewer.palette.exec('goto 3'));
  const notes = await context.newPage();
  await notes.goto('./tools/notes/');
  await expect(notes.locator('#viewer-status')).toContainText('p. 3');
  await run(notes, 'pair');
  await editor(notes).fill('About page three');
  const label = notes.locator('.gutter-pin').first();
  await expect(label).toHaveText('p. 3');

  await page.evaluate(() => (window as any).__pdfViewer.palette.exec('goto 8'));
  await expect(label).toHaveAttribute('title', 'Tied to p. 3 · click to move it to p. 8');
  await label.click();
  await expect(label).toHaveText('p. 8');
  await notes.reload();
  await expect(notes.locator('.gutter-pin').first()).toHaveText('p. 8');
});
