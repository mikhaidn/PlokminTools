import { test as base, expect } from '@playwright/test';

/** `page` that fails the test on any uncaught error or console.error. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await use(page);
    expect(errors, 'browser errors').toEqual([]);
  },
});
export { expect };
