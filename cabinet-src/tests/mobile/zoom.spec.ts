import { expect, openCabinet, test } from '../cabinet/fixtures';

/**
 * Two fingers zoom the page wherever they land. A swipe of the cabinet's own (the week strip, a training, a message,
 * the club's day) asks the browser for vertical scrolling only, `touch-action: pan-y`; on its own that also takes pinch
 * zoom away from anyone who starts the pinch there (seen on the iPad: the schedule would not zoom), so each of them
 * must also name `pinch-zoom`, and so must everything around them.
 */
async function zoomable(page: import('@playwright/test').Page, selector: string) {
  const blocked = await page.locator(selector).first().evaluate((node) => {
    const stops: string[] = [];
    for (let at: Element | null = node; at; at = at.parentElement) {
      const value = getComputedStyle(at).touchAction;
      if (!['auto', 'manipulation'].includes(value) && !value.includes('pinch-zoom')) {
        stops.push(`${at.tagName.toLowerCase()}.${[...at.classList].join('.')}: ${value}`);
      }
    }
    return stops;
  });
  expect(blocked, `pinch zoom is taken away on ${selector}`).toEqual([]);
}

test('the player’s schedule and chat zoom under two fingers', async ({ page }) => {
  await openCabinet(page, 'schedule');
  await expect(page.locator('.session').first()).toBeVisible();
  await zoomable(page, '.week');
  await zoomable(page, '.session');
  await openCabinet(page, 'chat/support');
  await expect(page.locator('.msg').first()).toBeVisible();
  await zoomable(page, '.msg');
});

test('the club’s schedule zooms under two fingers', async ({ page }) => {
  await openCabinet(page, 'schedule', 'admin');
  await expect(page.locator('.admin-day').first()).toBeVisible();
  await zoomable(page, '.admin-day');
});
