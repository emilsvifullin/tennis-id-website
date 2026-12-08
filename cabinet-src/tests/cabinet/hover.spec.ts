import type { Locator, Page } from '@playwright/test';
import { expect, openCabinet, test } from './fixtures';

/**
 * What lifts or slides under the mouse must not shake under a mouse that rests on its edge: moved off the pointer by
 * its own hover, it lost the hover, came back, got it again — over and over, for as long as the mouse stayed. Found
 * by the walk through every action: «Отправить запрос» under the pointer that had just pressed «Отменить запрос».
 */

test.describe('a hovered element under a mouse resting on its edge', () => {
  test.skip(({ isMobile }) => isMobile, 'no mouse on a phone or a tablet');

  /** The pointer on the edge the element moves away from, then the hover watched for a second and a half. */
  async function restOnEdge(page: Page, target: Locator, edge: 'bottom' | 'left') {
    await target.scrollIntoViewIfNeeded();
    // The screen comes in with a motion: the edge is measured where it stays, ten frames in a row in one place.
    await target.evaluate(
      (el) =>
        new Promise<void>((done) => {
          let last = '';
          let same = 0;
          const look = () => {
            const r = el.getBoundingClientRect();
            const now = `${r.x},${r.y},${r.width},${r.height}`;
            same = now === last ? same + 1 : 0;
            last = now;
            if (same >= 10) done();
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        }),
    );
    const box = (await target.boundingBox())!;
    const x = edge === 'left' ? box.x + 0.5 : box.x + box.width / 2;
    const y = edge === 'bottom' ? box.y + box.height - 0.5 : box.y + box.height / 2;
    await page.mouse.move(x, y);
    const changes = await target.evaluate(
      (el) =>
        new Promise<number>((done) => {
          let last = el.matches(':hover');
          let changed = 0;
          const start = performance.now();
          const look = () => {
            const now = el.matches(':hover');
            if (now !== last) changed += 1;
            last = now;
            if (performance.now() - start < 1500) requestAnimationFrame(look);
            else done(changed + (now ? 0 : 100));
          };
          requestAnimationFrame(look);
        }),
    );
    // No change, and still hovered at the end (100 more if not).
    expect(changes, 'the hover came and went under a still mouse').toBe(0);
  }

  test('the clay button', async ({ page }) => {
    await openCabinet(page, 'membership');
    await restOnEdge(page, page.getByRole('button', { name: 'Продлить' }), 'bottom');
  });

  test('a training of the club’s schedule', async ({ page }) => {
    await openCabinet(page, 'schedule', 'admin');
    await restOnEdge(page, page.locator('button.admin-session').first(), 'bottom');
  });

  test('a tile of the players’ figures', async ({ page }) => {
    await openCabinet(page, 'players', 'admin');
    await restOnEdge(page, page.locator('.stat-tile').first(), 'bottom');
  });

  test('a section in the side column', async ({ page }) => {
    await openCabinet(page, 'schedule', 'admin');
    await restOnEdge(page, page.locator('.sidebar nav a:not([aria-current="page"])').first(), 'left');
  });
});
