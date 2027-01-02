import { expect, test } from './fixtures.ts';

// Safari can run a page's modules before its stylesheets have arrived. A canvas that takes its colours from
// the CSS then comes up black, unless the page waits: see src/shared/styled.ts.
test.beforeEach(async ({ context, page }) => {
  await context.routeWebSocket(/^wss:/, () => {});
  // FreeCell's table comes from another site.
  await page.route('**/TheParlor/**', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
  // Links that a script adds hold nothing up, so here the modules come first too.
  await page.route('**/tools/*/', async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, `<script>document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '$1' }))</script>`);
    await route.fulfill({ response, body: html });
  });
  await page.route('**/*.css', async (route) => {
    await new Promise((done) => setTimeout(done, 600));
    await route.continue();
  });
  await page.addInitScript(() => {
    const read = CSSStyleDeclaration.prototype.getPropertyValue;
    const all: string[] = [];
    const empty: string[] = [];
    Object.assign(window, { propertiesRead: { all, empty } });
    CSSStyleDeclaration.prototype.getPropertyValue = function (name) {
      const value = read.call(this, name);
      if (name.startsWith('--')) all.push(name);
      if (name.startsWith('--') && !value) empty.push(name);
      return value;
    };
  });
});

for (const slug of ['bowling', 'dead-letter', 'exit-pursued', 'fishing', 'freecell', 'hold-everything', 'jigsaw', 'kendo', 'meltdown', 'mini-golf', 'near-miss', 'night-freight', 'paperweight', 'shuriken', 'six-ball-monty', 'smudge-match', 'topping-out'])
  test(`${slug} has its colours when the stylesheets are late`, async ({ page }) => {
    await page.goto(`./tools/${slug}/`);
    await expect(page.locator('body')).toBeVisible();
    // Late enough for a page that doesn't wait to have read them already.
    await page.waitForTimeout(1200);
    const read = await page.evaluate(() => (window as unknown as { propertiesRead: { all: string[]; empty: string[] } }).propertiesRead);
    expect(read.all.length).toBeGreaterThan(0);
    expect(read.empty).toEqual([]);
  });
