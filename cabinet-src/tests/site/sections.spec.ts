import { CONFIG, expect, openSite, test, width } from './fixtures';

/**
 * The sections of the main page: prices and venues from assets/config.js, the season's phone, the coaches, the
 * questions, the launch splash, reduced motion, colour contrast of text on plain backgrounds, and /#trial.
 */
const rub = (n: number) => `${n.toLocaleString('ru-RU').replace(/\s/g, ' ')} ₽`;

test('prices come from the config', async ({ page }) => {
  await openSite(page, '/');
  const p = CONFIG.prices;
  const expected: Record<string, string> = {
    'trial.amount': rub(p.trial.amount),
    'abon8.perSession': rub(p.abon8.perSession),
    'abon8.total': rub(p.abon8.total),
    'abon4.total': rub(p.abon4.total),
    'single.amount': rub(p.single.amount),
    'individual.from': rub(p.individual.from),
    'split.from': rub(p.split.from),
    racketPerHour: rub(p.racketPerHour),
    seasonDiscountPercent: `${p.seasonDiscountPercent}%`,
  };
  for (const [key, text] of Object.entries(expected)) {
    const els = page.locator(`[data-price="${key}"]`);
    expect(await els.count(), key).toBeGreaterThan(0);
    for (const t of await els.allTextContents()) expect(t, key).toBe(text);
  }
  await expect(page.locator('[data-price="abon8.sessions"]')).toHaveText(`${p.abon8.sessions} тренировок`);
  await expect(page.locator('[data-price="abon4.sessions"]')).toHaveText(`${p.abon4.sessions} тренировки`);
});

test('venues come from the config, each with a Yandex Maps link in a new tab', async ({ page }) => {
  await openSite(page, '/');
  const venues = page.locator('#bases-list .venue');
  await expect(venues).toHaveCount(CONFIG.bases.length);
  for (const [i, b] of CONFIG.bases.entries()) {
    const v = venues.nth(i);
    await expect(v.locator('h3')).toHaveText(b.short ?? b.title);
    expect((await v.locator('p').textContent())!.replace(/\u00a0/g, ' ')).toBe(b.address + (b.note ? b.note : ''));
    const a = v.locator('a');
    await expect(a).toHaveAttribute('href', `https://yandex.ru/maps/?text=${encodeURIComponent(`Москва, ${b.address}`)}`);
    await expect(a).toHaveAttribute('target', '_blank');
    await expect(a).toHaveAccessibleName(new RegExp(`${b.title}.*в\\sновой вкладке`));
  }
});

test('season: each row shows its screen on the phone', async ({ page }) => {
  await openSite(page, '/');
  if ((await width(page)) <= 960) await page.setViewportSize({ width: 1280, height: 800 });
  const rows = page.locator('[data-season] .srow');
  for (const i of [2, 4, 0]) {
    await rows.nth(i).click();
    const key = await rows.nth(i).getAttribute('data-screen');
    await expect(rows.nth(i)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator(`[data-season] .phone__screen img[data-key="${key}"]`)).toHaveClass(/is-active/);
    await expect(page.locator('[data-season] .phone__screen img.is-active')).toHaveCount(1);
    await expect(page.locator('[data-season] .srow[aria-pressed="true"]')).toHaveCount(1);
  }
});

test('coaches: with a mouse all four are on screen at every width; on touch they swipe', async ({ page, isMobile, hasTouch }) => {
  await openSite(page, '/');
  const coaches = page.locator('.coach');
  await expect(coaches).toHaveCount(4);
  if (isMobile || hasTouch) {
    const strip = page.locator('.coaches');
    await strip.scrollIntoViewIfNeeded();
    expect(await strip.evaluate((el) => getComputedStyle(el).overflowX)).toBe('auto');
    // A keyboard reaches it too (an iPad with one): while it is wider than the screen it takes the focus and the
    // arrows move it.
    if (await strip.evaluate((el) => el.scrollWidth > el.clientWidth + 1)) {
      await expect(strip).toHaveAttribute('tabindex', '0');
      await expect(strip).toHaveAccessibleName('Тренеры, листается');
      await strip.focus();
      await page.keyboard.press('ArrowRight');
      await expect.poll(() => strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    } else {
      await expect(strip).not.toHaveAttribute('tabindex');
    }
    await strip.evaluate((el) => el.scrollTo({ left: el.scrollWidth, behavior: 'instant' }));
    await expect(coaches.nth(3)).toBeInViewport({ ratio: 0.9 });
    await expect(coaches.nth(3)).toHaveClass(/is-in/);
    return;
  }
  // All four on screen: nothing to scroll, no extra stop for Tab.
  await expect(page.locator('.coaches')).not.toHaveAttribute('tabindex');
  for (const w of [1440, 1080, 1024, 961, 800, 500]) {
    await page.setViewportSize({ width: w, height: 900 });
    for (let i = 0; i < 4; i++) {
      const box = (await coaches.nth(i).boundingBox())!;
      expect(box.x, `${w}px, coach ${i + 1}`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${w}px, coach ${i + 1}`).toBeLessThanOrEqual(w);
    }
  }
});

test('questions open and close with a click and with the keyboard', async ({ page, isMobile }) => {
  await openSite(page, '/');
  const item = page.locator('#faq details').first();
  await item.locator('summary').click();
  await expect(item).toHaveAttribute('open', '');
  await expect(item.locator('.answer')).toBeVisible();
  await item.locator('summary').click();
  await expect(item).not.toHaveAttribute('open', '');
  if (!isMobile) {
    await item.locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(item).toHaveAttribute('open', '');
  }
});

test('/#trial on a narrow screen opens with the form right under the header', async ({ page }) => {
  if ((await page.viewportSize())!.width > 1000) await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#trial');
  await page.waitForFunction(() => document.readyState === 'complete');
  await expect.poll(() => page.evaluate(() => Math.round(document.getElementById('trial-form')!.getBoundingClientRect().top)), { timeout: 5000 }).toBeLessThan(120);
  expect(await page.evaluate(() => document.getElementById('trial-form')!.getBoundingClientRect().top)).toBeGreaterThan(60);
});

test('text on plain backgrounds meets 4.5:1 (3:1 for large text)', async ({ page }) => {
  // Reduced motion: every block is shown at once, so none is caught half-faded (colours are the same)
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const path of ['/', '/support/', '/privacy/', '/consent/', '/delete-account/', '/404.html']) {
    await openSite(page, path);
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 30)); }
      await new Promise((r) => setTimeout(r, 1200));
    });
    const low = await page.evaluate(() => {
      // rgb()/rgba(), or color(srgb …) in 0–1 that color-mix() computes to
      const parse = (c: string) => { const k = c.startsWith('color(') ? 255 : 1; const p = c.replace(/^color\(srgb/, '').match(/[\d.]+/g)!.map(Number); return { r: p[0] * k, g: p[1] * k, b: p[2] * k, a: p[3] ?? 1 }; };
      type C = ReturnType<typeof parse>;
      const lum = (c: C) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const over = (t: C, b: C): C => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
      // Background under an element, or null when a photo or a gradient is behind it (judged by eye instead)
      const bgOf = (el: Element) => {
        const layers: C[] = [];
        for (let n: Element | null = el; n; n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (cs.backgroundImage !== 'none' || n.querySelector(':scope > picture, :scope > img, :scope > [class$="__img"]')) return null;
          const c = parse(cs.backgroundColor);
          if (c.a > 0) { layers.push(c); if (c.a >= 1) break; }
        }
        return layers.reduceRight<C>((acc, c) => over(c, acc), { r: 8, g: 8, b: 8, a: 1 });
      };
      const out: string[] = [];
      const seen = new Set<Element>();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const el = walker.currentNode.parentElement!;
        if (!walker.currentNode.textContent!.trim() || seen.has(el)) continue;
        seen.add(el);
        if (el.closest('[aria-hidden="true"], .sr-only, .splash, script, style, noscript, [hidden], .skip, .menu, .coaches')) continue;
        const cs = getComputedStyle(el);
        if (!el.getClientRects().length || cs.visibility === 'hidden') continue;
        const bg = bgOf(el);
        if (!bg) continue;
        let opacity = 1;
        for (let n: Element | null = el; n; n = n.parentElement) opacity *= +getComputedStyle(n).opacity;
        const fg = parse(cs.color);
        const text = over({ ...fg, a: fg.a * opacity }, bg);
        const [hi, lo] = [lum(text), lum(bg)].sort((a, b) => b - a);
        const ratio = (hi + 0.05) / (lo + 0.05);
        const size = parseFloat(cs.fontSize);
        const need = size >= 24 || (+cs.fontWeight >= 700 && size >= 18.66) ? 3 : 4.5;
        if (ratio < need) out.push(`${ratio.toFixed(2)}:1 ${el.tagName.toLowerCase()}.${el.className} «${walker.currentNode.textContent!.trim().slice(0, 30)}»`);
      }
      return out;
    });
    expect(low, path).toEqual([]);
  }
});

test('launch splash: shows once per tab session, fades out and lets the first screen in', async ({ page, browserName }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  const warnings: string[] = [];
  // «cross-world-for-csp» comes from Playwright itself: its checks run in an isolated world, and the first style
  // lookup there starts the splash pictures' requests, which then do not match the page's own preload
  page.on('console', (m) => { if (m.type() === 'warning' && /preload/i.test(m.text()) && /launch-/.test(m.text()) && !/cross-world/.test(m.text())) warnings.push(m.text()); });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page.locator('#splash')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/splash-on/);
  // While leaving it fades (Firefox used to keep it opaque and drop it at once)
  await page.waitForFunction(() => document.getElementById('splash')?.classList.contains('is-leaving'), null, { timeout: 6000 });
  await expect.poll(() => page.evaluate(() => { const s = document.getElementById('splash'); return s ? +getComputedStyle(s).opacity : 0; }), { timeout: 2000 }).toBeLessThan(0.9);
  await expect(page.locator('#splash')).toHaveCount(0, { timeout: 3000 });
  await expect(page.locator('.hero .reveal').first()).toHaveCSS('opacity', '1');
  // Back on the page within the same tab: no splash, and its pictures are not preloaded for nothing
  await page.goto('/support/');
  await page.goto('/');
  await page.waitForFunction(() => document.readyState === 'complete');
  await expect(page.locator('#splash')).toHaveCount(0);
  expect(await page.locator('link[rel="preload"][href*="launch-"]').count()).toBe(0);
  await page.waitForTimeout(browserName === 'chromium' ? 3500 : 0); // Chrome reports unused preloads ~3 s after load
  expect(warnings).toEqual([]);
});

test('reduced motion: everything is shown at once, the marquee stands still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSite(page, '/');
  const hidden = await page.evaluate(() => [...document.querySelectorAll('.reveal, .fade, .line-reveal, .img-reveal')].filter((el) => !el.closest('.hero') && !el.classList.contains('is-in')).length);
  expect(hidden).toBe(0);
  await page.locator('.marquee').scrollIntoViewIfNeeded();
  const track = page.locator('.marquee__track');
  const at = () => track.evaluate((el) => Math.round(el.getBoundingClientRect().x));
  await page.waitForTimeout(100);
  const first = await at();
  await page.waitForTimeout(400);
  expect(await at()).toBe(first);
});
