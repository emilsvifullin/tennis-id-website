import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { test as base, expect, type Page, type Route } from '@playwright/test';

/**
 * The static site (index.html, support/, privacy/, consent/, delete-account/, 404.html), served by the same Vite dev
 * server as the cabinet. Every page of a test is watched: a request leaving localhost is blocked and fails the test
 * (the trial form's RPC is answered by `mockTrial`, never by api.tennis-id.ru), and so does a script error or a
 * console error the test did not expect.
 */
export const SITE = resolve(import.meta.dirname, '../../..');

/** window.TENNIS_CONFIG from assets/config.js: prices, venues, contacts and the trial RPC address. */
export const CONFIG = (() => {
  const sandbox: { window: { TENNIS_CONFIG?: SiteConfig } } = { window: {} };
  runInNewContext(readFileSync(resolve(SITE, 'assets/config.js'), 'utf8'), sandbox);
  return sandbox.window.TENNIS_CONFIG as SiteConfig;
})();

export interface SiteConfig {
  prices: Record<string, any>;
  bases: { id: string; title: string; short?: string; address: string; note: string }[];
  contacts: { phone: string; phoneText: string; telegram: string; email: string; appSupport: string };
  trialApi: { url: string; key: string };
}

export const PAGES = ['/', '/support/', '/privacy/', '/consent/', '/delete-account/', '/404.html'] as const;

const allowed = new WeakMap<Page, RegExp[]>();
/** Console errors the test causes on purpose (a refused request logs «Failed to load resource»). */
export function allowConsoleErrors(page: Page, ...patterns: RegExp[]) {
  allowed.set(page, [...(allowed.get(page) ?? []), ...patterns]);
}

export const test = base.extend({
  page: async ({ page }, use) => {
    const outside: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => {
      outside.push(route.request().url());
      return route.abort('blockedbyclient');
    });
    await use(page);
    const allow = allowed.get(page) ?? [];
    expect(outside, 'requests outside the test server').toEqual([]);
    expect(errors.filter((e) => !allow.some((re) => re.test(e))), 'script and console errors').toEqual([]);
  },
});

export interface TrialCall { body: Record<string, unknown>; headers: Record<string, string> }

/**
 * Answers the trial request RPC in place of the server. `reply` gets the request number (from 0) and returns what
 * to do with it: a status and body, 'abort' (no network) or 'hang' (no answer at all). Returns the requests seen.
 */
export async function mockTrial(page: Page, reply: (n: number, call: TrialCall) => { status: number; body: unknown; delay?: number } | 'abort' | 'hang' = () => ({ status: 200, body: 'a1b2c3d4-0000-4000-8000-000000000000' })) {
  const calls: TrialCall[] = [];
  await page.route(CONFIG.trialApi.url, async (route: Route) => {
    const req = route.request();
    const call = { body: req.postDataJSON(), headers: req.headers() };
    const r = reply(calls.length, call);
    calls.push(call);
    if (r === 'abort') return route.abort('internetdisconnected');
    if (r === 'hang') return;
    if (r.delay) await new Promise((res) => setTimeout(res, r.delay));
    return route.fulfill({ status: r.status, contentType: 'application/json', body: JSON.stringify(r.body) });
  });
  return calls;
}

/** Opens a page of the site and waits until site.js has run (prices and venues are filled in from the config). */
export async function openSite(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForFunction(() => document.readyState === 'complete');
}

/** Viewport width as the page sees it. */
export const width = (page: Page) => page.evaluate(() => document.documentElement.clientWidth);

/** Fills the required fields of the trial form with valid data. */
export async function fillValid(page: Page, who: 'adult' | 'child' = 'adult') {
  await page.locator('#f-name').fill('Анна');
  await page.locator('#f-phone').fill('+7 916 123-45-67');
  await page.locator(`input[name="for"][value="${who}"]`).check();
  if (who === 'child') {
    await page.locator('#f-age-box').click();
    await page.locator('#f-age-list [role="option"]', { hasText: '9 лет' }).click();
  }
  await page.locator('#f-consent').check();
}

export { expect };
