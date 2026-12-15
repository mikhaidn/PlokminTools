import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';


const exec = (page: Page, line: string) => page.evaluate((l) => (window as any).__apps.palette.exec(l), line);

/** A tiny PWA that reports whether it got storage. */
const appPage = (title: string) => `<!doctype html><html><head><title>${title}</title><link rel="manifest" href="manifest.json"></head>
<body><h1>${title}</h1><p id="storage"></p><script>
try { localStorage.setItem('probe', '1'); document.getElementById('storage').textContent = 'storage: yes'; }
catch { document.getElementById('storage').textContent = 'storage: no'; }
</script></body></html>`;

async function fakeApps(context: BrowserContext) {
  // On Plokmin's own origin, like another app on the same github.io site.
  await context.route('**/FakeParlor/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('manifest.json'))
      return route.fulfill({ json: { name: 'The Fake Parlor', short_name: 'Parlor', start_url: './?daily', icons: [{ src: 'icon.svg', sizes: 'any' }] } });
    if (url.pathname.endsWith('icon.svg')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>' });
    return route.fulfill({ contentType: 'text/html', body: appPage('Parlor page') });
  });
  // Another site that shares its manifest (CORS).
  await context.route('https://elsewhere.test/**', (route) => {
    const cors = { 'access-control-allow-origin': '*' };
    if (route.request().url().endsWith('manifest.json')) return route.fulfill({ headers: cors, json: { name: 'Elsewhere' } });
    return route.fulfill({ headers: cors, contentType: 'text/html', body: appPage('Elsewhere page') });
  });
}

test('an app on Plokmin’s own site runs without storage until you trust it', async ({ page, context }) => {
  await fakeApps(context);
  await page.goto('./tools/apps/');
  await page.getByPlaceholder('Add an app: address…').fill('/FakeParlor/');
  await page.keyboard.press('Enter');

  const list = page.getByRole('list', { name: 'Apps' });
  await expect(list.getByRole('link')).toHaveText(/Parlor/);
  const frame = page.locator('iframe.apps-frame');
  await expect(frame).toHaveAttribute('src', /\/FakeParlor\/\?daily$/);
  await expect(frame).not.toHaveAttribute('sandbox', /allow-same-origin/);
  await expect(page.frameLocator('iframe.apps-frame').locator('#storage')).toHaveText('storage: no');
  await expect(page.locator('#frame-hint')).toContainText('without storage');

  await page.getByRole('button', { name: 'Trust' }).click();
  await expect(frame).toHaveAttribute('sandbox', /allow-same-origin/);
  await expect(page.frameLocator('iframe.apps-frame').locator('#storage')).toHaveText('storage: yes');

  // It's still open, and still trusted, after a reload.
  await page.reload();
  await expect(page.locator('#app-name')).toHaveText('Parlor');
  await expect(page.locator('iframe.apps-frame')).toHaveAttribute('sandbox', /allow-same-origin/);
});

test('another site keeps its own origin; the list exports, and opens beside a PDF', async ({ page, context }) => {
  await fakeApps(context);
  await page.goto('./tools/apps/');
  expect(await exec(page, 'add elsewhere.test/app/')).toMatchObject({ ok: true, message: 'Added Elsewhere' });
  await expect(page.locator('iframe.apps-frame')).toHaveAttribute('sandbox', /allow-same-origin/);
  await expect(page.getByRole('button', { name: 'Trust' })).toBeHidden();
  expect(await exec(page, 'trust')).toMatchObject({ ok: false, message: expect.stringContaining('already has its own storage') });
  expect(await exec(page, 'add javascript:alert(1)')).toEqual({ ok: false, message: 'Only http and https pages can be opened' });

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  expect((await download).suggestedFilename()).toMatch(/^plokmin-apps-.*\.json$/);

  // No viewer open: "Beside a PDF" goes to the viewer, which shows it in its side panel.
  await page.getByRole('button', { name: 'Beside a PDF' }).click();
  await expect(page).toHaveURL(/tools\/pdf-viewer\/$/);
  const panel = page.getByRole('complementary', { name: 'Web page' });
  await expect(panel).toBeVisible();
  await expect(panel.locator('#web-host')).toHaveText('Elsewhere');
  await expect(page.frameLocator('iframe.web-frame').locator('h1')).toHaveText('Elsewhere page');
  await page.getByRole('button', { name: 'Close web panel' }).click();
  await expect(panel).toBeHidden();
});
