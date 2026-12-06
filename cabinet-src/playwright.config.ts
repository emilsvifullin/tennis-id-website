import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests of the whole site: the static pages (tests/site) and the personal cabinet (tests/cabinet).
 * Vite's dev server serves both on one origin (the site's own files through the `tennis-site-assets` plugin), so the
 * tests need no build. The cabinet runs on demo data: tests/cabinet/fixtures.ts puts scripts/cabinet-demo.js into
 * the page before its code, so no request reaches the club's server.
 *
 *   npx playwright test                       every project
 *   npx playwright test --project=iphone      one of them
 */
const PORT = 4300;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: true,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/cabinet/`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    { name: 'iphone', use: { ...devices['iPhone 15 Pro Max'] } },
    { name: 'iphone-se', use: { ...devices['iPhone SE'] } },
    { name: 'ipad', use: { ...devices['iPad Pro 11'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
  ],
});
