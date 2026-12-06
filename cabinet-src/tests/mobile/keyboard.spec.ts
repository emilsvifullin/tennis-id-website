import type { Page } from '@playwright/test';
import { expect, openCabinet, test } from '../cabinet/fixtures';

/**
 * A conversation with the phone's keyboard up. There is no keyboard in Playwright: the visual viewport is made as
 * short as the space above one (as iOS reports it), and what the cabinet does with that is checked. Found in the
 * iOS Simulator (the installed app on an iPhone 17 Pro Max): the page stood taller than that space — the root's
 * full height, the bodies' `min-height`, the tab's photo hanging below — and the cabinet scrolled the composer to the
 * middle of the screen again on every step of iOS's own scrolling; and iOS scrolled the conversation's box itself.
 */

/** The keyboard comes up (about 330 pt with its bar on an iPhone): the visible part is the space above it. */
async function raiseKeyboard(page: Page): Promise<number> {
  const height = await page.evaluate(() => {
    const h = window.innerHeight - 330;
    Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => h });
    window.visualViewport!.dispatchEvent(new Event('resize'));
    return h;
  });
  await expect(page.locator('html')).toHaveClass(/has-keyboard/);
  // The page follows the measured height (a guessed one may stand in for a moment while the keyboard comes up).
  await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-h'))).toBe(`${height}px`);
  return height;
}

test.describe('a conversation over the keyboard', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones and tablets');

  test('fits above the keyboard and is not scrolled: header on top, composer on the keyboard', async ({ page }) => {
    await openCabinet(page, 'chat/support');
    const field = page.locator('.composer textarea');
    await expect(field).toBeVisible();
    await page.evaluate(() => {
      const calls: string[] = [];
      (window as unknown as { scrolls: string[] }).scrolls = calls;
      const own = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element, ...args) {
        calls.push(this.tagName);
        return own.apply(this, args as []);
      };
    });
    await field.focus();
    const above = await raiseKeyboard(page);
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => {
      const rect = (q: string) => document.querySelector(q)!.getBoundingClientRect();
      const chat = document.querySelector<HTMLElement>('.chat')!;
      // What iOS does to show a field: scroll the boxes around it.
      chat.scrollTop = 40;
      return {
        scrolls: (window as unknown as { scrolls: string[] }).scrolls,
        content: document.body.scrollHeight,
        chatScrolled: chat.scrollTop,
        chatBottom: Math.round(rect('.chat').bottom),
        headTop: Math.round(rect('.chat__head').top),
        gapUnderComposer: Math.round(rect('.chat__foot').bottom - rect('.composer').bottom),
      };
    });
    expect(seen.scrolls, 'the composer is not scrolled to the middle').toEqual([]);
    expect(seen.content).toBeLessThanOrEqual(above + 2);
    expect(seen.chatScrolled).toBe(0);
    expect(seen.chatBottom).toBe(above);
    expect(seen.headTop).toBe(0);
    expect(seen.gapUnderComposer).toBeLessThanOrEqual(4);
  });

  test('a page taller than the space above the keyboard still brings the field into view', async ({ page }) => {
    await openCabinet(page, 'settings/transfer', 'admin');
    const field = page.locator('input[type="text"], input[type="tel"]').first();
    await expect(field).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { scrolls: number }).scrolls = 0;
      const own = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element, ...args) {
        (window as unknown as { scrolls: number }).scrolls++;
        return own.apply(this, args as []);
      };
    });
    await field.focus();
    await raiseKeyboard(page);
    await expect.poll(() => page.evaluate(() => (window as unknown as { scrolls: number }).scrolls)).toBeGreaterThan(0);
  });
});
