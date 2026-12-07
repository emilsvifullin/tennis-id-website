import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test as base, expect } from '@playwright/test';

/**
 * The cabinet on demo data: scripts/cabinet-demo.js goes into every page before the cabinet's own code (as
 * scripts/cabinet-screens.mjs does), so the clock, the session, fetch and WebSocket are the demo's and no request
 * reaches the club's server. Open a screen with `openCabinet(page, 'schedule')`, or as the club with
 * `openCabinet(page, 'admin/…', 'admin')`; other demo modes: 'admin-mail', 'admin-code', 'admin-letter'
 * (scripts/cabinet-demo.js says what each is).
 */
const DEMO = readFileSync(resolve(import.meta.dirname, '../../../scripts/cabinet-demo.js'), 'utf8');

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(DEMO);
    // Nothing may leave for the club's server or a third party: such requests are blocked, and the test fails.
    const outside: string[] = [];
    await page.route(/^https?:\/\/(?!localhost)/, (route) => {
      outside.push(route.request().url());
      return route.abort('blockedbyclient');
    });
    await use(page);
    expect(outside, 'requests outside the test server').toEqual([]);
  },
});

export async function openCabinet(page: import('@playwright/test').Page, route = '', demo?: string) {
  const query = demo ? `?demo=${demo}` : '';
  await page.goto(`/cabinet/${query}${route ? `#/${route}` : ''}`);
}

export { expect };
