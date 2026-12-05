/**
 * A phone's keyboard, as an app handles it. iOS Safari does not shrink the page when the keyboard opens: it pans
 * the whole page up under it, and after the keyboard closes the page can stay panned, with an empty band at the
 * bottom until a swipe brings it back. Here the page's height follows what is actually visible (`--app-h`), a page
 * that fits on the screen (a conversation, signing in) is kept at the top so its bottom sits right on the keyboard,
 * and a long page brings the field being typed in to the middle.
 */

const root = document.documentElement;
const fields = 'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, [contenteditable="true"]';

export function followViewport(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  let frame = 0;
  const sync = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const height = Math.round(vv.height);
      root.style.setProperty('--app-h', `${height}px`);
      const keyboard = window.innerHeight - vv.height > 140;
      root.classList.toggle('has-keyboard', keyboard);
      const focused = document.activeElement as HTMLElement | null;
      const typing = !!focused?.matches(fields);
      if (root.scrollHeight <= height + 2) {
        if (window.scrollY || vv.offsetTop) window.scrollTo(0, 0);
      } else if (keyboard && typing) {
        focused?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    });
  };
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  // The keyboard closed with nothing in its place: the page comes back to where it belongs.
  document.addEventListener('focusout', () => window.setTimeout(sync, 60));
  sync();
}
