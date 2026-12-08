import { expect, openCabinet, test } from './fixtures';

/**
 * Widths from the narrowest phone to a large monitor: no screen runs off sideways, the week bar keeps its arrows on
 * screen, in every desktop engine; the device projects cover phones and tablets at their own sizes.
 */
const WIDTHS = [320, 360, 375, 414, 600, 768, 899, 900, 1024, 1280, 1440, 1920, 2560];
const SCREENS: [string, string | undefined][] = [
  ['schedule', undefined],
  ['membership', undefined],
  ['chat/support', undefined],
  ['settings', undefined],
  ['schedule', 'admin'],
  ['players/all', 'admin'],
  ['players/564bf2e0-9a03-4e80-ad22-000000000001', 'admin'],
  ['settings', 'admin'],
  ['settings/transfer', 'admin'],
  ['', 'signin'],
  ['', 'admin-letter'],
  ['settings/authenticator', 'admin-mail'],
];

for (const width of WIDTHS) {
  test(`${width}px: nothing runs off sideways`, async ({ page, browserName, isMobile }) => {
    // Every desktop engine: each lays out on its own. Phones and tablets have their one width (tests/mobile).
    test.skip(isMobile, 'a desktop window across widths');
    void browserName;
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 800 });
    for (const [route, demo] of SCREENS) {
      await openCabinet(page, route, demo);
      await expect(page.locator('h1').first()).toBeAttached();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, `${route || demo} at ${width}px`).toBeLessThanOrEqual(0);
      // A switch's name is the setting itself: it wraps, never cut short («Код из приложения-аутен…» at 390 px).
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.row:has(> .toggle) .row__title')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
      );
      expect(cut, `${route || demo} at ${width}px: switches' names cut short`).toEqual([]);
    }
    // The week across two months, beside «Сегодня»: the arrows stay inside the screen.
    await openCabinet(page, 'schedule');
    const next = page.getByRole('button', { name: 'Предыдущая неделя' });
    await next.click();
    await expect(page.getByRole('button', { name: 'Сегодня' })).toBeVisible();
    const box = await page.getByRole('button', { name: 'Следующая неделя' }).boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
  });
}

test('offline: the banner says so and goes when the connection is back', async ({ page, context }) => {
  await openCabinet(page, 'schedule');
  await expect(page.locator('h1').first()).toBeAttached();
  await context.setOffline(true);
  await expect(page.getByRole('status').filter({ hasText: 'Нет связи с интернетом' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('Нет связи с интернетом')).toHaveCount(0);
});
