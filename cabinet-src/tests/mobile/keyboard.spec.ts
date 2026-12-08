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

  /**
   * Seen in the iOS Simulator (an iPhone SE, iOS 26.5): Safari keeps the fixed tab bar over the keyboard, and it lay
   * over a request's «Отклонить» and «Сделано» while the reply was typed. With the keyboard up the tab bar goes.
   */
  test('the tab bar goes while the keyboard is up, and comes back after', async ({ page }) => {
    await openCabinet(page, 'players/frequency/fq-1', 'admin');
    const field = page.getByRole('textbox', { name: /Необязательно/ });
    const bar = page.locator('.tabbar');
    await expect(field).toBeVisible();
    await expect(bar).toBeVisible();
    await field.focus();
    await raiseKeyboard(page);
    await expect(bar).toBeHidden();
    await expect(page.getByRole('link', { name: /^Игроки/ })).toHaveCount(0);
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => window.innerHeight });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('html')).not.toHaveClass(/has-keyboard/);
    await expect(bar).toBeVisible();
  });

  /**
   * Seen on an iPad Pro 11 in Safari: the conversation jumped up past the keyboard and dropped back onto it a third of
   * a second later. The page rose at once by a phone's share of the screen, and an iPad's keyboard takes less.
   */
  test('never past the keyboard: first a measure (or a phone’s known share), then exactly what was measured', async ({ page }) => {
    await openCabinet(page, 'chat/support');
    const field = page.locator('.composer textarea');
    // The page's height as the cabinet lays it out: unset, or the whole window, while no keyboard is up.
    const app = () =>
      page.evaluate(() => {
        const height = document.documentElement.style.getPropertyValue('--app-h');
        return height === '' || height === `${window.innerHeight}px` ? 'resting' : height;
      });
    const resting = 'resting';
    expect(await app()).toBe(resting);
    const upright = await page.evaluate(() => matchMedia('(orientation: portrait) and (width < 600px)').matches);
    await field.tap();
    if (!upright) {
      // No keyboard measured here yet: nothing is guessed, the page waits for the keyboard's own height.
      await page.waitForTimeout(200);
      expect(await app(), 'a guessed height before any measure').toBe(resting);
    }
    const measured = await raiseKeyboard(page);
    // The keyboard goes down.
    await page.evaluate(() => {
      (document.activeElement as HTMLElement).blur();
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => window.innerHeight });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('html')).not.toHaveClass(/has-keyboard/);
    await expect.poll(app).toBe(resting);
    await page.waitForTimeout(800);
    // Again: before the keyboard says anything, the page already stands exactly above it.
    await field.tap();
    await expect.poll(app, { timeout: 300 }).toBe(`${measured}px`);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tennis-keyboard') ?? '{}')[String(innerWidth)])).toBe(330);
  });
});

test.describe('an iPad on its side: a conversation over the keyboard', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones and tablets');
  test.beforeEach(async ({ page }) => page.setViewportSize({ width: 1194, height: 834 }));

  /**
   * Seen on an iPad Pro 11 on its side in Safari (7 Dec 2026, recorded frame by frame): the composer crept up some
   * 100 pt over two and a half seconds after the keyboard was up. The keyboard height kept from before was 80 pt short
   * and held on for 0.7 s after the keyboard's own measure had come, the field under the keyboard; and the side column,
   * as tall as the screen, held the page that tall, so iOS and the page scrolled it slowly to the composer.
   */
  test('a kept keyboard height that is off gives way to the measure at once', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tennis-keyboard', JSON.stringify({ [String(innerWidth)]: 250 })));
    await openCabinet(page, 'chat/support');
    const field = page.locator('.composer textarea');
    await field.tap();
    const app = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-h'));
    await expect.poll(app, { timeout: 300 }).toBe(`${834 - 250}px`);
    const measured = await page.evaluate(() => {
      const h = window.innerHeight - 330;
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => h });
      window.visualViewport!.dispatchEvent(new Event('resize'));
      return h;
    });
    // Within a frame or two, not when the guess runs out 0.7 s after the tap.
    await expect.poll(app, { timeout: 150, intervals: [16] }).toBe(`${measured}px`);
  });

  test('the page is no taller than the space above the keyboard, and is not scrolled', async ({ page }) => {
    await openCabinet(page, 'chat/support');
    const field = page.locator('.composer textarea');
    await expect(page.locator('.sidebar')).toBeVisible();
    await field.tap();
    const above = await raiseKeyboard(page);
    await page.waitForTimeout(400);
    const state = await page.evaluate(() => ({ body: document.body.scrollHeight, scrolled: window.scrollY, field: document.querySelector('.composer textarea')!.getBoundingClientRect().bottom }));
    expect(state.body, 'the page stands taller than the space above the keyboard').toBeLessThanOrEqual(above + 1);
    expect(state.scrolled).toBe(0);
    expect(state.field).toBeLessThanOrEqual(above);
  });
});

test.describe('an installed conversation on iPad', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones and tablets');

  test('the installed chat recovers the window height when the hardware keyboard bar is gone', async ({ page }) => {
    await page.setViewportSize({ width: 834, height: 1210 });
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
    await openCabinet(page, 'chat/support');
    const composer = page.locator('.composer textarea');
    await expect(composer).toBeVisible();
    const measure = (viewport: number, frame: number) => page.evaluate(({ viewport, frame }) => {
      Object.defineProperties(window, {
        innerHeight: { configurable: true, value: viewport },
        outerHeight: { configurable: true, value: frame },
        outerWidth: { configurable: true, value: window.innerWidth },
      });
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, value: viewport });
      (viewport === frame ? window : window.visualViewport!).dispatchEvent(new Event('resize'));
    }, { viewport, frame });
    const app = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-h'));

    await composer.focus();
    await measure(1178, 1210);
    await expect.poll(app).toBe('1178px');
    await composer.blur();
    await expect.poll(app).toBe('1210px');

    // A real window resize updates the frame as well.
    await measure(1178, 1178);
    await expect.poll(app).toBe('1178px');
  });
});

test.describe('a field taken without a finger', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones and tablets');

  /**
   * The cabinet guesses the keyboard for a field a finger has just taken, before iOS reports it, so the form rises
   * with the keyboard. A field focused by the page itself — the club's second-step code at launch, a code screen
   * after a reload — brings no keyboard up on iOS. The moment of the last tap started at 0, the page's own first
   * moment, so any field taken in the first 600 ms after load counted as tapped: the form jumped up over a keyboard
   * that never came and dropped back 0.7 s later, and the page noted «no soft keyboard here» and stopped rising with
   * the real one for the rest of the session (7 Dec 2026, R2-23; found as a click that missed the chat's send button
   * in the middle of that jump).
   */
  test('right after the page opens, it does not rise for a keyboard', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { seen: string[] }).seen = seen;
      new MutationObserver((_, observer) => {
        const field = document.querySelector<HTMLTextAreaElement>('.composer textarea');
        if (!field) return;
        observer.disconnect();
        field.focus();
        const start = performance.now();
        const watch = () => {
          const html = document.documentElement;
          const height = html.style.getPropertyValue('--app-h');
          if (html.classList.contains('has-keyboard') || (height && height !== `${window.innerHeight}px`)) seen.push(height);
          if (performance.now() - start < 1000) requestAnimationFrame(watch);
        };
        watch();
        (window as unknown as { focusedAt: number }).focusedAt = start;
      }).observe(document, { childList: true, subtree: true });
    });
    await openCabinet(page, 'chat/support');
    await expect(page.locator('.composer textarea')).toBeFocused();
    expect(await page.evaluate(() => (window as unknown as { focusedAt: number }).focusedAt), 'focused within the first 600 ms').toBeLessThan(600);
    await page.waitForTimeout(1100);
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen), 'frames laid out for a keyboard').toEqual([]);
    expect(await page.evaluate(() => sessionStorage.getItem('tennis-no-soft-keyboard'))).toBeNull();
  });

  test('the club’s second step opened at launch: its code field is focused, the card stays where it is', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { seen: string[] }).seen = seen;
      const watch = () => {
        const html = document.documentElement;
        if (html.classList.contains('has-keyboard')) seen.push(html.style.getPropertyValue('--app-h'));
        if (performance.now() < 2000) requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    });
    await openCabinet(page, '', 'admin-code');
    await expect(page.locator('#second-step-code')).toBeFocused();
    await page.waitForFunction(() => performance.now() > 2000);
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen), 'frames laid out for a keyboard').toEqual([]);
    expect(await page.evaluate(() => sessionStorage.getItem('tennis-no-soft-keyboard'))).toBeNull();
  });

  /**
   * R2-28, found on an iPhone 17 Pro Max in Safari (ios/QA/Web in the app's repository): the code field the screen
   * focused itself holds the focus with no keyboard; the finger on it brings the keyboard up with no focus event, iOS
   * scrolls the whole page and shrinks `innerHeight` with the keyboard, and the card stayed at the bottom, the field
   * under Safari's bar over the keyboard. The tap now takes the field again, as on any other field.
   */
  test('the club’s code field focused by the page: the finger on it raises the card with the keyboard', async ({ page }) => {
    await openCabinet(page, '', 'admin-letter');
    const field = page.locator('#second-step-code');
    await expect(field).toBeFocused();
    await page.waitForFunction(() => performance.now() > 1000);
    const card = page.locator('.auth__content');
    const before = (await card.boundingBox())!.y;
    await field.tap();
    // Before iOS reports the keyboard at all: the card sets off with it, as for any field the finger takes.
    await expect(page.locator('html')).toHaveClass(/has-keyboard/, { timeout: 300 });
    await expect(field).toBeFocused();
    await raiseKeyboard(page);
    // Up from where it stood (on a short screen it already stood near the top), the field above the keyboard.
    await expect.poll(async () => (await card.boundingBox())!.y).toBeLessThan(before);
    // Where the card comes to rest: it is carried up by a transform, as the keyboard itself moves.
    const visible = await page.evaluate(() => window.visualViewport!.height);
    await expect
      .poll(async () => {
        const box = (await field.boundingBox())!;
        return box.y + box.height;
      }, { message: 'the code field above the keyboard' })
      .toBeLessThanOrEqual(visible);
  });
});

test.describe('from field to field with the keyboard up', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones and tablets');

  test('the finger on the password, after the address: left to iOS, so the keyboard stays up', async ({ page }) => {
    await openCabinet(page, '', 'signin');
    const email = page.getByPlaceholder('Электронная почта');
    const password = page.getByPlaceholder('Пароль', { exact: true });
    await page.waitForFunction(() => performance.now() > 1000);
    await email.tap();
    await expect(email).toBeFocused();
    await raiseKeyboard(page);
    // Listened to after the cabinet's own handler: whether the cabinet took this tap for itself. Taken, it moved the
    // focus from a script, and iOS put the keyboard away and did not bring it back (a real iPad and iPhone in Safari).
    await page.evaluate(() => {
      window.addEventListener('touchend', (event) => ((window as unknown as { taken?: boolean }).taken = event.defaultPrevented));
    });
    await password.tap();
    await expect(password).toBeFocused();
    expect(await page.evaluate(() => (window as unknown as { taken?: boolean }).taken)).toBe(false);
  });
});

test.describe('a keyboard put away with its own key, the field still held', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones and tablets');

  // An iPad's keyboard has a key that puts it away and leaves the field held. The finger on the field again brings
  // the keyboard back with no focus event, and iOS scrolls the page to the field and cuts `innerHeight` down with the
  // keyboard: measured against that, no keyboard showed, the page stayed scrolled 340 pt and the field hung in the
  // middle of the screen, the chat's head off the top (a real iPad upright, 7 Dec 2026). What iOS reports is replayed.
  test('the keyboard back on the held field is seen, and the page put back at the top', async ({ page }) => {
    await openCabinet(page, 'chat/support');
    const field = page.locator('.composer textarea');
    await page.waitForFunction(() => performance.now() > 1000);
    await field.tap();
    await expect(field).toBeFocused();
    await raiseKeyboard(page);
    const full = await page.evaluate(() => window.innerHeight);
    await page.evaluate(() => {
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => window.innerHeight });
      window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('html')).not.toHaveClass(/has-keyboard/);
    await expect(field).toBeFocused();
    // The keyboard back: iOS cuts the window down with it and scrolls the page by as much.
    const above = await page.evaluate(() => {
      const h = window.innerHeight - 340;
      const w = window as unknown as { scrolledTo?: [number, number] };
      Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => h });
      Object.defineProperty(window.visualViewport!, 'height', { configurable: true, get: () => h });
      Object.defineProperty(window, 'scrollY', { configurable: true, get: () => (w.scrolledTo ? w.scrolledTo[1] : 340) });
      window.scrollTo = ((x: number, y: number) => (w.scrolledTo = [x, y])) as typeof window.scrollTo;
      window.visualViewport!.dispatchEvent(new Event('resize'));
      return h;
    });
    expect(above).toBeLessThan(full);
    await expect(page.locator('html')).toHaveClass(/has-keyboard/);
    await expect.poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--app-h'))).toBe(`${above}px`);
    // Put back at the top: the chat's head on the screen, the field on the keyboard.
    await expect.poll(() => page.evaluate(() => (window as unknown as { scrolledTo?: [number, number] }).scrolledTo)).toEqual([0, 0]);
  });
});

test.describe('a sheet with fields over the keyboard', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones and tablets');

  // A real iPhone (7 Dec 2026): the sheet «Новый корт» stayed pinned to the whole screen as the keyboard came up for
  // its name, its address under Safari's bar over the keys and «Сохранить» under the keys; a tap on the address landed
  // on Safari's bar and the address went into the name. With the keyboard up the sheet stands in the part still seen.
  test('the court’s sheet: every field and «Сохранить» above the keyboard', async ({ page }) => {
    await openCabinet(page, 'settings/groups', 'admin');
    await page.getByRole('button', { name: 'Новый корт' }).click();
    const sheet = page.getByRole('dialog');
    const name = sheet.getByPlaceholder(/VITASPORT/);
    await name.tap();
    await expect(name).toBeFocused();
    const above = await raiseKeyboard(page);
    for (const part of [sheet.getByPlaceholder('Улица, дом'), sheet.getByRole('button', { name: 'Сохранить' }), name]) {
      await expect.poll(async () => (await part.boundingBox())!.y + (await part.boundingBox())!.height, 'under the keyboard').toBeLessThanOrEqual(above);
      expect((await part.boundingBox())!.y).toBeGreaterThanOrEqual(0);
    }
  });
});
