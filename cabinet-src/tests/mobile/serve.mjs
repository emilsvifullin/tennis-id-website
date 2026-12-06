#!/usr/bin/env node
/**
 * The built cabinet (../cabinet, `npm run build`) with the site around it, as tennis-id.ru serves them: for the
 * service worker, offline and the installed app, which the dev server does not run as the build does.
 *
 *   node tests/mobile/serve.mjs [port]        http://localhost:4310/cabinet/?devdemo
 *
 * The page gets scripts/cabinet-demo.js behind its gate (see the top of that script): `?devdemo` turns the demo on for
 * the browser by a cookie, `?devdemo=off` off; no request leaves for the club's server. The demo goes into the page
 * only here, on the way out: the build itself never has it.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const SITE = resolve(import.meta.dirname, '../../..');
const DEMO = join(SITE, 'scripts', 'cabinet-demo.js');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain', '.woff2': 'font/woff2',
  '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
};

/** A device with no inspector at hand (the simulator's installed app) reports its touches and its sizes. */
const PROBE = `(() => {
  const send = (what) => navigator.sendBeacon('/__probe', JSON.stringify(what));
  const sizes = () => ({ inner: [innerWidth, innerHeight], screen: [screen.width, screen.height], vv: visualViewport && [visualViewport.width, visualViewport.height, visualViewport.offsetTop], standalone: navigator.standalone, app: getComputedStyle(document.documentElement).getPropertyValue('--app-h'), vtop: getComputedStyle(document.documentElement).getPropertyValue('--viewport-top'), tabbar: rect('.tabbar'), composer: rect('.composer'), head: rect('.chat__head'), chat: rect('.chat'), scrollY, scrollH: document.documentElement.scrollHeight, bodyH: document.body.scrollHeight, kids: [...document.querySelectorAll('.chat > *, .chat__body > *, .shell__main > *, .view > *')].map((e) => e.tagName + '.' + (e.getAttribute('class') || '').split(' ')[0] + ':' + Math.round(e.getBoundingClientRect().top) + '-' + Math.round(e.getBoundingClientRect().bottom)), tall: [...document.body.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().bottom + scrollY > innerHeight * 0 + 600).slice(0, 6).map((e) => e.tagName + '.' + (e.getAttribute('class') || '') + ':' + Math.round(e.getBoundingClientRect().bottom + scrollY) + ':' + getComputedStyle(e).position), scripts: [...document.scripts].map((x) => (x.src || '').split('/').pop()).join(','), heights: ['html', 'body', '#app', '.shell', '.shell__main'].map((q) => { const e = document.querySelector(q); return e ? Math.round(e.getBoundingClientRect().height) + '/' + getComputedStyle(e).minHeight : null; }), css: [...document.styleSheets].map((x) => (x.href || '').split('/').pop()).join(','), keyboard: document.documentElement.classList.contains('has-keyboard') });
  const rect = (sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r ? [Math.round(r.top), Math.round(r.bottom)] : null; };
  addEventListener('focusin', () => [100, 700, 1500, 3000].forEach((ms) => setTimeout(() => send({ focus: ms, sizes: sizes() }), ms)));
  addEventListener('focusout', () => [100, 800, 2000].forEach((ms) => setTimeout(() => send({ blur: ms, sizes: sizes() }), ms)));
  if (window.visualViewport) { let t = 0; const later = () => { clearTimeout(t); t = setTimeout(() => send({ vv: sizes() }), 900); }; visualViewport.addEventListener('resize', later); visualViewport.addEventListener('scroll', later); }
  for (const [owner, name] of [[Element.prototype, 'scrollIntoView'], [window, 'scrollTo'], [window, 'scrollBy'], [HTMLElement.prototype, 'focus']]) { const own = owner[name]; owner[name] = function (...args) { send({ call: name, on: this.tagName || 'window', args, t: Math.round(performance.now()), scrollY }); return own.apply(this, args); }; }
  let lastY = 0; addEventListener('scroll', () => { if (Math.abs(scrollY - lastY) > 20) { lastY = scrollY; send({ scroll: Math.round(scrollY), t: Math.round(performance.now()), inner: innerHeight }); } }, { passive: true });
  addEventListener('load', () => setTimeout(() => send({ load: sizes() }), 1500));
  addEventListener('hashchange', () => send({ hash: location.hash }));
  for (const type of ['touchstart', 'touchend', 'touchcancel', 'click']) addEventListener(type, (e) => { const p = e.changedTouches ? e.changedTouches[0] : e; const el = document.elementFromPoint(p.clientX, p.clientY); send({ type, x: p.clientX, y: p.clientY, target: e.target.tagName + '.' + e.target.getAttribute('class'), atPoint: el && el.tagName + '.' + el.getAttribute('class'), cancelable: e.cancelable, prevented: e.defaultPrevented, sizes: sizes() }); }, { capture: true, passive: true });
})();`;

/**
 * The demo asked for by this page's address (`?devdemo`) or kept by its browser (the cookie): the page's manifest link
 * then carries it, so the cabinet installed from the page opens on the demo too (Safari reads the manifest as the
 * page loads, before any script could change the link). `null` when the demo is off.
 */
export function demoMode(url, cookie = '') {
  const asked = url.searchParams.get('devdemo');
  if (asked === 'off') return null;
  if (asked !== null) return asked || 'player';
  const kept = /(?:^|;\s*)tennis-dev-demo=([^;]*)/.exec(cookie ?? '');
  return kept ? decodeURIComponent(kept[1]) : null;
}

/**
 * Starts the server. `state` steers it from a test: `offline` drops every connection (a network that is gone),
 * `pageDelay` holds the cabinet's page that many ms (a slow network), `deploy` (a number) makes it look as if a new
 * version was put up: every built file gets a new name (`index-…~d1.js`) in the page, the worker and the files that
 * load each other, and the worker a new version.
 */
export function serve(port = 4310) {
  const state = { offline: false, pageDelay: 0, deploy: 0, requests: [] };
  const BUILT_NAME = /([A-Za-z]+-[A-Za-z0-9_-]{8})\.(js|css)(?![\w~])/g;
  const deployed = (text) =>
    state.deploy
      ? text.replace(BUILT_NAME, `$1~d${state.deploy}.$2`).replace(/const VERSION = "([^"]+)"/, `const VERSION = "$1-${state.deploy}"`)
      : text;
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    state.requests.push(url.pathname + url.search);
    if (process.env.LOG) console.log(req.method, url.pathname + url.search, (req.headers['user-agent'] ?? '').slice(-40));
    if (state.offline) return req.socket.destroy();
    // `PROBE=1`: what a page on a device reports about itself (see below), printed here.
    if (url.pathname === '/__probe' && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => (console.log('probe', body), res.writeHead(204).end()));
      return;
    }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/~d\d+(\.(js|css))$/, '$1');
    if (path.includes('..')) return void res.writeHead(400).end();
    if (path.startsWith('/cabinet-src') || path.startsWith('/scripts') || path.startsWith('/.')) return void res.writeHead(404).end();
    let file = join(SITE, path);
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { 'Content-Type': TYPES['.html'] });
      return void createReadStream(join(SITE, '404.html')).pipe(res);
    }
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    // As Caddy: the page and the worker are asked again each time, the hashed files are kept.
    const cache = /\/cabinet\/assets\//.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache';
    if (file === join(SITE, 'cabinet', 'index.html')) {
      if (state.pageDelay) await new Promise((resolve) => setTimeout(resolve, state.pageDelay));
      if (state.offline) return req.socket.destroy();
      let html = deployed(readFileSync(file, 'utf8')).replace('<script', `<script>window.TENNIS_DEMO_GATE = 1;\n${readFileSync(DEMO, 'utf8')}</script>\n<script`);
      if (process.env.PROBE) html = html.replace('</body>', `<script>${PROBE}</script></body>`);
      const mode = demoMode(url, req.headers.cookie);
      if (mode !== null) html = html.replace('href="./manifest.webmanifest"', `href="./manifest.webmanifest?devdemo=${encodeURIComponent(mode)}"`);
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
      return void res.end(html);
    }
    // The manifest asked for by a page on the demo (see the top of cabinet-demo.js): installed, it opens on the demo.
    if (file === join(SITE, 'cabinet', 'manifest.webmanifest') && url.searchParams.has('devdemo')) {
      const manifest = JSON.parse(readFileSync(file, 'utf8'));
      manifest.start_url = `./?devdemo=${encodeURIComponent(url.searchParams.get('devdemo'))}`;
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
      return void res.end(JSON.stringify(manifest));
    }
    if (file === join(SITE, 'cabinet', 'sw.js')) {
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
      return void res.end(deployed(readFileSync(file, 'utf8')));
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
    if (state.deploy && /\/cabinet\/assets\/.+\.(js|css)$/.test(path)) return void res.end(deployed(readFileSync(file, 'utf8')));
    createReadStream(file).pipe(res);
  });
  return new Promise((done) =>
    server.listen(port, () =>
      done({
        server,
        state,
        port: server.address().port,
        close: () => new Promise((resolve) => (server.closeAllConnections(), server.close(resolve))),
      }),
    ),
  );
}

if (process.argv[1] === import.meta.filename) {
  if (!existsSync(join(SITE, 'cabinet', 'sw.js'))) {
    console.error('No ../cabinet: run `npm run build` in cabinet-src first.');
    process.exit(1);
  }
  const port = Number(process.argv[2]) || 4310;
  await serve(port);
  console.log(`http://localhost:${port}/cabinet/?devdemo`);
}
