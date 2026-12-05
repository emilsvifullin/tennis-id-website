/**
 * The launch splash, as the app's `LaunchContainer`: index.html draws the ball before any script, the cabinet
 * renders under it, and once the first real screen stands the splash lets it in: the ball grows a little as it
 * fades. The light runs over the ball its full number of times first (twice from the home screen, once in a tab,
 * as the CSS says) and never a third time; a cabinet slow to get ready keeps the ball still, five seconds at most.
 */

const LIMIT_MS = 5000;
const splash = document.getElementById('splash');
let released = false;

/** The page is ready to be seen: the splash leaves as soon as its light has finished its runs. */
export function releaseSplash(): void {
  if (released || !splash) return;
  released = true;
  const runs = splash
    .getAnimations({ subtree: true })
    .filter((animation) => (animation as CSSAnimation).animationName === 'splash-sweep');
  void Promise.all(runs.map((animation) => animation.finished.catch(() => undefined))).then(() => {
    splash.classList.add('is-leaving');
    // Gone for good once it has faded: nothing is left over the page to take a touch or a screen reader's focus.
    window.setTimeout(() => splash.remove(), 1000);
  });
}

if (splash) {
  // A browser driven by a script (the site's screenshots of the cabinet) gets the page at once.
  if (navigator.webdriver) splash.remove();
  else window.setTimeout(releaseSplash, LIMIT_MS);
}
