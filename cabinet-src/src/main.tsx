import { render } from 'preact';
import { App, preloadFirstScreen } from './App';
import { observeSession } from './lib/auth';
import { hasStoredSession } from './lib/backend';
import './lib/splash';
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
}
