import { signal } from '@preact/signals';

/**
 * Routes live in the hash («#/schedule», «#/club/players/…»), so the cabinet works from any static host and any
 * folder: GitHub Pages, the club's own domain, a phone's home screen.
 */

export interface Route {
  /** Path segments: «#/club/players/42» → ['club', 'players', '42']. */
  parts: string[];
  query: URLSearchParams;
}

function read(): Route {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, search = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(search) };
}

export const route = signal<Route>(read());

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
