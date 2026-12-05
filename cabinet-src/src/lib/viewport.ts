/**
 * A phone's keyboard, as an app handles it. iOS Safari does not shrink the page when the keyboard opens: it pans
 * the whole page up under it, and after the keyboard closes the page can stay panned, with an empty band at the
 * bottom until a swipe brings it back. Here the page's height follows what is actually visible (`--app-h`), a page
 * that fits on the screen (a conversation, signing in) is kept at the top so its bottom sits right on the keyboard,
 * and a long page brings the field being typed in to the middle.
 */

import { standalone } from './refresh';

const root = document.documentElement;
const fields = 'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, [contenteditable="true"]';

export function followViewport(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  let touching = false;
  window.addEventListener('touchstart', () => (touching = true), { passive: true });
  const lift = (event: TouchEvent) => {
    touching = event.touches.length > 0;
    if (!touching) sync();
  };
  window.addEventListener('touchend', lift, { passive: true });
  window.addEventListener('touchcancel', lift, { passive: true });
  // The keyboard has been up since the page was last put back: only then can the page have been panned and left.
  let panned = false;
  let frame = 0;
  const sync = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const height = Math.round(vv.height);
      root.style.setProperty('--app-h', `${height}px`);
      const keyboard = window.innerHeight - vv.height > 140;
      root.classList.toggle('has-keyboard', keyboard);
      if (keyboard) panned = true;
      const focused = document.activeElement as HTMLElement | null;
      const typing = !!focused?.matches(fields);
      if (root.scrollHeight <= height + 2) {
        // Panned away and left there by the keyboard. Anything else moving a page this short is its rubber band, the
        // finger pulling it or the page springing back after it: iOS brings it home smoothly, and putting it back
        // here at once would cut the spring short with a jerk.
        if (!touching && panned && (window.scrollY > 0 || vv.offsetTop > 0)) window.scrollTo(0, 0);
        if (!keyboard && !touching) panned = false;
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
  if (standalone()) settleLaunch(sync);
}

/**
 * Opened from the home screen, iOS can start the web app one status bar short: the page is laid out 62 points
 * shorter than the screen, so the tab bar floats above its place, until a page long enough to scroll (the settings)
 * makes WebKit measure again. While the page stands shorter than the screen, it is made two pixels taller for two
 * frames, which brings that measuring about at once; nothing on the screen moves, the page is not scrolled by it.
 * The moment WebKit sizes the app differs from launch to launch, so the first seconds are watched.
 */
function settleLaunch(sync: () => void): void {
  // A status bar short of the screen it stands on is the short start; a larger gap is something else (a split view).
  const short = () => {
    const full = window.matchMedia('(orientation: portrait)').matches ? screen.height : screen.width;
    const gap = full - window.innerHeight;
    return gap > 0 && gap <= 80;
  };
  let settling = false;
  const settle = () => {
    if (settling || !short()) return;
    settling = true;
    document.body.style.minHeight = 'calc(100vh + 2px)';
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.body.style.minHeight = '';
        settling = false;
        sync();
      }),
    );
  };
  let tries = 0;
  const watch = window.setInterval(() => {
    settle();
    if (++tries >= 20 || (tries > 3 && !short())) window.clearInterval(watch);
  }, 300);
  settle();
  // Coming back from the background can bring the short start again.
  window.visualViewport?.addEventListener('resize', settle);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') window.setTimeout(settle, 100);
  });
  window.addEventListener('pageshow', settle);
}
