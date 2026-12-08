import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../cabinet/fixtures';

/** The walker shared by the walk through every screen (walkthrough.spec.ts) and the walk through every action (actions.spec.ts). */

export class Walk {
  private errors: string[] = [];
  private count = 0;

  constructor(
    private page: Page,
    private info: TestInfo,
  ) {
    page.on('pageerror', (error) => this.errors.push(String(error)));
    page.on('console', (message) => {
      if (message.type() === 'error') this.errors.push(message.text());
    });
  }

  /** One step: what the finger does, then what has to be on the screen after it. */
  async step(name: string, act: () => Promise<unknown>, then: () => Promise<unknown>) {
    await test.step(name, async () => {
      // What moves on the page by itself, not under the finger: a list that pushes down what was read when its
      // data comes, a picture that takes its place late. Chromium names these (`layout-shift`); a shift within half a
      // second of a tap or a key is the person's own and is not counted.
      await this.page.evaluate(() => {
        const w = window as unknown as { __shifts?: { value: number; nodes: string[] }[] };
        if (w.__shifts || !PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) return;
        w.__shifts = [];
        const name = (el: Node | null) =>
          el instanceof Element ? `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''} «${(el.textContent ?? '').trim().slice(0, 40)}»` : '?';
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node: Node | null }[] }[]) {
            if (!e.hadRecentInput) w.__shifts!.push({ value: e.value, nodes: (e.sources ?? []).map((s) => name(s.node)) });
          }
        }).observe({ type: 'layout-shift', buffered: false });
      });
      await act();
      await then();
      // Screens, sheets and dialogs come and go with a motion: the checks and the picture below are of where it ends.
      // A page pushed on a phone moves by the finger's spring, frame by frame (gestures.tsx: the page beneath in
      // `.view-under`, the page moving `.is-swiping`), the rest are animations. Still means ten frames in a row with
      // neither: a page whose code is still loading starts its motion a few frames after the address changed. Not
      // waited for: the endless motions (a spinner, a pulse), those that follow the scroll, not the clock (the wall,
      // the title), and the countdown to a training, which ticks each second.
      const moving = await this.page.evaluate(
        () =>
          new Promise<string>((done) => {
            let still = 0;
            let frames = 0;
            const look = () => {
              const under = [...document.querySelectorAll('.view-under, .is-swiping')];
              const running = document
                .getAnimations()
                .filter(
                  (a) =>
                    a.playState === 'running' &&
                    a.timeline instanceof DocumentTimeline &&
                    a.effect?.getComputedTiming().iterations !== Infinity &&
                    !((a.effect as KeyframeEffect | null)?.target as Element | null)?.closest('.countdown'),
                );
              still = under.length || running.length ? 0 : still + 1;
              frames += 1;
              if (still >= 10) return done('');
              // Ten seconds of motion is no transition: what moves is named, so the step fails with its cause.
              if (frames >= 600) {
                const name = (el: Element | null | undefined) => (el ? `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}` : '?');
                return done(
                  [
                    ...under.map((el) => `the page moved by the finger: ${name(el)}`),
                    ...running.map((a) => `${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? 'animation'} on ${name((a.effect as KeyframeEffect | null)?.target as Element | null)}`),
                  ].join('; '),
                );
              }
              requestAnimationFrame(look);
            };
            requestAnimationFrame(look);
          }),
      );
      expect(moving, `${name}: still moving after ten seconds`).toBe('');
      const shifts = await this.page.evaluate(() => {
        const w = window as unknown as { __shifts?: { value: number; nodes: string[] }[] };
        const all = w.__shifts ?? [];
        w.__shifts = w.__shifts ? [] : undefined;
        return all;
      });
      const moved = shifts.filter((s) => s.value >= 0.005);
      expect(moved.map((s) => `${s.value.toFixed(3)}: ${s.nodes.join(', ')}`), `${name}: the page moved by itself`).toEqual([]);
      const sideways = await this.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(sideways, `${name}: the page scrolls sideways by ${sideways}px`).toBeLessThanOrEqual(1);
      expect(this.errors, `${name}: errors on the page`).toEqual([]);
      if (process.env.TENNIS_WALK_SHOTS_DIR) {
        // Every step's screen as a file, to be looked through: <dir>/<project>/<test>/<NN step>.png
        this.count += 1;
        const folder = `${process.env.TENNIS_WALK_SHOTS_DIR}/${this.info.project.name}/${this.info.title.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60)}`;
        await this.page.screenshot({ path: `${folder}/${String(this.count).padStart(2, '0')} ${name.replace(/[/:]/g, '-')}.png` });
      } else if (process.env.TENNIS_WALK_SHOTS) {
        this.count += 1;
        await this.info.attach(`${String(this.count).padStart(2, '0')} ${name}`, {
          body: await this.page.screenshot(),
          contentType: 'image/png',
        });
      }
    });
  }
}

export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first();
export const link = (page: Page, name: string | RegExp) => page.getByRole('link', { name }).first();
export const dialog = (page: Page) => page.locator('[role=dialog], [role=alertdialog]').last();
export const menu = (page: Page) => page.locator('.menu-pop').last();
/** A day of the week strip: a tab in the club's panel, a button (or a tab) in the player's week. */
export const day = (page: Page, name: RegExp) => page.getByRole('tab', { name }).or(page.getByRole('button', { name })).first();

/** A tab of the bar (or of the side column on a wide screen). */
export const tab = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(`^${name}`) }).last();

/**
 * A section, reached as a person reaches it: from a conversation open on a phone (no tab bar there) back first; the
 * settings on a wide screen from the profile's menu at the bottom of the side column, where they live.
 */
export async function goTo(page: Page, name: string) {
  if (!(await tab(page, name).isVisible()) && (await link(page, 'Назад').isVisible())) {
    await back(page);
    // The list comes back with a motion; the tab bar with it.
    await expect(page.getByRole('navigation').last()).toBeVisible();
  }
  const wide = (page.viewportSize()?.width ?? 0) >= 900;
  if (!wide || name !== 'Настройки') return tab(page, name).click();
  await page.getByRole('button', { name: /меню профиля/ }).click();
  await page.getByRole('menuitem', { name }).click();
}

/** A menu goes away with a tap beside it, as on a phone. */
export async function tapBeside(page: Page, layer: Locator) {
  const box = (await layer.boundingBox())!;
  const viewport = page.viewportSize()!;
  // The side with more room: never on the menu, never on what opened it.
  const x = box.x > viewport.width - box.x - box.width ? 8 : viewport.width - 8;
  const y = Math.min(viewport.height - 120, box.y + box.height + 40);
  await page.mouse.click(x, y);
}

export async function back(page: Page) {
  await link(page, 'Назад').click();
}

