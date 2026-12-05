/**
 * The cabinet's light under the pointer, as the landing's cards have it: a soft glow that follows the cursor over a
 * card, a row of a list or a glass button. One listener for the whole page, at most once a frame, and only where
 * there is a mouse: a phone has no hover to light.
 */

const LIT = '.group, .admin-session, .threads, .fields, .plate, .contact__action, .option, .capsule, .btn--glass, .icon-btn, .chat__selectbar-btn';

export function followPointer(): void {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  let frame = 0;
  let last: PointerEvent | null = null;
  document.addEventListener(
    'pointermove',
    (event) => {
      last = event;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const e = last;
        if (!e) return;
        const target = (e.target as Element | null)?.closest?.(LIT) as HTMLElement | null;
        if (!target) return;
        const rect = target.getBoundingClientRect();
        target.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        target.style.setProperty('--my', `${e.clientY - rect.top}px`);
      });
    },
    { passive: true },
  );
}
