import { PAGES, expect, openSite, test, width } from './fixtures';
import type { Page } from '@playwright/test';

/**
 * The header: section links on wide screens, the menu (a curtain over the page) on screens up to 1000 px, the skip
 * link, and the «Пробное занятие» button that steps aside while the form is on screen.
 */
const menuBtn = (page: Page) => page.locator('.menu-btn');
const menu = (page: Page) => page.locator('#menu');

/** Where a section's top is once scrolling has settled: right under the 72 px header, as scroll-padding-top says. */
async function sectionTop(page: Page, id: string) {
  const top = await page.evaluate(async (id) => {
    let last = NaN;
    for (;;) {
      await new Promise((r) => setTimeout(r, 120));
      if (scrollY === last) break;
      last = scrollY;
    }
    return document.getElementById(id)!.getBoundingClientRect().top;
  }, id);
  return top >= 60 && top <= 80 ? 'under the header' : `at ${Math.round(top)}`;
}

async function narrow(page: Page) {
  if ((await width(page)) > 1000) await page.setViewportSize({ width: 390, height: 844 });
}

test.describe('menu (up to 1000 px)', () => {
  for (const path of PAGES) {
    test(`${path}: opens, traps focus, locks the page and closes with Escape`, async ({ page, isMobile }) => {
      await openSite(page, path);
      await narrow(page);
      await expect(menuBtn(page)).toBeVisible();
      await expect(menuBtn(page)).toHaveAttribute('aria-expanded', 'false');

      await menuBtn(page).click();
      await expect(menu(page)).toBeVisible();
      await expect(menuBtn(page)).toHaveAttribute('aria-expanded', 'true');
      await expect(menuBtn(page)).toHaveAttribute('aria-label', 'Закрыть меню');
      await expect(page.locator('html')).toHaveClass(/menu-open/);
      expect(await page.evaluate(() => document.getElementById('main')!.inert)).toBe(true);
      // Focus goes to the first link and stays inside the header both ways
      await expect(page.locator('.menu__links a').first()).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(menuBtn(page)).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('#nav'))).toBe(true);
      for (let i = 0; i < 20; i++) {
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => !!document.activeElement?.closest('#nav'))).toBe(true);
      }
      // The page behind does not scroll
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY)).toBe('hidden');
      if (!isMobile) {
        const before = await page.evaluate(() => scrollY);
        await page.mouse.move(200, 600);
        await page.mouse.wheel(0, 800);
        await page.waitForTimeout(200);
        expect(await page.evaluate(() => scrollY)).toBe(before);
      }

      await page.keyboard.press('Escape');
      await expect(menu(page)).toBeHidden();
      await expect(menuBtn(page)).toBeFocused();
      await expect(menuBtn(page)).toHaveAttribute('aria-expanded', 'false');
      expect(await page.evaluate(() => document.getElementById('main')!.inert)).toBe(false);
      await expect(page.locator('html')).not.toHaveClass(/menu-open/);
    });
  }

  test('a section link closes the menu and brings the section under the header', async ({ page }) => {
    await openSite(page, '/');
    await narrow(page);
    for (const id of ['prices', 'bases', 'faq', 'coaches']) {
      await menuBtn(page).click();
      await expect(menu(page)).toBeVisible();
      await menu(page).locator(`a[href="#${id}"]`).click();
      await expect(menu(page)).toBeHidden();
      await expect.poll(() => sectionTop(page, id), { timeout: 8000 }).toBe('under the header');
      expect(page.url()).toMatch(new RegExp(`#${id}$`));
    }
  });

  test('«Записаться» lands on the form itself, not on the section heading above it', async ({ page }) => {
    await openSite(page, '/');
    await narrow(page);
    await menuBtn(page).click();
    await menu(page).locator('a[href="#trial"]').click();
    await expect.poll(() => page.evaluate(() => Math.round(document.getElementById('trial-form')!.getBoundingClientRect().top))).toBeLessThan(120);
    expect(await page.evaluate(() => document.getElementById('trial-form')!.getBoundingClientRect().top)).toBeGreaterThan(60);
  });

  test('fast repeated taps leave it in a consistent state', async ({ page }) => {
    await openSite(page, '/');
    await narrow(page);
    for (let i = 0; i < 5; i++) await menuBtn(page).click({ delay: 0 });
    await page.waitForTimeout(500);
    // Odd number of taps: open
    await expect(menu(page)).toBeVisible();
    await expect(menuBtn(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(menu(page)).toHaveClass(/is-open/);
    await menuBtn(page).click();
    await menuBtn(page).click();
    await page.waitForTimeout(500);
    await expect(menu(page)).toBeVisible();
    await menuBtn(page).click();
    await page.waitForTimeout(500);
    await expect(menu(page)).toBeHidden();
    await expect(page.locator('#nav')).not.toHaveClass(/is-open/);
  });

  test('widening the window past 1000 px closes it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones and tablets do not resize the window');
    await openSite(page, '/');
    await page.setViewportSize({ width: 800, height: 800 });
    await menuBtn(page).click();
    await expect(menu(page)).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator('html')).not.toHaveClass(/menu-open/);
    expect(await page.evaluate(() => document.getElementById('main')!.inert)).toBe(false);
  });

  test('turned sideways: past 1000 px the menu closes, under it the menu stays and fits', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a computer resizes its window: the test above');
    await openSite(page, '/');
    const { width: w, height: h } = page.viewportSize()!;
    await menuBtn(page).click();
    await expect(menu(page)).toBeVisible();
    await page.setViewportSize({ width: h, height: w });
    if (h > 1000) {
      await expect(page.locator('html')).not.toHaveClass(/menu-open/);
      expect(await page.evaluate(() => document.getElementById('main')!.inert)).toBe(false);
    } else {
      await expect(menu(page)).toBeVisible();
      // The links stay reachable on the short landscape screen: the menu scrolls if it is taller than the screen.
      const fits = await menu(page).evaluate((el) => el.scrollHeight <= el.clientHeight + 1 || ['auto', 'scroll'].includes(getComputedStyle(el).overflowY));
      expect(fits).toBe(true);
      await menuBtn(page).click();
      await expect(menu(page)).toBeHidden();
    }
  });
});

test('wide screens: the header links scroll to their sections', async ({ page }) => {
  await openSite(page, '/');
  if ((await width(page)) <= 1000) await page.setViewportSize({ width: 1280, height: 800 });
  await expect(menuBtn(page)).toBeHidden();
  for (const id of ['app', 'school', 'coaches', 'prices', 'faq']) {
    await page.locator(`.nav__links a[href="#${id}"]`).click();
    await expect.poll(() => sectionTop(page, id), { timeout: 8000 }).toBe('under the header');
  }
});

test('the skip link is the first Tab stop and moves focus to the content', async ({ page, browserName, isMobile }) => {
  test.skip(isMobile, 'no hardware keyboard on phones');
  // Safari moves to links on Option-Tab (Tab alone skips them unless «Press Tab to highlight each item» is on).
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  for (const path of ['/', '/support/']) {
    await openSite(page, path);
    await page.keyboard.press(tab);
    const skip = page.locator('a.skip');
    await expect(skip).toBeFocused();
    await expect.poll(async () => (await skip.boundingBox())!.y).toBeGreaterThanOrEqual(0); // slides in
    await page.keyboard.press('Enter');
    expect(page.url()).toMatch(/#main$/);
    await page.keyboard.press(tab);
    expect(await page.evaluate(() => !!document.activeElement?.closest('#main'))).toBe(true);
  }
});

test('«Пробное занятие» in the header steps aside and out of the Tab order while the form is on screen', async ({ page }) => {
  await openSite(page, '/');
  if ((await width(page)) < 360) test.skip(true, 'hidden on the narrowest phones');
  const btn = page.locator('.nav__trial');
  await expect(btn).toBeVisible();
  await page.locator('#trial-form').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.getElementById('trial-form')!.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(page.locator('#nav')).toHaveClass(/is-at-trial/);
  await expect(btn).toBeHidden(); // visibility: hidden after the fade
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(btn).toBeVisible();
});

test('the header turns solid once the page is scrolled', async ({ page }) => {
  await openSite(page, '/');
  await expect(page.locator('#nav')).not.toHaveClass(/is-scrolled/);
  await page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' }));
  await expect(page.locator('#nav')).toHaveClass(/is-scrolled/);
});

test('signed in, the header says «Кабинет» instead of «Войти»', async ({ page }) => {
  await openSite(page, '/');
  await page.evaluate(() => localStorage.setItem('tennis-id-auth', '{}'));
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/signed-in/);
  for (const link of [page.locator('footer a[href="cabinet/"]'), page.locator('.identity__cta .btn')]) {
    await expect(link.locator('.if-in')).toBeVisible();
    await expect(link.locator('.if-out')).toBeHidden();
  }
  await page.evaluate(() => localStorage.removeItem('tennis-id-auth'));
  await page.reload();
  await expect(page.locator('footer a[href="cabinet/"] .if-out')).toBeVisible();
  await expect(page.locator('footer a[href="cabinet/"] .if-in')).toBeHidden();
});
