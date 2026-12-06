import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, openCabinet, test } from '../cabinet/fixtures';

/**
 * A finger, not a pointer: what a phone or a tablet does differently. Fields of less than 16 px make iOS zoom the page
 * in when one is tapped (and leave it zoomed); `:hover` sticks to whatever a finger tapped last; controls smaller
 * than a fingertip are missed.
 */

const SCREENS: [string, string | undefined][] = [
  ...['schedule', 'membership', 'chat', 'chat/support', 'settings'].map((route): [string, undefined] => [route, undefined]),
  ...['schedule', 'players', 'players/all', 'players/trials/tr1', 'chats', 'chats/564bf2e0-9a03-4e80-ad22-000000000001', 'settings', 'settings/groups', 'settings/transfer'].map(
    (route): [string, string] => [route, 'admin'],
  ),
  ['', 'signin'],
];

test.describe('fingers', () => {
  test.skip(({ isMobile }) => !isMobile, 'phones and tablets');

  for (const [route, demo] of SCREENS) {
    test(`${demo ?? 'player'} ${route || 'sign-in'}: fields do not zoom the page, controls are big enough to tap`, async ({ page }) => {
      await openCabinet(page, route, demo);
      await expect(page.locator('h1, h2').first()).toBeVisible();
      await page.waitForTimeout(400);
      const found = await page.evaluate(() => {
        const shown = (el: Element) => {
          const r = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && !el.closest('[inert], [aria-hidden="true"]');
        };
        const name = (el: Element) => `${el.tagName.toLowerCase()}.${String(el.getAttribute('class') ?? '').split(' ')[0]} «${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}»`;
        const small = [...document.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, select')]
          .filter(shown)
          .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
          .map((el) => `${name(el)} ${getComputedStyle(el).fontSize}`);
        // The target a finger gets: the control's own box, or its label's when the control is inside one.
        const tiny = [...document.querySelectorAll('button, a[href], [role="switch"], [role="tab"], input[type="checkbox"], input[type="radio"], summary')]
          .filter(shown)
          // Not for a finger at all: visually hidden for a screen reader (a message's actions are a long press on a
          // phone), or not taking taps right now (the send button before there is anything to send).
          .filter((el) => !el.closest('.sr-only') && getComputedStyle(el).pointerEvents !== 'none' && !(el.getBoundingClientRect().width <= 1 && el.getBoundingClientRect().height <= 1))
          .map((el) => {
            const box = (el.closest('label') ?? el).getBoundingClientRect();
            return { el, w: Math.round(box.width), h: Math.round(box.height) };
          })
          .filter(({ w, h }) => w < 24 || h < 24)
          .map(({ el, w, h }) => `${name(el)} ${w}×${h}`);
        return { small, tiny };
      });
      expect(found.small, 'fields under 16 px zoom the page in on iOS').toEqual([]);
      // WCAG 2.5.8: at least 24 × 24 CSS px.
      expect(found.tiny, 'controls under 24 × 24 px').toEqual([]);
    });
  }
});

test('hover is only for a pointer: no `:hover` rule outside `@media (hover: hover)`', () => {
  const dir = resolve(import.meta.dirname, '../../src/styles');
  const loose: string[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.css'))) {
    const css = readFileSync(resolve(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const stack: string[] = [];
    let text = '';
    for (const ch of css) {
      if (ch === '{') {
        const head = text.trim();
        if (head.includes(':hover') && !stack.some((outer) => /hover:\s*hover/.test(outer))) loose.push(`${file}: ${head}`);
        stack.push(head);
        text = '';
      } else if (ch === '}') {
        stack.pop();
        text = '';
      } else if (ch === ';') text = '';
      else text += ch;
    }
  }
  expect(loose).toEqual([]);
});

test('a phone on its side: the page clears the Dynamic Island and the rounded corners', () => {
  // Playwright has no safe areas to emulate (`env()` is 0 there): checked in the iOS Simulator, iPhone 17 Pro Max in
  // landscape, where the sidebar's links were under the Dynamic Island; here only that the rule stays.
  const css = readFileSync(resolve(import.meta.dirname, '../../src/styles/base.css'), 'utf8');
  expect(css).toMatch(/#app, \.overlay, \.paypage \{ padding-inline: env\(safe-area-inset-left, 0px\) env\(safe-area-inset-right, 0px\); \}/);
});
