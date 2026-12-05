/**
 * A phone's keyboard, as an app handles it. iOS Safari does not shrink the page when the keyboard opens: it pans
 * the whole page up under it, and after the keyboard closes the page can stay panned, with an empty band at the
 * bottom until a swipe brings it back. Here the page's height follows what is actually visible (`--app-h`), a page
 * that fits on the screen is kept at the top, and a long page brings the active field into view. Sign-in has its
 * own scrolling layer, sized from the measured viewport and independent of its wallpaper.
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
  // The screen's full height, kept as the tallest the page has stood: a photo sized by it keeps its size and its
  // crop when the keyboard or the passwords' panel takes the bottom away, instead of shrinking and zooming.
  let full = 0;
  const measureFull = () => {
    const portrait = window.matchMedia('(orientation: portrait)').matches;
    const screenFull = standalone() ? (portrait ? screen.height : screen.width) : 0;
    full = Math.max(full, window.innerHeight, screenFull);
    root.style.setProperty('--screen-h', `${full}px`);
  };
  window.addEventListener('orientationchange', () => {
    full = 0;
    window.setTimeout(measureFull, 300);
  });
  measureFull();
  // Keep the cabinet's keyboard estimate for its inline editors. The sign-in layer uses measurements only,
  // since the system Password AutoFill sheet and the keyboard can take up different amounts of the screen.
  let guess = 0;
  let guessUntil = 0;
  let guessCheck = 0;
  let keyboardHeight = 0;
  const expect = (height: number) => {
    guess = height;
    guessUntil = performance.now() + 700;
    window.clearTimeout(guessCheck);
    guessCheck = window.setTimeout(sync, 720);
    sync();
  };
  const mobileMotion = window.matchMedia('(width < 900px) and (prefers-reduced-motion: no-preference)');
  let lastHeight = Math.round(vv.height);
  let frame = 0;
  const sync = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      measureFull();
      const auth = document.querySelector<HTMLElement>('.auth__viewport');
      const authZoomed = auth && vv.scale !== 1;
      const guessing = !auth && performance.now() < guessUntil;
      const height = Math.round(authZoomed ? window.innerHeight : guessing ? guess : vv.height);
      const restingHeight = auth && standalone() ? full : window.innerHeight;
      const keyboard = !authZoomed && restingHeight - height > 140;
      // Some keyboards report every intermediate size, others arrive in one jump. Follow small
      // updates directly. For a jump, move the scrollport with its card so the new clipping edge
      // cannot cut the moving form in half. The photo keeps its own fixed layer.
      const jump = Math.abs(height - lastHeight) > 40 || keyboard !== root.classList.contains('has-keyboard');
      lastHeight = height;
      const content = auth && jump && !authZoomed && mobileMotion.matches && auth.querySelector<HTMLElement>('.auth__content');
      const oldTop = content ? content.getBoundingClientRect().top - (parseFloat(root.style.getPropertyValue('--viewport-top')) || 0) : 0;
      root.style.setProperty('--app-h', `${height}px`);
      root.style.setProperty('--viewport-top', `${authZoomed ? 0 : vv.offsetTop}px`);
      if (keyboard && !auth && !guessing) keyboardHeight = height;
      root.classList.toggle('has-keyboard', keyboard);
      // The auth form scrolls inside its own viewport. Scrolling the document while WebKit is panning for
      // Password AutoFill moves the wallpaper too, and can restart the viewport resize on every frame.
      if (auth) {
        if (content) {
          auth.getAnimations().find((motion) => motion.id === 'auth-keyboard')?.cancel();
          const delta = oldTop - (content.getBoundingClientRect().top - vv.offsetTop);
          if (delta) {
            auth.animate(
              // Keep the native insertion caret in the field's layout coordinates during the move.
              [{ top: `calc(var(--viewport-top, 0px) + ${delta}px)` }, { top: 'var(--viewport-top, 0px)' }],
              { id: 'auth-keyboard', duration: 260, easing: 'ease-in-out' },
            );
          }
        }
        return;
      }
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
  vv.addEventListener('resize', () => sync());
  vv.addEventListener('scroll', () => sync());
  // The keyboard closed with nothing in its place: the page comes back to where it belongs.
  document.addEventListener('focusout', () =>
    window.setTimeout(() => {
      // Nothing to type in any more: the keyboard is on its way down.
      const next = document.activeElement as HTMLElement | null;
      if (!document.querySelector('.auth__viewport') && root.classList.contains('has-keyboard') && !next?.matches(fields)) expect(window.innerHeight);
      else sync();
    }, 0),
  );
  // A field taken on a phone, the keyboard not up yet: it comes up as tall as it was the last time (the first time,
  // about as tall as a phone's keyboard with its bar of suggestions).
  // Only a field the finger took: the passwords' panel that iOS brings up by itself is not a keyboard.
  let tappedAt = 0;
  document.addEventListener('focusin', (event) => {
    const field = event.target;
    if (!(field instanceof HTMLElement) || !field.matches(fields) || field.closest('.auth__viewport')) return;
    if (root.classList.contains('has-keyboard') || performance.now() - tappedAt > 600) return;
    expect(keyboardHeight || Math.round(window.innerHeight * 0.56));
  });
  // On a page that fits the screen (signing in, a conversation) the form itself rises over the keyboard: iOS is not
  // left to shove the whole page up, photo and all, and then have it put back. The field is focused by the tap
  // without that scroll.
  let tapAt: { x: number; y: number } | null = null;
  window.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0];
      tapAt = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    },
    { passive: true },
  );
  window.addEventListener(
    'touchend',
    (event) => {
      tappedAt = performance.now();
      const field = event.target instanceof Element ? event.target.closest<HTMLElement>(fields) : null;
      const touch = event.changedTouches[0];
      const still =
        !!tapAt && !!touch && Math.abs(touch.clientX - tapAt.x) < 10 && Math.abs(touch.clientY - tapAt.y) < 10;
      if (
        !field ||
        !still ||
        !event.cancelable ||
        field === document.activeElement ||
        root.scrollHeight > window.innerHeight + 2
      )
        return;
      if ((field as HTMLInputElement).disabled || (field as HTMLInputElement).readOnly) return;
      event.preventDefault();
      field.focus({ preventScroll: true });
    },
    { passive: false },
  );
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
