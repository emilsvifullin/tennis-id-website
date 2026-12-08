import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * What the cabinet shows while it waits. Skeletons: none at all when the answer comes quickly (they hold back a
 * moment), the shape of what is coming when it is slow (each row as tall as the row that takes its place), never in
 * place of what is already shown when the cabinet catches up. Photos in a chat: a box at the photo's size with a
 * spinner until it comes, blurred under a spinner while it is being sent, a quiet «Повторить» when it cannot come.
 *
 * The demo answers as slowly as asked: `slow=<ms>` for the server, `slowphotos=<ms>` (or `fail`) for photos.
 */

const PHOTO = resolve(import.meta.dirname, 'files/photo.png');

async function open(page: Page, route: string, query: string) {
  await page.goto(`/cabinet/?${query}#/${route}`);
}

/**
 * Watches the page frame by frame: how many skeleton bars and busy cards were on screen, and the most opaque any of
 * them got, as seen (its own opacity times its parents'; one not drawn at all, such as the side column's on a phone,
 * does not count). The boot frame itself (the tab's photo and title) is the page's own and not counted.
 */
function watcher() {
  const seen = { max: 0, count: 0 };
  (window as unknown as { skeletons: typeof seen }).skeletons = seen;
  const seenOpacity = (el: Element) => {
    let o = 1;
    for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return o;
  };
  const tick = () => {
    for (const el of document.querySelectorAll<HTMLElement>('.sk, [aria-busy="true"]:not(.shell)')) {
      if (el.closest('.splash, .photo') || !el.getClientRects().length) continue;
      seen.count += 1;
      seen.max = Math.max(seen.max, seenOpacity(el));
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
async function watchSkeletons(page: Page) {
  await page.addInitScript(watcher);
}
const skeletons = (page: Page) => page.evaluate(() => (window as unknown as { skeletons: { max: number; count: number } }).skeletons);

test.describe('skeletons', () => {
  const screens: [string, string][] = [
    ['demo=admin', 'schedule'],
    ['demo=admin', 'players'],
    ['demo=admin', 'players/all'],
    ['demo=admin', 'players/payments'],
    ['demo=admin', 'chats'],
    ['demo=admin', 'settings/groups'],
    ['demo=admin', 'settings/payments'],
    ['x=1', 'schedule'],
    ['x=1', 'membership'],
    ['x=1', 'settings'],
  ];
  for (const [query, route] of screens) {
    test(`a quick answer shows none: ${query === 'x=1' ? 'player' : 'club'} #/${route}`, async ({ page }) => {
      await watchSkeletons(page);
      await open(page, route, query);
      await expect(page.locator('.shell:not([aria-busy])')).toBeVisible();
      // Watched over the whole time the screen and its lists come in.
      await page.waitForTimeout(1200);
      await expect(page.locator('[aria-busy="true"]:not(.shell)')).toHaveCount(0);
      await expect(page.locator('.sk')).toHaveCount(0);
      // Nothing that was drawn as a skeleton ever got past fully transparent.
      expect((await skeletons(page)).max).toBe(0);
    });
  }

  test('a slow answer shows the shape of what comes, row for row', async ({ page }) => {
    for (const [route, rows, busy] of [
      ['schedule', '.admin-cards > .admin-session', '.admin-cards[aria-busy="true"] > .admin-session'],
      ['chats', '.threads > .thread', '.threads[aria-busy="true"] > .thread'],
    ]) {
      // A fresh load each time (the same address with another hash would only switch the tab).
      await page.goto('about:blank');
      await open(page, route, 'demo=admin&slow=1500');
      const shape = page.locator(busy).first();
      // The profile, then the lists, each 1.5 s late.
      await expect(shape).toBeVisible({ timeout: 15_000 });
      // Held back a moment, then in full.
      await expect.poll(() => shape.evaluate((el) => Number(getComputedStyle(el.parentElement!).opacity))).toBe(1);
      const skeletonHeight = (await size(shape)).height;
      await expect(page.locator(busy)).toHaveCount(0, { timeout: 15_000 });
      const height = (await size(page.locator(rows).first())).height;
      expect(Math.abs(height - skeletonHeight), `${route}: a skeleton row ${skeletonHeight}px, the row ${height}px`).toBeLessThanOrEqual(1);
    }
  });

  test('a card of skeleton rows is marked busy, and so held back as the rest', async ({ page }) => {
    for (const route of ['players/all', 'players/waiting', 'players/payments', 'players/trials', 'players/frequency', 'settings/payments', 'settings/groups']) {
      await page.goto('about:blank');
      await open(page, route, 'demo=admin&slow=1500');
      await expect(page.locator('.row--skeleton').first()).toBeVisible({ timeout: 15_000 });
      const cards = await page.locator('.group').evaluateAll((groups) =>
        groups.filter((g) => g.querySelector(':scope > .row--skeleton')).map((g) => `${g.className} busy=${g.getAttribute('aria-busy')}`),
      );
      expect(cards.length, route).toBeGreaterThan(0);
      for (const card of cards) expect(card, route).toContain('busy=true');
    }
  });

  test('catching up keeps what is shown: no skeleton over it', async ({ page }) => {
    await open(page, 'players/all', 'demo=admin&slow=600');
    await expect(page.getByRole('link', { name: /Анна Смирнова/ })).toBeVisible({ timeout: 10_000 });
    await page.evaluate(watcher);
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('online'));
    });
    await page.waitForTimeout(1500);
    expect((await skeletons(page)).count).toBe(0);
    await expect(page.getByRole('link', { name: /Анна Смирнова/ })).toBeVisible();
  });

  test('with less motion: the shimmer stands still', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, 'schedule', 'demo=admin&slow=3000');
    const bar = page.locator('.admin-cards[aria-busy="true"] .sk').first();
    await expect(bar).toBeVisible({ timeout: 10_000 });
    const motion = await bar.evaluate((el) => {
      const s = getComputedStyle(el);
      return { durations: s.animationDuration.split(',').map((d) => parseFloat(d)), counts: s.animationIterationCount };
    });
    for (const d of motion.durations) expect(d).toBeLessThan(0.001);
    expect(motion.counts.split(',').every((c) => c.trim() === '1')).toBe(true);
  });
});

/** The size an element is laid out at: not the drawn box, which a message popping in scales for a moment. */
const size = (el: import('@playwright/test').Locator) => el.evaluate((e: HTMLElement) => ({ width: e.offsetWidth, height: e.offsetHeight }));

test.describe('photos in a chat', () => {
  async function sendPhoto(page: Page, isMobile: boolean, query: string) {
    await open(page, isMobile ? 'chat/support' : 'chat', query);
    await page.locator('.composer input[type=file]').first().setInputFiles([PHOTO]);
    await expect(page.locator('.attachment--photo')).toHaveCount(1);
    await page.getByRole('button', { name: 'Отправить' }).click();
    return page.locator('[data-msg]').last().locator('.photos__item').first();
  }

  test('a photo being sent: blurred under a spinner, then clear; the box keeps its size', async ({ page, isMobile }) => {
    const tile = await sendPhoto(page, isMobile, 'slowphotos=1500');
    const photo = tile.locator('.photo');
    await expect(photo).toHaveClass(/is-sending/);
    await expect(tile.locator('.photo__wait .spinner')).toBeVisible();
    await expect.poll(() => photo.locator('img').evaluate((img) => getComputedStyle(img).filter)).toContain('blur');
    const before = await size(tile);
    await expect(photo).not.toHaveClass(/is-sending/, { timeout: 10_000 });
    await expect(tile.locator('.photo__wait')).toHaveCount(0);
    await expect.poll(() => photo.locator('img').evaluate((img) => getComputedStyle(img).filter)).toBe('none');
    expect(await size(tile)).toEqual(before);
  });

  test('a photo coming from the server: the box at its size with a spinner, then the photo fades in', async ({ page, isMobile }) => {
    const tile = await sendPhoto(page, isMobile, 'slowphotos=1500');
    await expect(tile.locator('.photo')).not.toHaveClass(/is-sending/, { timeout: 10_000 });
    const box = await size(tile);
    // The cabinet catches up: the message comes back as the server keeps it, its photo from the storage.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const photo = tile.locator('.photo');
    await expect(photo).toHaveAttribute('aria-busy', 'true');
    await expect(tile.locator('.photo__wait .spinner')).toBeVisible();
    expect(await size(tile)).toEqual(box);
    await expect(photo).toHaveClass(/is-loaded/, { timeout: 10_000 });
    await expect(tile.locator('.photo__wait')).toHaveCount(0);
    await expect.poll(() => photo.locator('img').evaluate((img) => Number(getComputedStyle(img).opacity))).toBe(1);
    expect(await size(tile)).toEqual(box);
  });

  test('a photo that cannot come: «Повторить» in its place, the tile tries again instead of opening', async ({ page, isMobile }) => {
    const tile = await sendPhoto(page, isMobile, 'slowphotos=fail');
    await expect(tile.locator('.photo')).toHaveClass(/is-loaded/);
    // Delivered first: until then the message is the local one, its photo from the file.
    await expect(page.locator('[data-msg]').last().getByRole('img', { name: 'Доставлено' })).toBeVisible();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(tile.locator('.photo--failed')).toContainText('Повторить');
    await expect(tile).toHaveAttribute('aria-label', /не загрузилось, повторить/);
    await tile.click();
    await expect(page.getByRole('dialog', { name: /Фото/ })).toHaveCount(0);
    // Tried again (and, the photo still unreachable, failed again): the quiet state is back.
    await expect(tile.locator('.photo--failed')).toContainText('Повторить');
  });

  test('the viewer holds the photo’s proportions before it comes', async ({ page, isMobile }) => {
    const tile = await sendPhoto(page, isMobile, 'slowphotos=1500');
    await expect(tile.locator('.photo')).not.toHaveClass(/is-sending/, { timeout: 10_000 });
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(tile.locator('.photo')).toHaveAttribute('aria-busy', 'true');
    await tile.click();
    const frame = page.locator('.viewer__photo');
    await expect(frame.locator('.photo__wait .spinner')).toBeVisible();
    const before = await size(frame);
    expect(before.width).toBeGreaterThan(100);
    await expect(frame.locator('.photo')).toHaveClass(/is-loaded/, { timeout: 10_000 });
    expect(await size(frame)).toEqual(before);
  });
});
