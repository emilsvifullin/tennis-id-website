import { signal } from '@preact/signals';

/**
 * Routes live in the hash («#/schedule», «#/club/players/…»), so the cabinet works from any static host and any
 * folder: the club's server, the local preview, a phone's home screen.
 */

export interface Route {
  /** Path segments: «#/club/players/42» → ['club', 'players', '42']. */
  parts: string[];
  query: URLSearchParams;
}

function read(): Route {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, search = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean).map(decode), query: new URLSearchParams(search) };
}

/** A broken escape typed or pasted into the address («#/players/%E0») stays as it is instead of throwing. */
function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** A page of the cabinet in the address («#/players»), not a sign-in link's tokens («#access_token=…»). */
const routed = () => /^#\/./.test(location.hash);

// A cold start opens the first tab, as the app does: the page reloaded or brought back by the browser does not
// reopen the section it was left on. An address opened on purpose (a notification, a link) keeps its page, and so
// does a reload the cabinet made by itself out of sight, to take up a new version (`KEEP_ROUTE`, main.tsx): the
// person comes back to where they were.
export const KEEP_ROUTE = 'tennis-keep-route';
const arrival = performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined;
const kept = (() => {
  try {
    const keep = sessionStorage.getItem(KEEP_ROUTE) === location.hash;
    sessionStorage.removeItem(KEEP_ROUTE);
    return keep;
  } catch {
    return false;
  }
})();
if (arrival && arrival.type !== 'navigate' && routed() && !kept) history.replaceState(history.state, '', location.pathname + location.search);

export const route = signal<Route>(read());

/** Signed out: the next sign-in starts from the first tab, not from where this one left off. */
export function resetRoute(): void {
  if (!routed()) return;
  history.replaceState(null, '', location.pathname + location.search);
  route.value = read();
}

/** Told the address of the page being left, while it is still on the screen (the swipe back keeps a copy of it). */
const leavers: ((from: string) => void)[] = [];
export function onLeave(run: (from: string) => void): void {
  leavers.push(run);
}

window.addEventListener('hashchange', (event) => {
  const from = new URL(event.oldURL).hash;
  leavers.forEach((run) => run(from));
  route.value = read();
});

export function href(path: string): string {
  return `#/${path.replace(/^\/+/, '')}`;
}

/** Goes to a path; `replace` keeps the browser's back button from returning to where it was. */
export function navigate(path: string, { replace = false } = {}): void {
  const next = href(path);
  if (location.hash === next) return;
  if (replace) {
    const from = location.hash;
    leavers.forEach((run) => run(from));
    // A fresh state: an open sheet's history entry becomes the new page's own, and is not taken back on closing.
    history.replaceState(null, '', next);
    route.value = read();
  } else {
    location.hash = next;
  }
}
