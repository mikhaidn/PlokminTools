import { expect, test } from './fixtures.ts';

const PAGE = './tools/near-miss/';

test('running straight off is an accident, and half a second later you are back', async ({ page }) => {
  await page.goto(PAGE);
  const stage = page.locator('.stage');
  await expect(page.getByRole('button', { name: '1. Site induction' })).toBeEnabled();
  await expect(page.getByRole('button', { name: /^2\. Locked/ })).toBeDisabled();
  await page.keyboard.press('Enter');
  await expect(stage).toHaveAttribute('data-phase', 'play');
  await expect(page.locator('#call-title')).toHaveText('Site induction');
  await page.keyboard.down('d');
  await expect(page.locator('#falls')).toHaveText('1 accident');
  // Still holding on, so it happens again.
  await expect(page.locator('#falls')).toHaveText('2 accidents');
  await page.keyboard.up('d');
  await expect(stage).toHaveAttribute('data-phase', 'play');
  await page.keyboard.press('r');
  await expect(page.locator('#falls')).toHaveText('3 accidents');
  await page.keyboard.press('Escape');
  await expect(page.locator('#panel')).toBeVisible();
});

test('floors that are open can be chosen, and stay open', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('plokmin:near-miss', JSON.stringify({ open: 5, best: [111], tower: null })));
  await page.goto(PAGE);
  await expect(page.getByRole('button', { name: 'Keep climbing: floor 5' })).toBeVisible();
  await expect(page.getByRole('button', { name: '1. Site induction' })).toContainText('Best 1.85');
  await page.getByRole('button', { name: '3. Mind your head' }).click();
  await expect(page.locator('#where-name')).toHaveText('Floor 3');
  await expect(page.locator('#panel')).toBeHidden();
});

test('the Glazier can climb too, with floors and times of their own', async ({ page }) => {
  await page.addInitScript(() => localStorage.getItem('plokmin:near-miss') ?? localStorage.setItem('plokmin:near-miss', JSON.stringify({ open: 5, best: [111], tower: null })));
  await page.goto(PAGE);
  await page.getByText('Glazier', { exact: true }).click();
  await expect(page.getByRole('button', { name: '1. Site induction' })).toContainText('Not climbed yet');
  await expect(page.getByRole('rowheader', { name: 'Kick off a wall' })).toBeVisible();
  await expect(page.getByRole('button', { name: '3. Off the wall' })).toBeEnabled();
  await page.getByRole('button', { name: 'Keep climbing: floor 5' }).click();
  await expect(page.locator('#call-title')).toHaveText('The torch is here');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByRole('radio', { name: /Glazier/ })).toBeChecked();
  await page.getByText('Rigger', { exact: true }).click();
  await expect(page.getByRole('button', { name: '1. Site induction' })).toContainText('Best 1.85');
  await expect(page.getByRole('button', { name: '5. The winch is here' })).toBeVisible();
  await expect(page.getByRole('rowheader', { name: 'Kick off a wall' })).toBeHidden();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  test('the thumbs are on the same screen as the floor', async ({ page }) => {
    await page.goto(PAGE);
    await page.getByRole('button', { name: 'Start climbing' }).tap();
    await expect(page.locator('#thumbs')).toBeVisible();
    const stick = (await page.locator('.stick').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const [x, y] = [stick.x + stick.width * 0.35, stick.y + stick.height * 0.6];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const dx of [15, 35, 55, 70]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y }] });
    await expect(page.locator('#falls')).toHaveText(/accident/);
    await expect(page.locator('#falls')).not.toHaveText('0 accidents');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  });
});
