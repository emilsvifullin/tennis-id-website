import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { test as base, expect, type BrowserContext, type Page } from '@playwright/test';
// @ts-expect-error a plain script, shared with `node tests/mobile/serve.mjs`
import { serve } from './serve.mjs';

const SRC = resolve(import.meta.dirname, '../..');
const BUILT = resolve(SRC, '../cabinet/sw.js');

interface Served {
  port: number;
  state: { offline: boolean; pageDelay: number; deploy: number; requests: string[] };
  close: () => Promise<void>;
}

/**
 * The build is older than the sources it is made from (or missing): made again before the service worker is tested.
 * One worker builds at a time (a folder as the lock); the others wait for it and then find the build fresh.
 */
function ensureBuild(): void {
  const fresh = () => {
    const built = existsSync(BUILT) ? statSync(BUILT).mtimeMs : 0;
    const sources = ['src', 'public', 'index.html', 'vite.config.ts'].flatMap((entry) =>
      statSync(resolve(SRC, entry)).isDirectory()
        ? readdirSync(resolve(SRC, entry), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => resolve(f.parentPath, f.name))
        : [resolve(SRC, entry)],
    );
    return built > Math.max(...sources.map((file) => statSync(file).mtimeMs));
  };
  if (fresh()) return;
  const lock = resolve(SRC, 'test-results/.build-lock');
  mkdirSync(resolve(SRC, 'test-results'), { recursive: true });
  for (let waited = 0; ; waited += 500) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      if (waited > 120_000) rmSync(lock, { recursive: true, force: true });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
  }
  try {
    if (fresh()) return;
    const run = spawnSync('npx', ['vite', 'build', '--logLevel', 'error'], { cwd: SRC, stdio: 'inherit' });
    if (run.status !== 0) throw new Error('npm run build failed');
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

/** Nothing may leave for the club's server or a third party: such requests are stopped, and the test fails. */
export async function guardOutside(context: BrowserContext): Promise<string[]> {
  const outside: string[] = [];
  await context.route(/^https?:\/\/(?!localhost)/, (route) => {
    outside.push(route.request().url());
    return route.abort('blockedbyclient');
  });
  return outside;
}

/**
 * `prod`: the built cabinet served as on the site (tests/mobile/serve.mjs), on the demo data, with its service worker.
 * `page` there: a page whose browser has the demo turned on, and nothing leaving for outside.
 */
export const test = base.extend<{ outside: string[] }, { prod: Served & { url: (path?: string) => string } }>({
  prod: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      ensureBuild();
      const served = (await serve(0)) as Served;
      await use({ ...served, url: (path = '') => `http://localhost:${served.port}/cabinet/${path}` });
      await served.close();
    },
    { scope: 'worker', timeout: 120_000 },
  ],
  outside: async ({ context }, use) => {
    const outside = await guardOutside(context);
    await use(outside);
    expect(outside, 'requests outside the test server').toEqual([]);
  },
});

/** Opens the built cabinet on the demo (`?devdemo` sets the cookie) and waits for its worker to take the page. */
export async function openInstalled(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await expect(page.locator('h1').first()).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 20_000 });
}

/** The page as the system shows and hides it: an app sent to the background and brought back. */
export async function setVisibility(page: Page, state: 'visible' | 'hidden'): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

export { expect };
