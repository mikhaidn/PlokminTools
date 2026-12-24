import { expect, test } from '@playwright/test';

// Separate browser contexts share nothing, like a real phone and a real screen, so they can only
// find each other through the public pairing services. Runs in CI's manual e2e job.
test('two devices pair over the internet', async ({ browser, baseURL }) => {
  test.skip(!process.env.CI, 'needs the public pairing services');
  test.setTimeout(60_000);
  const screen = await (await browser.newContext()).newPage();
  await screen.goto(`${baseURL}tools/return-machine/`);
  await expect(screen.locator('#phone-state')).toHaveAttribute('title', /reachable: [1-9]/, { timeout: 20_000 });
  const secret = await screen.evaluate(() => sessionStorage.getItem('plokmin:return-machine:room'));

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(`${baseURL}tools/return-machine/#racket=${secret}`);
  await expect(screen.locator('#phone-state')).toHaveText('Phone connected', { timeout: 30_000 });
  await screen.waitForTimeout(1000);
  console.log(await screen.locator('#phone-state').getAttribute('title'), '|', await phone.locator('#racket-link').textContent());
});
