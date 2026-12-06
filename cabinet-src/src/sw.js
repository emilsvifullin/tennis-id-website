/* Tennis ID — личный кабинет. The service worker: the cabinet opens offline and from the home screen.
 *
 * - The page itself: the network first, the kept copy when there is none (so a deploy shows at once).
 * - The built files (their names carry a hash): kept on install, served from the cache.
 * - Photos and the site's fonts: from the cache, refreshed in the background; those a phone's screens are drawn
 *   with are kept on install, so the cabinet opens offline as it looks, not in a system font on a black page.
 * - The club's server (another origin): never touched, never kept.
 * - A new version takes over at once; an open page that is older than it reloads itself when it is out of sight
 *   (main.tsx), so an app kept in the background for days does not stay on the old one.
 */

const VERSION = '__VERSION__';
const SHELL = `tennis-cabinet-${VERSION}`;
const MEDIA = 'tennis-cabinet-media';
const PRECACHE = [/*__PRECACHE__*/];
const MEDIA_PRECACHE = [/*__MEDIA__*/];
const SCOPE = new URL('./', self.location.href).href;
const NAVIGATION_TIMEOUT_MS = 4000;

/** The photos and fonts not kept yet; one that fails is left for its first use, it does not stop the install. */
async function keepMedia() {
  const cache = await caches.open(MEDIA);
  await Promise.all(
    MEDIA_PRECACHE.map(async (path) => {
      const url = new URL(path, SCOPE).href;
      if (await cache.match(url)) return;
      const response = await fetch(url).catch(() => null);
      if (response?.ok) await cache.put(url, response);
    }),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL).then((cache) => cache.addAll(PRECACHE.map((path) => new Request(new URL(path, SCOPE).href, { cache: 'reload' })))),
      keepMedia(),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('tennis-cabinet-') && key !== SHELL && key !== MEDIA).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

async function page(request) {
  const cache = await caches.open(SHELL);
  try {
    // Asked of the server every time (a cheap 304 when nothing changed), past the browser's own cache: a deploy
    // should show at once.
    const response = await Promise.race([fetch(new Request(request, { cache: 'no-cache' })), timeout(NAVIGATION_TIMEOUT_MS)]);
    // Only the cabinet's own page becomes the offline copy, not whatever else was opened under its folder.
    if (response.ok && new URL(request.url).pathname === new URL(SCOPE).pathname) cache.put(SCOPE, response.clone());
    return response;
  } catch {
    return (await cache.match(SCOPE)) ?? (await cache.match(request)) ?? Response.error();
  }
}

async function built(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(SHELL)).put(request, response.clone());
  return response;
}

async function media(request) {
  const cache = await caches.open(MEDIA);
  const cached = await cache.match(request);
  const fresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached ?? Response.error());
  return cached ?? fresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (url.href.startsWith(SCOPE)) event.respondWith(page(request));
    return;
  }
  if (url.href.startsWith(`${SCOPE}assets/`)) {
    event.respondWith(built(request));
  } else if (url.href.startsWith(`${SCOPE}img/`) || /\/assets\/fonts\/[^/]+\.woff2$/.test(url.pathname)) {
    event.respondWith(media(request));
  }
});

// MARK: Notifications

self.addEventListener('push', (event) => {
  let data;
  try {
    data = (event.data ? event.data.json() : null) ?? {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  if (typeof data !== 'object') data = { body: String(data) };
  const title = data.title || 'Tennis ID';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: new URL('img/icon-192.png', SCOPE).href,
      badge: new URL('img/badge-72.png', SCOPE).href,
      tag: data.tag || data.kind || undefined,
      // A newer message under the same tag still sounds, instead of replacing the old one silently.
      renotify: !!(data.tag || data.kind),
      lang: 'ru',
      data: { url: new URL(data.path || './', SCOPE).href },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url || SCOPE;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => client.url.startsWith(SCOPE));
      if (open) {
        // The open cabinet moves to the screen itself: its routes live in the hash, no reload needed.
        open.postMessage({ type: 'open', hash: new URL(target).hash });
        return open.focus();
      }
      return self.clients.openWindow(target);
    }),
  );
});
