import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, openInstalled, setVisibility, test } from './fixtures';

/**
 * The cabinet as an installed app: its service worker on the built cabinet (`npm run build`, served by serve.mjs),
 * the manifest and the icons. Service workers are run by Chromium and WebKit here; Firefox in Playwright gets the
 * manifest checks only.
 */

const BUILT = resolve(import.meta.dirname, '../../../cabinet');

// The worker is what is tested here (playwright.config.ts keeps it out of the other tests).
test.use({ serviceWorkers: 'allow' });

/**
 * Playwright turns Firefox «offline» by its Work Offline mode: a reload then fails at once (NS_ERROR_OFFLINE) and the
 * worker is never asked, which says nothing about the cabinet. Everything up to the cut is checked in Firefox too (the
 * worker takes the page, the files are kept); the offline open itself is checked in Chromium and WebKit.
 */
function firefoxStopsBeforeOffline(browserName: string): boolean {
  if (browserName !== 'firefox') return false;
  test.info().annotations.push({ type: 'partly skipped', description: 'the offline reload: Playwright Firefox emulates no network as Work Offline' });
  return true;
}

test.describe('service worker', () => {
  // Desktop WebKit in Playwright on macOS: with the demo data put into the page, the whole browser process goes down a
  // few seconds after the worker starts (the iPhone and iPad profiles of the same WebKit don't). The cabinet as it is
  // on the site, without the demo, is fine there: the test after this block checks it. These demo checks run as the
  // iPhone and the iPad, and in the iOS Simulator.
  test.skip(({ browserName, isMobile }) => browserName === 'webkit' && !isMobile, 'desktop WebKit falls over with the demo data: see the test below');
  test.describe.configure({ timeout: 90_000 });

  test('keeps the cabinet whole for offline: scripts, page, photos, fonts', async ({ page, prod, outside }) => {
    void outside;
    await openInstalled(page, prod.url('?devdemo#/schedule'));
    const kept = await page.evaluate(async () => {
      const out: Record<string, string[]> = {};
      for (const key of await caches.keys()) out[key] = (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname);
      return out;
    });
    const shell = Object.keys(kept).find((key) => /^tennis-cabinet-[0-9a-f]{12}$/.test(key));
    expect(shell, JSON.stringify(Object.keys(kept))).toBeTruthy();
    expect(kept[shell!]).toContain('/cabinet/');
    expect(kept[shell!].some((path) => /\/cabinet\/assets\/index-.+\.js$/.test(path))).toBe(true);
    // The club's panel is not downloaded for every player.
    expect(kept[shell!].some((path) => path.includes('AdminArea-'))).toBe(false);
    for (const path of ['/cabinet/img/launch-ball.webp', '/cabinet/img/wall-schedule.webp', '/cabinet/img/wall-membership.webp', '/assets/fonts/intertight-cyrillic.woff2']) {
      expect(kept['tennis-cabinet-media'], path).toContain(path);
    }
  });

  test('opens offline as it looks, with the last schedule and a centred «Нет связи»', async ({ page, context, prod, outside, browserName }) => {
    void outside;
    await openInstalled(page, prod.url('?devdemo#/schedule'));
    await expect(page.locator('.session').first()).toBeVisible();
    if (firefoxStopsBeforeOffline(browserName)) return;
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Расписание', level: 1 })).toBeVisible({ timeout: 15_000 });
    // The schedule kept from the last answer, and the note that it is not fresh.
    await expect(page.locator('.session').first()).toBeVisible();
    await expect(page.locator('.glass-note')).toContainText('Нет связи');
    // The pill is in the middle of the screen, on one line.
    const pill = page.locator('.offline');
    await expect(pill).toBeVisible();
    await page.waitForTimeout(400);
    const box = (await pill.boundingBox())!;
    const width = page.viewportSize()!.width;
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
    expect(box.height).toBeLessThan(44);
    // The photo and the fonts come from the worker, not the network that is gone.
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      const photo = await fetch('./img/wall-schedule.webp').then((r) => r.ok, () => false);
      return { photo, font: document.fonts.check('600 34px "Inter Tight"', 'Расписание') && [...document.fonts].some((f) => f.family.includes('Inter Tight') && f.status === 'loaded') };
    });
    expect(loaded).toEqual({ photo: true, font: true });
    // The network returns: the pill goes, the schedule is fresh again.
    await context.setOffline(false);
    await expect(pill).toBeHidden();
    await expect(page.locator('.glass-note')).toBeHidden({ timeout: 10_000 });
  });

  test('a deep screen opens offline too', async ({ page, context, prod, outside, browserName }) => {
    void outside;
    await openInstalled(page, prod.url('?devdemo#/schedule'));
    if (firefoxStopsBeforeOffline(browserName)) return;
    await context.setOffline(true);
    await page.goto(prod.url('#/settings'));
    await expect(page.getByRole('heading', { name: 'Анна Смирнова' })).toBeVisible({ timeout: 15_000 });
  });

  test('a slow network: the kept page within seconds, not a white wait', async ({ page, prod, outside }) => {
    void outside;
    await openInstalled(page, prod.url('?devdemo#/schedule'));
    prod.state.pageDelay = 20_000;
    try {
      const started = Date.now();
      await page.reload({ waitUntil: 'commit', timeout: 15_000 });
      await expect(page.getByRole('heading', { name: 'Расписание', level: 1 })).toBeVisible({ timeout: 15_000 });
      expect(Date.now() - started).toBeLessThan(9_000);
    } finally {
      prod.state.pageDelay = 0;
    }
  });

  test('a new version: found when the app comes back, and the old page reloads once out of sight', async ({ page, prod, outside }) => {
    void outside;
    await openInstalled(page, prod.url('?devdemo#/membership'));
    const before = await page.evaluate(() => caches.keys());
    // Out of sight and back with nothing new: no reload.
    await page.evaluate(() => ((window as { stay?: boolean }).stay = true));
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as { stay?: boolean }).stay)).toBe(true);

    prod.state.deploy = 1;
    try {
      // Back in front after a while (the check runs at most every five minutes): the worker of the new version.
      await page.evaluate(() => {
        const now = Date.now;
        Date.now = () => now() + 6 * 60 * 1000;
      });
      await setVisibility(page, 'hidden');
      const changed = page.evaluate(() => new Promise<void>((done) => navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true })));
      await setVisibility(page, 'visible');
      await changed;
      // In front, it is not reloaded under the finger.
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as { stay?: boolean }).stay)).toBe(true);
      const after = await page.evaluate(() => caches.keys());
      expect(after.filter((key) => !before.includes(key))).toHaveLength(1);
      // Out of sight: the page reloads into the new version, on the same screen.
      const reloaded = page.waitForEvent('load');
      await setVisibility(page, 'hidden');
      await reloaded;
      expect(new URL(page.url()).hash).toBe('#/membership');
      await expect(page.getByRole('heading', { name: 'Абонемент', level: 1 })).toBeVisible();
      expect(await page.evaluate(() => [...document.scripts].some((s) => s.src.includes('~d1.js')))).toBe(true);
      // And it stays: the new page is not older than its worker.
      await page.evaluate(() => ((window as { stay?: boolean }).stay = true));
      await setVisibility(page, 'hidden');
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as { stay?: boolean }).stay)).toBe(true);
    } finally {
      prod.state.deploy = 0;
    }
  });

  test('a notification tapped while the cabinet is open moves it to the screen', async ({ page, prod, outside }) => {
    void outside;
    await openInstalled(page, prod.url('?devdemo#/schedule'));
    // What sw.js sends the open window on `notificationclick`.
    await page.evaluate(() => {
      navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'open', hash: '#/chat/support' } }));
    });
    await expect(page).toHaveURL(/#\/chat\/support$/);
  });
});

test.describe('manifest', () => {
  test('is complete: name, start, scope, standalone, colours, icons that exist at their sizes', async ({ request }) => {
    const manifest = JSON.parse(readFileSync(resolve(BUILT, 'manifest.webmanifest'), 'utf8'));
    expect(manifest).toMatchObject({ short_name: 'Tennis ID', lang: 'ru', start_url: './', scope: './', id: './', display: 'standalone', background_color: '#080808', theme_color: '#080808' });
    const purposes = new Set<string>();
    for (const icon of manifest.icons as { src: string; sizes: string; purpose: string; type: string }[]) {
      const png = readFileSync(resolve(BUILT, icon.src));
      const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
      expect(`${w}x${h}`, icon.src).toBe(icon.sizes);
      expect(icon.type).toBe('image/png');
      icon.purpose.split(' ').forEach((p) => purposes.add(p));
    }
    expect([...purposes].sort()).toEqual(['any', 'maskable']);
    // Served as a manifest by the dev server as well.
    const served = await request.get('/cabinet/manifest.webmanifest');
    expect(served.ok()).toBe(true);
  });

  test('the page links it, the icons and the iOS meta of an installed app', async ({ page }) => {
    const html = readFileSync(resolve(BUILT, 'index.html'), 'utf8');
    for (const part of ['rel="manifest"', 'rel="apple-touch-icon"', 'name="apple-mobile-web-app-capable" content="yes"', 'name="apple-mobile-web-app-status-bar-style" content="black-translucent"', 'viewport-fit=cover', 'name="theme-color"']) {
      expect(html, part).toContain(part);
    }
    void page;
  });
});

test.describe('service worker without the demo', () => {
  test.describe.configure({ timeout: 90_000 });

  // The cabinet as it is on the site, signed out: no demo data, and still no request leaves for the club's server.
  // This is what desktop Safari is checked on (see the skip above).
  test('takes the page, keeps the shell, and opens the sign-in offline', async ({ page, context, prod, outside, browserName }) => {
    void outside;
    await page.goto(prod.url());
    await expect(page.getByRole('heading', { name: 'Вход', level: 1 })).toBeVisible({ timeout: 20_000 });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 20_000 });
    const shell = await page.evaluate(async () => (await caches.keys()).find((key) => /^tennis-cabinet-[0-9a-f]{12}$/.test(key)) ?? null);
    expect(shell).not.toBeNull();
    if (firefoxStopsBeforeOffline(browserName)) return;
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Вход', level: 1 })).toBeVisible({ timeout: 15_000 });
    await context.setOffline(false);
  });
});
