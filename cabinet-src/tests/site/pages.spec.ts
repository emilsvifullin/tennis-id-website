import { CONFIG, PAGES, expect, openSite, test } from './fixtures';

/**
 * Every page of the site at every width from 320 to 2560 px: it loads without errors and failed requests, nothing
 * sticks out sideways, the header fits, every revealed block appears once scrolled to, and the pictures load.
 */
const DESKTOP_WIDTHS = [320, 344, 360, 375, 390, 414, 480, 568, 600, 667, 768, 834, 961, 1000, 1001, 1024, 1080, 1180, 1280, 1366, 1440, 1680, 1920, 2560];

async function scrollThrough(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    const step = Math.max(200, Math.round(innerHeight * 0.6));
    for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
      window.scrollTo({ top: y, behavior: 'instant' });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 300));
  });
}

/** What is wrong with the layout at this width, as a list of readable lines (empty when all is well). */
async function layoutProblems(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    const de = document.documentElement;
    const vw = de.clientWidth;
    if (de.scrollWidth > vw) out.push(`page scrolls sideways: ${de.scrollWidth} > ${vw}`);
    // The header's own controls stay inside the side margins
    const bar = document.querySelector('.nav__bar') as HTMLElement | null;
    if (bar) {
      const pad = parseFloat(getComputedStyle(bar).paddingRight);
      for (const el of bar.querySelectorAll<HTMLElement>('.brand, .nav__right > *')) {
        const r = el.getBoundingClientRect();
        if (r.width && (r.right > vw - pad + 0.5 || r.left < 0)) out.push(`header: ${el.className} at ${Math.round(r.left)}–${Math.round(r.right)} of ${vw}`);
      }
      const brand = bar.querySelector('.brand')!.getBoundingClientRect();
      const right = bar.querySelector('.nav__right')!.getBoundingClientRect();
      if (brand.right > right.left) out.push('header: wordmark and buttons overlap');
    }
    // Elements outside the viewport that nothing clips (the marquee, the open menu and the coaches' strip are meant to)
    for (const el of document.querySelectorAll<HTMLElement>('main *, footer *')) {
      if (el.closest('.marquee, .coaches, [aria-hidden="true"], .sr-only')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || (r.right <= vw + 1 && r.left >= -1)) continue;
      let clipped = false;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        if (/hidden|clip|auto|scroll/.test(getComputedStyle(a).overflowX)) { const ar = a.getBoundingClientRect(); if (ar.right <= vw + 1 && ar.left >= -1) { clipped = true; break; } }
      }
      if (!clipped) out.push(`outside the viewport: ${el.tagName.toLowerCase()}.${el.className} ${Math.round(r.left)}–${Math.round(r.right)}`);
    }
    // Every block that appears on scroll did (the coaches' strip reveals its cards as they are swiped in)
    for (const el of document.querySelectorAll<HTMLElement>('.reveal, .fade, .line-reveal, .img-reveal')) {
      if (el.closest('.hero') || getComputedStyle(el).display === 'none') continue;
      const strip = el.closest('.coaches');
      if (strip && getComputedStyle(strip).overflowX !== 'visible') continue;
      if (!el.classList.contains('is-in')) out.push(`never appeared: ${el.className} «${el.textContent!.trim().slice(0, 30)}»`);
    }
    for (const img of document.images) if (img.complete && img.naturalWidth === 0) out.push(`broken image: ${img.currentSrc || img.src}`);
    return out.slice(0, 12);
  });
}

for (const path of PAGES) {
  test(`${path}: loads cleanly and fits every width`, async ({ page, isMobile }, testInfo) => {
    test.setTimeout(240_000);
    const failed: string[] = [];
    page.on('response', (r) => { if (r.status() >= 400 && !(path === '/404.html' && r.url().endsWith('/404.html'))) failed.push(`${r.status()} ${r.url()}`); });
    page.on('requestfailed', (r) => failed.push(`failed ${r.url()} ${r.failure()?.errorText}`));
    await openSite(page, path);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');

    const size = page.viewportSize()!;
    // Desktop projects sweep every width; phones and tablets check their own screen upright and turned
    const sizes = isMobile || testInfo.project.name === 'ipad'
      ? [size, { width: size.height, height: size.width }]
      : DESKTOP_WIDTHS.map((w) => ({ width: w, height: w < 800 ? 800 : 900 }));
    const problems: string[] = [];
    for (const s of sizes) {
      await page.setViewportSize(s);
      await scrollThrough(page);
      for (const p of await layoutProblems(page)) problems.push(`${s.width}×${s.height}: ${p}`);
    }
    expect(problems).toEqual([]);
    expect(failed).toEqual([]);
  });
}

test('meta: title, description, canonical, Open Graph and icons on every page', async ({ page, request }) => {
  for (const path of PAGES) {
    await page.goto(path);
    const meta = await page.evaluate(() => {
      const m = (sel: string) => document.querySelector(sel)?.getAttribute('content') ?? document.querySelector(sel)?.getAttribute('href') ?? null;
      return {
        title: document.title,
        description: m('meta[name="description"]'),
        canonical: m('link[rel="canonical"]'),
        robots: m('meta[name="robots"]'),
        ogTitle: m('meta[property="og:title"]'),
        ogImage: m('meta[property="og:image"]'),
        viewport: m('meta[name="viewport"]'),
        icon: m('link[rel="icon"]'),
        touch: m('link[rel="apple-touch-icon"]'),
        themeColor: m('meta[name="theme-color"]'),
      };
    });
    expect(meta.title, path).toMatch(/Tennis\sID/);
    expect(meta.title, `${path}: entity left as text`).not.toMatch(/&nbsp;|&[a-z]+;/);
    expect(meta.description?.length ?? 0, path).toBeGreaterThan(40);
    expect(meta.ogTitle, path).toBeTruthy();
    expect(meta.ogImage, path).toBe('https://tennis-id.ru/assets/og.jpg');
    expect(meta.viewport, path).toContain('width=device-width');
    expect(meta.themeColor, path).toBe('#080808');
    if (path === '/404.html') {
      expect(meta.robots).toBe('noindex');
    } else {
      expect(meta.canonical, path).toBe(`https://tennis-id.ru${path}`);
    }
    for (const href of [meta.icon, meta.touch]) {
      const url = new URL(href!, page.url()).pathname;
      expect((await request.get(url)).status(), `${path}: ${url}`).toBe(200);
    }
  }
  expect((await request.get('/assets/og.jpg')).headers()['content-type']).toBe('image/jpeg');
});

test('schema.org: the club and its venues match the config', async ({ page }) => {
  await page.goto('/');
  const graph = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() ?? '{}')['@graph'];
  const org = graph.find((n: any) => n['@type'] === 'SportsOrganization');
  expect(org.telephone.replace(/\D/g, '')).toBe(CONFIG.contacts.phone.replace(/\D/g, ''));
  expect(org.email).toBe(CONFIG.contacts.email);
  const venues = graph.filter((n: any) => n['@type'] === 'SportsActivityLocation').map((n: any) => n.address.streetAddress);
  expect(venues).toEqual(CONFIG.bases.map((b) => b.address));
});

test('robots.txt and sitemap.xml list every public page, and each of them answers', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toMatch(/^User-agent: \*/m);
  expect(robots).toContain('Sitemap: https://tennis-id.ru/sitemap.xml');
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const locs = [...sitemap.matchAll(/<loc>https:\/\/tennis-id\.ru(\/[^<]*)<\/loc>/g)].map((m) => m[1]).sort();
  expect(locs).toEqual(PAGES.filter((p) => p !== '/404.html').slice().sort());
  for (const p of locs) expect((await request.get(p)).status(), p).toBe(200);
  for (const m of sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) expect(m[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('internal links of every page lead to existing pages and sections', async ({ page, request }) => {
  const checked = new Set<string>();
  for (const path of PAGES) {
    await page.goto(path);
    const hrefs = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => (a as HTMLAnchorElement).href).filter((h) => h.startsWith(location.origin)));
    for (const href of hrefs) {
      const url = new URL(href);
      if (url.pathname.startsWith('/cabinet/')) continue; // the cabinet is audited on its own
      if (!checked.has(url.pathname)) {
        checked.add(url.pathname);
        expect((await request.get(url.pathname)).status(), `${path} → ${url.pathname}`).toBe(200);
      }
      if (url.hash && url.pathname === '/') {
        const id = url.hash.slice(1);
        expect(await request.get('/').then((r) => r.text()).then((t) => t.includes(`id="${id}"`)), `${path} → ${url.hash}`).toBe(true);
      }
    }
  }
});

test('external links open in a new tab without access to this page', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    const bad = await page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')].filter((a) => !/noopener/.test(a.rel)).map((a) => a.href));
    expect(bad, path).toEqual([]);
  }
});

test('inner pages repeat the header, menu and footer of the main page (scripts/build-pages.py keeps them in step)', async ({ page }) => {
  const shell = async (path: string) => {
    await page.goto(path);
    return page.evaluate(() => {
      const norm = (el: Element | null) => (el ? el.cloneNode(true) as Element : null);
      const parts = [norm(document.querySelector('#nav')), norm(document.querySelector('footer'))];
      return parts.map((el) => {
        if (!el) return '';
        el.querySelectorAll('[href]').forEach((a) => a.setAttribute('href', new URL(a.getAttribute('href')!, location.href).pathname.replace(/\/$/, '') + new URL(a.getAttribute('href')!, location.href).hash));
        el.querySelectorAll('[aria-current], .footer__word').forEach((a) => (a.classList.contains('footer__word') ? a.remove() : a.removeAttribute('aria-current')));
        el.querySelectorAll('[style]').forEach((a) => a.removeAttribute('style'));
        el.classList.remove('is-scrolled');
        el.removeAttribute('id');
        return el.outerHTML.replace(/\s+/g, ' ');
      });
    });
  };
  const main = await shell('/');
  for (const path of PAGES.filter((p) => p !== '/')) expect(await shell(path), path).toEqual(main);
  // Signed-in labels work on the inner pages too
  await page.evaluate(() => localStorage.setItem('tennis-id-auth', '{}'));
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator('html'), path).toHaveClass(/signed-in/);
  }
});
