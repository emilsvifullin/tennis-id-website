import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/**
 * axe-core over every page of the site and every screen of the cabinet, open dialogs included: WCAG 2.2 A and AA as
 * far as a machine can tell. What it cannot (reading order, sense of the words, VoiceOver's gestures) is checked by
 * hand: docs/audit/round-2.md.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export async function scan(page: Page): Promise<string[]> {
  // What a person reads is the page at rest: colours measured halfway through an entrance (`.reveal` fades in over
  // 0.9 s) are of no frame anyone looks at. Entrances on the clock are waited out; the endless ones (the marquee, the
  // glow) and those that follow the scroll (the backdrop, the title) never end and are not waited for.
  // One entrance can start another (the screen is swapped once the sign-in state is known, then its form comes in):
  // the page counts as at rest when no element has come, gone or changed its classes for a quarter of a second and
  // nothing is moving. A timer (`role="timer"`: the countdown to a training, its rolling digits and bar) ticks for
  // ever by its nature and is left out.
  await page.evaluate(async () => {
    const inTimer = (node: Node | null | undefined) => !!(node instanceof Element ? node : node?.parentElement)?.closest('[role="timer"]');
    const moving = () =>
      document
        .getAnimations()
        .filter(
          (a) =>
            a.timeline === document.timeline &&
            a.playState === 'running' &&
            a.effect?.getComputedTiming().iterations !== Infinity &&
            !inTimer((a.effect as KeyframeEffect | null)?.target),
        );
    const quiet = () =>
      new Promise<boolean>((done) => {
        let changed = false;
        const isElement = (node: Node) => node.nodeType === Node.ELEMENT_NODE;
        const watch = new MutationObserver((list) => {
          if (list.some((m) => !inTimer(m.target) && (m.type === 'attributes' || [...m.addedNodes, ...m.removedNodes].some(isElement)))) changed = true;
        });
        watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
        setTimeout(() => {
          watch.disconnect();
          done(!changed);
        }, 250);
      });
    for (;;) {
      await Promise.all(moving().map((a) => a.finished.catch(() => undefined)));
      if ((await quiet()) && !moving().length) return;
    }
  });
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  // Every element, and for contrast what axe measured, so a failure says what to fix without a rerun.
  const detail = (n: (typeof violations)[number]['nodes'][number]) => {
    const data = n.any[0]?.data as { fgColor?: string; bgColor?: string; contrastRatio?: number; expectedContrastRatio?: string } | undefined;
    const target = n.target.join(' ');
    return data?.contrastRatio ? `${target} [${data.fgColor} on ${data.bgColor} = ${data.contrastRatio}, needs ${data.expectedContrastRatio}]` : target;
  };
  return violations.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.map(detail).join(' | ')}`);
}
