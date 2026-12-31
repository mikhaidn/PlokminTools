import { defineConfig, devices } from '@playwright/test';

// E2E runs against a production build served under the same sub-path GitHub Pages uses,
// so base-path and service-worker bugs show up locally, not after deploy.
const BASE = '/PlokminTools/';
const PORT = 4179;
// Separate outDir so `npm run build` and e2e never clobber each other.
const OUT = '.e2e-dist';

export default defineConfig({
  testDir: 'e2e',
  // Broken and retired, so nobody needs its tests. The ones in tools/fetch are left out in vite.config.ts.
  testIgnore: 'fetch.spec.ts',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${BASE}`,
    trace: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite build --outDir ${OUT} && npx vite preview --outDir ${OUT} --port ${PORT} --strictPort`,
    env: { BASE_PATH: BASE },
    url: `http://localhost:${PORT}${BASE}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
