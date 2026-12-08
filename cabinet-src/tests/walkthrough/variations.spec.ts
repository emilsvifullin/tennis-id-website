import type { Page } from '@playwright/test';
import { expect, openCabinet, test } from '../cabinet/fixtures';
import { Walk } from './walk';

/**
 * Every screen of both cabinets with the demo full of data (`?demo=admin-full`, `?demo=full`): thirty players, names
 * long and short, one with no phone, unpaid and waiting, every state of a training, payments and requests in every
 * status, conversations with photos, an album, a file, replies and a long link. On each screen: nothing runs off
 * sideways, no switch's name is cut short, no photo fails, nothing goes wrong in the console. With
 * TENNIS_WALK_SHOTS_DIR each screen is kept as a picture, to be looked through at every size.
 */

test.use({ video: process.env.TENNIS_WALK_VIDEO ? 'on' : 'off' });
test.describe.configure({ timeout: 300_000 });

const player = (i: number) => `564bf2e0-9a03-4e80-ad22-${String(i).padStart(12, '0')}`;

function watchConsole(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

async function settled(page: Page, where: string) {
  await expect(page.locator('h1, h2, [role="dialog"]').first()).toBeAttached();
  // Photos further up a conversation load as they are scrolled to: those wait, the screen itself does not.
  await expect(page.locator('[aria-busy="true"]:not(.photo)')).toHaveCount(0, { timeout: 10_000 });
  const seen = await page.evaluate(() => ({
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    cut: [...document.querySelectorAll<HTMLElement>('.row:has(> .toggle) .row__title')]
      .filter((e) => e.scrollWidth > e.clientWidth + 1)
      .map((e) => e.textContent),
    failedPhotos: document.querySelectorAll('.photo--failed').length,
    // A row's name beside a long value («Фамилия» beside a double surname): a short name is never cut.
    cutNames: [...document.querySelectorAll<HTMLElement>('.row:has(> .row__value) .row__title')]
      .filter((e) => e.scrollWidth > e.clientWidth + 1 && (e.textContent ?? '').length <= 12)
      .map((e) => e.textContent),
  }));
  expect(seen.sideways, `${where}: runs off sideways`).toBeLessThanOrEqual(0);
  expect(seen.cut, `${where}: switches' names cut short`).toEqual([]);
  expect(seen.failedPhotos, `${where}: photos that did not load`).toBe(0);
  expect(seen.cutNames, `${where}: rows' names cut short`).toEqual([]);
}

/** A training's roster: each person once, either coming (or come) or not, a guest never one of the group. */
async function onceEach(page: Page) {
  // The roster loads after the sheet is up, its rows standing in grey till then.
  await expect(page.getByRole('dialog').locator('.roster__person:not([aria-hidden])').first()).toBeVisible();
  const names = await page.getByRole('dialog').locator('.roster__person .row__title').allTextContents();
  expect(names.length, 'people in the roster').toBeGreaterThan(3);
  expect(names.filter((n, i) => names.indexOf(n) !== i), 'people twice in the roster').toEqual([]);
}

async function visit(page: Page, walk: Walk, route: string, demo: string) {
  await walk.step(route || 'home', () => openCabinet(page, route, demo), () => settled(page, route));
}

test.describe('the club’s panel full of data', () => {
  test('every screen', async ({ page }, info) => {
    const errors = watchConsole(page);
    const walk = new Walk(page, info);
    const routes = [
      'schedule',
      'players',
      'players/all',
      ...[1, 2, 8, 9, 10, 11, 20, 29].map((i) => `players/${player(i)}`),
      'players/trials',
      ...['tr1', 'tr2', 'tr3', 'tr4', 'tr5'].map((id) => `players/trials/${id}`),
      'players/frequency',
      ...['fq-1', 'fq-2', 'fq-3', 'fq-4'].map((id) => `players/frequency/${id}`),
      'players/payments',
      'players/waiting',
      'chats',
      ...[1, 8, 9, 10, 11].map((i) => `chats/${player(i)}`),
      'settings',
      'settings/groups',
      'settings/groups/a7a7a7a7-0000-4000-8000-000000000007',
      'settings/groups/b8b8b8b8-0000-4000-8000-000000000008',
      'settings/groups/c9c9c9c9-0000-4000-8000-000000000009',
      'settings/transfer',
      'settings/payments',
      'settings/notifications',
    ];
    for (const route of routes) await visit(page, walk, route, 'admin-full');
    // The photos of a conversation are there, not boxes waiting.
    await openCabinet(page, `chats/${player(8)}`, 'admin-full');
    await expect(page.locator('.photo.is-loaded').first()).toBeVisible();
    // A training's roster with every status and guests from other groups: today's, held, and one to come.
    await openCabinet(page, 'schedule', 'admin-full');
    await walk.step('a training held: its roster', () => page.getByRole('button', { name: /^09:00\D+10:30 Утренняя группа/ }).click(), async () => {
      await expect(page.getByRole('dialog').getByRole('heading', { name: /Пришли/ })).toBeVisible();
      await settled(page, 'a training held');
      await onceEach(page);
    });
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click();
    await page.getByRole('button', { name: 'Следующая неделя' }).click();
    await page.getByRole('tab', { name: /^Пн, 7 декабря/ }).click();
    await walk.step('a training to come: its roster', () => page.getByRole('button', { name: /^19:00\D+20:30 Начинающие 1/ }).click(), async () => {
      await expect(page.getByRole('dialog').getByRole('heading', { name: /Придут/ })).toBeVisible();
      await settled(page, 'a training to come');
      await onceEach(page);
    });
    expect(errors, 'console errors').toEqual([]);
  });
});

test.describe('the player’s cabinet full of data', () => {
  test('every screen and every state of a training', async ({ page }, info) => {
    const errors = watchConsole(page);
    const walk = new Walk(page, info);
    for (const route of ['schedule', 'membership', 'chat', 'chat/support', 'settings', 'settings/notifications']) await visit(page, walk, route, 'full');
    await openCabinet(page, 'chat/support', 'full');
    await expect(page.locator('.photo.is-loaded').first()).toBeVisible();
    // An address in a message is a link, shown as read (not in percent codes), opened in a new tab.
    const link = page.locator('.bubble__link').first();
    await expect(link).toHaveAttribute('href', /^https:\/\/yandex\.ru\/maps\//);
    await expect(link).toContainText('Химкинский бульвар');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(page.locator('.bubble__text', { hasText: 'Схема проезда' })).toContainText('— вход со стороны парка.');
    // Each day of the strip that holds a training, back to November: its state on the card.
    await openCabinet(page, 'schedule', 'full');
    for (const date of [2, 4, 9, 11, 16, 18, 25]) {
      await walk.step(`November ${date}`, async () => {
        await page.getByRole('button', { name: /выбрать дату/ }).click();
        const calendar = page.getByRole('dialog');
        // November is a month back from December.
        while (!(await calendar.getByText(/Ноябрь/i).isVisible())) await calendar.getByRole('button', { name: /Предыдущий месяц/ }).click();
        await calendar.getByRole('button', { name: new RegExp(`^${date}(\\D|$)`) }).first().click();
      }, () => settled(page, `November ${date}`));
    }
    for (const date of [7, 9, 14, 15, 16, 21, 23]) {
      await walk.step(`December ${date}`, async () => {
        await page.getByRole('button', { name: /выбрать дату/ }).click();
        const calendar = page.getByRole('dialog');
        while (!(await calendar.getByText(/Декабрь/i).isVisible())) await calendar.getByRole('button', { name: /Следующий месяц/ }).click();
        await calendar.getByRole('button', { name: new RegExp(`^${date}(\\D|$)`) }).first().click();
      }, () => settled(page, `December ${date}`));
    }
    expect(errors, 'console errors').toEqual([]);
  });
});
