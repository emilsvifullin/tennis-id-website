import { expect, openCabinet, test } from '../cabinet/fixtures';

/**
 * The swipe back, by real touches (the browser's own touch input, through Chrome's DevTools protocol): drawn slowly a
 * third of the way and let go, the page springs back and stays, as iOS's own way back does; past half the way it goes,
 * and so does a short flick.
 */
test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || !isMobile, 'real touches are sent through Chrome’s protocol');

async function swipe(page: import('@playwright/test').Page, from: number, to: number, steps: number, pause: number) {
  const cdp = await page.context().newCDPSession(page);
  const y = 420;
  const touch = (type: string, x: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await touch('touchStart', from);
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', from + ((to - from) * i) / steps);
    await page.waitForTimeout(16);
  }
  // Held still before letting go: no speed left in the finger.
  await page.waitForTimeout(pause);
  await touch('touchMove', to);
  await touch('touchEnd', to);
}

test('a swipe back drawn a third of the way and let go stays; past half the way it goes', async ({ page }) => {
  await openCabinet(page, 'settings/groups', 'admin');
  const groups = page.getByRole('button', { name: 'Новая группа' });
  await expect(groups).toBeVisible();
  const width = page.viewportSize()!.width;
  await swipe(page, 30, 30 + width / 3, 20, 400);
  await page.waitForTimeout(800);
  await expect(page).toHaveURL(/#\/settings\/groups$/);
  await expect(groups).toBeVisible();
  await swipe(page, 30, 30 + width * 0.6, 24, 400);
  await expect(page).toHaveURL(/#\/settings$/);
});

test('a short flick to the right goes back', async ({ page }) => {
  await openCabinet(page, 'settings/groups', 'admin');
  await expect(page.getByRole('button', { name: 'Новая группа' })).toBeVisible();
  await swipe(page, 30, 150, 5, 0);
  await expect(page).toHaveURL(/#\/settings$/);
});
