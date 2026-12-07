import type { Page } from '@playwright/test';
import { expect, openCabinet, test } from './fixtures';

/**
 * Every screen of the cabinet opens on demo data in every project: its title is there, nothing throws or logs an
 * error, nothing sticks out sideways, and every control has a name a screen reader can say.
 */
const PLAYER = ['schedule', 'membership', 'chat', 'chat/support', 'settings'];
const ADMIN = [
  'schedule',
  'players',
  'players/all',
  'players/waiting',
  'players/payments',
  'players/trials',
  'players/trials/tr1',
  'players/frequency',
  'players/564bf2e0-9a03-4e80-ad22-000000000001',
  'chats',
  'chats/564bf2e0-9a03-4e80-ad22-000000000001',
  'settings',
  'settings/groups',
  'settings/groups/a1f0c2d4-0000-4000-8000-000000000001',
  'settings/payments',
  'settings/transfer',
  'settings/notifications',
];

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return errors;
}

export async function checkScreen(page: Page) {
  // Wait for the real screen: the skeleton is gone and a heading stands.
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  // Every screen has its heading: one level-one heading with words in it (visually hidden where the page shows it big).
  await expect(page.locator('h1').first()).toBeAttached();
  const headings = await page.locator('h1').allTextContents();
  expect(headings.filter((h) => h.trim()).length, `h1: ${JSON.stringify(headings)}`).toBeGreaterThan(0);
  expect(headings.filter((h) => !h.trim()), 'empty h1').toEqual([]);
  await page.waitForTimeout(400);
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways, 'horizontal overflow').toBeLessThanOrEqual(0);
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]), textarea, select, [role=button]')]
      .filter((el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed')
      .filter((el) => {
        const labelled = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title');
        const labels = (el as HTMLInputElement).labels?.length;
        const text = (el.textContent ?? '').trim();
        const placeholder = el.getAttribute('placeholder');
        return !labelled && !labels && !text && !placeholder && !el.closest('[aria-hidden="true"]') && !el.hidden;
      })
      .map((el) => el.outerHTML.slice(0, 140)),
  );
  expect(unnamed, 'controls without an accessible name').toEqual([]);
}

for (const route of PLAYER) {
  test(`player: ${route}`, async ({ page }) => {
    const errors = watchErrors(page);
    await openCabinet(page, route);
    await checkScreen(page);
    expect(errors).toEqual([]);
  });
}

for (const route of ADMIN) {
  test(`club: ${route}`, async ({ page }) => {
    const errors = watchErrors(page);
    await openCabinet(page, route, 'admin');
    await checkScreen(page);
    expect(errors).toEqual([]);
  });
}

for (const demo of ['signin', 'admin-code', 'admin-letter']) {
  test(`sign-in: ${demo}`, async ({ page }) => {
    const errors = watchErrors(page);
    await openCabinet(page, '', demo);
    await checkScreen(page);
    expect(errors).toEqual([]);
  });
}

test('club settings: turning the authenticator app on', async ({ page }) => {
  const errors = watchErrors(page);
  await openCabinet(page, 'settings/authenticator', 'admin-mail');
  await checkScreen(page);
  expect(errors).toEqual([]);
});
