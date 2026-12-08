import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests of the whole site: the static pages (tests/site) and the personal cabinet (tests/cabinet), against
 * the local staging (scripts/stage.sh): the cabinet built as for a deploy, the site put together by the deploy's own
 * script, served by Caddy with the server's headers. The tests check what would go out, and a first visit is not
 * slowed by a dev server compiling modules on demand. The cabinet runs on demo data: tests/cabinet/fixtures.ts puts
 * scripts/cabinet-demo.js into the page before its code, so no request reaches the club's server.
 *
 * The built cabinet registers its service worker; the tests of the installed app (tests/mobile/pwa.spec.ts) turn it
 * on for themselves, the rest keep it out of the way.
 *
 *   npx playwright test                       every project
 *   npx playwright test --project=iphone      one of them
 */
// Another port (TENNIS_PORT) for a second staging beside the first: two runs at once each check their own build.
const PORT = Number(process.env.TENNIS_PORT) || 4300;

export default defineConfig({
  testDir: './tests',
  outputDir: './test-results',
  fullyParallel: true,
  // Two browsers at a time: with four, a WebKit run on a 16 GB Mac filled 22 GB of swap (7 Dec 2026) and every test
  // timed out for the machine, not for the code. Retries stay off: a failure is looked into, not rerun.
  workers: 2,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    // A failure keeps its trace (every step, the DOM, the network) and a screenshot; video recording ran an ffmpeg
    // per browser for every test and adds nothing the trace does not show.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    serviceWorkers: 'block',
  },
  webServer: {
    command: `../scripts/stage.sh ${PORT}`,
    url: `http://localhost:${PORT}/cabinet/`,
    reuseExistingServer: true,
    // The build and the typecheck come first.
    timeout: 180_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 900 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 900 } } },
    { name: 'iphone', use: { ...devices['iPhone 15 Pro Max'] } },
    { name: 'iphone-se', use: { ...devices['iPhone SE'] } },
    { name: 'ipad', use: { ...devices['iPad Pro 11'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
    // The Google Chrome installed on the Mac, not Playwright's own Chromium build: the browser people actually have.
    // A machine without Chrome names the other projects with --project instead.
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1440, height: 900 } } },
  ],
});
