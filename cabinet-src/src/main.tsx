import { render } from 'preact';
import { App, preloadFirstScreen } from './App';
import { observeSession } from './lib/auth';
import { hasStoredSession } from './lib/backend';
import './lib/splash';
import { KEEP_ROUTE } from './lib/router';
import { followViewport } from './lib/viewport';
import { followPointer } from './ui/motion';
import './styles/base.css';
import './styles/ui.css';
import './styles/layout.css';
import './styles/auth.css';
import './styles/cabinet.css';
import './styles/motion.css';

// A deploy replaced the files an open page still asks for: the fresh page has them. Once a minute at most, so a
// file that fails for another reason (no network) does not reload the page over and over; then the screen says so.
const RELOADED_KEY = 'tennis-preload-reload';
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_KEY)) || 0;
    if (Date.now() - last < 60000) return;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  location.reload();
});

followViewport();
followPointer();

// Focus rings only for walking the cabinet with Tab (see base.css): the first Tab turns them on, a click or a touch off.
window.addEventListener('keydown', (event) => {
  if (event.key === 'Tab') document.documentElement.classList.add('is-tabbing');
});
window.addEventListener('pointerdown', () => document.documentElement.classList.remove('is-tabbing'), { passive: true });
preloadFirstScreen(hasStoredSession());
observeSession();

render(<App />, document.getElementById('app') as HTMLElement);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => undefined);
  });
  // A notification tapped while the cabinet is open: it moves to the screen the notification is about.
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: string; hash?: string } | null;
    if (data?.type === 'open' && data.hash) location.hash = data.hash;
  });
  followUpdates();
}

/**
 * An installed cabinet is rarely opened anew: the phone keeps it in the background and brings the same page back for
 * days, and the browser looks for a new version only when a page is opened. So the cabinet asks for one itself each
 * time it comes to the front (at most every few minutes) and when the network returns. A new version takes over at
 * once (sw.js); if this page is older than it, the page reloads itself the next time it goes out of sight — never
 * under the finger, and the screen in the address (`#/…`) stays.
 */
function followUpdates(): void {
  const CHECK_EVERY_MS = 5 * 60 * 1000;
  let checked = Date.now();
  let outdated = false;
  const check = () => {
    if (Date.now() - checked < CHECK_EVERY_MS) return;
    checked = Date.now();
    void navigator.serviceWorker.getRegistration('./').then((reg) => reg?.update()).catch(() => undefined);
  };
  const reloadIfHidden = () => {
    if (!outdated || document.visibilityState !== 'hidden') return;
    try {
      sessionStorage.setItem(KEEP_ROUTE, location.hash);
    } catch {
      /* no storage: the first tab, as after a cold start */
    }
    location.reload();
  };
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? check() : reloadIfHidden()));
  window.addEventListener('online', () => {
    checked = 0;
    check();
  });
  // The worker now in charge keeps the files of its own version only: a page whose script is not among them is older.
  // It takes the page as soon as it is made active, before it has cleared the old version's files away: they are
  // looked at once it is done.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    void activated(navigator.serviceWorker.controller)
      .then(isOlderThanWorker)
      .then((older) => {
        outdated = older;
        reloadIfHidden();
      });
  });
}

function activated(worker: ServiceWorker | null): Promise<void> {
  return new Promise((done) => {
    if (!worker || worker.state === 'activated' || worker.state === 'redundant') return done();
    const onChange = () => {
      if (worker.state !== 'activated' && worker.state !== 'redundant') return;
      worker.removeEventListener('statechange', onChange);
      done();
    };
    worker.addEventListener('statechange', onChange);
  });
}

async function isOlderThanWorker(): Promise<boolean> {
  try {
    const shells = (await caches.keys()).filter((key) => key.startsWith('tennis-cabinet-') && key !== 'tennis-cabinet-media');
    if (shells.length !== 1) return false;
    return !(await (await caches.open(shells[0])).match(new URL(import.meta.url).href));
  } catch {
    return false;
  }
}
