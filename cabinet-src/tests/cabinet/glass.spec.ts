import { expect, openCabinet, test } from './fixtures';

/**
 * The glass of the tab bar, the chat's head, the date pills and the sheets is a translucent fill over a blur of what
 * lies under it. Without the blur the text under a bar reads through its labels. The build's CSS minifier
 * (lightningcss) takes `-webkit-backdrop-filter` for the same property as `backdrop-filter` and keeps only the last
 * of the two: written standard-first, the built cabinet had only the prefixed one, which Chrome on Android (124 in
 * the emulator) and older Chrome do not read — no blur there at all (7 Dec 2026, R2-22).
 */

test('every glass rule of the built cabinet keeps the standard backdrop-filter', async ({ page, request }) => {
  // The player's screens and the club's panel (a chunk of its own, with its own stylesheet).
  await openCabinet(page, 'schedule');
  await expect(page.locator('h1').first()).toBeVisible();
  await openCabinet(page, 'schedule', 'admin');
  await expect(page.locator('h1').first()).toBeVisible();
  const sheets = await page.evaluate(() =>
    [...new Set(performance.getEntriesByType('resource').map((e) => e.name).filter((url) => /\/cabinet\/.*\.css(\?|$)/.test(url)))],
  );
  expect(sheets.length).toBeGreaterThan(1);
  const missing: string[] = [];
  for (const url of sheets) {
    const css = await (await request.get(url)).text();
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*-webkit-backdrop-filter[^{}]*)\}/g)) {
      if (!/(^|[;{\s])backdrop-filter:/.test(body)) missing.push(`${url.split('/').pop()}: ${selector.trim().slice(0, 60)}`);
    }
  }
  expect(missing, 'rules with only -webkit-backdrop-filter').toEqual([]);
});

test('the tab bar on a phone blurs what is under it', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the tab bar is the phone’s and the tablet’s; a computer has the sidebar');
  await openCabinet(page, 'membership');
  const bar = page.locator('.tabbar');
  await expect(bar).toBeVisible();
  const filter = await bar.evaluate((el) => {
    const style = getComputedStyle(el);
    return style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter');
  });
  expect(filter).toContain('blur(');
});
