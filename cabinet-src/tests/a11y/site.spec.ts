import { PAGES, expect, openSite, test } from '../site/fixtures';
import { scan } from './scan';

/** axe-core over every page of the site (see scan.ts). */
for (const path of PAGES) {
  test(`site ${path}`, async ({ page }) => {
    await openSite(page, path);
    expect(await scan(page)).toEqual([]);
  });

  // With «Reduce motion» every block is shown at once, those below the fold too: the whole page is measured.
  test(`site ${path}, reduced motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openSite(page, path);
    expect(await scan(page)).toEqual([]);
  });
}
