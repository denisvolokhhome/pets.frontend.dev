import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright configuration for Pet Search Map E2E tests
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:4200',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    // Start every test with the cookie notice already dismissed, like a returning
    // visitor. e2e/cookie-banner.spec.ts opts out to test the notice itself.
    storageState: {
      cookies: [],
      origins: ['http://localhost:4200', process.env['WAITLIST_BASE_URL'] ?? 'http://localhost:4300'].map(origin => ({
        origin,
        localStorage: [{ name: 'cookies_accepted', value: '1' }],
      })),
    },
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile',
      use: { ...devices['iPhone 12'] },
    },
  ],

  webServer: {
    command: 'npm run start',
    url: 'http://localhost:4200',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
});
