import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

const site = resolve(import.meta.dirname, '..');

/**
 * The service worker gets the list of built files and a version made from them, so each deploy replaces the cache.
 * The club's panel is left out of the download on install: few open it, and it is kept the first time it loads.
 * Besides them it keeps what a phone's screens are drawn with — the launch ball, the tabs' photos (the phone's, not
 * the wide screen's), the icons and the fonts the cabinet uses — so the installed cabinet opens offline whole, not
 * in a system font on a black page.
 */
function serviceWorker(): Plugin {
  return {
    name: 'tennis-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((name) => !name.endsWith('.map')).sort();
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
      const images = readdirSync(resolve(import.meta.dirname, 'public/img'))
        .filter((name) => /\.(webp|png)$/.test(name) && !name.endsWith('-wide.webp'))
        .sort()
        .map((name) => `img/${name}`);
      // Latin Extended is left to be fetched when a page needs it: the cabinet's own words never do.
      const fonts = [...readFileSync(resolve(import.meta.dirname, 'src/fonts.css'), 'utf8').matchAll(/url\("([^"]+\.woff2)"\)/g)]
        .map((match) => match[1])
        .filter((url) => !url.includes('latin-ext'));
      const source = readFileSync(resolve(import.meta.dirname, 'src/sw.js'), 'utf8')
        .replace("'__VERSION__'", JSON.stringify(version))
        .replace('[/*__PRECACHE__*/]', JSON.stringify(['./', ...files.filter((f) => f !== 'index.html' && !/(^|\/)AdminArea-/.test(f))]))
        .replace('[/*__MEDIA__*/]', JSON.stringify([...images, ...fonts]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/**
 * In development the whole site answers beside the cabinet, as on tennis-id.ru: its pages, fonts and photos, so the
 * cabinet's links to the site («Сайт Tennis ID», the wordmark) open the local main page and not an empty address.
 */
function siteAssets(): Plugin {
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.xml': 'application/xml', '.txt': 'text/plain', '.woff2': 'font/woff2', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg',
  };
  return {
    name: 'tennis-site-assets',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0]);
        // The cabinet itself, its sources and the built copy stay Vite's.
        if (path.startsWith('/cabinet') || path.startsWith('/@') || path.startsWith('/node_modules/')) return next();
        let file = join(site, path);
        if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
        if (!file.startsWith(site) || !existsSync(file) || !statSync(file).isFile()) return next();
        res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
        createReadStream(file).pipe(res);
      });
    },
  };
}

/**
 * The site's own fonts, written into the page itself: no stylesheet to wait for before the first paint, and the font
 * files stay the site's (one download for both). Added after Vite's own pass, so it does not copy them into the build.
 */
function siteFonts(): Plugin {
  const css = readFileSync(resolve(import.meta.dirname, 'src/fonts.css'), 'utf8').trim();
  return {
    name: 'tennis-site-fonts',
    transformIndexHtml: { order: 'post', handler: (html) => html.replace('<!-- tennis:fonts -->', `<style>${css}</style>`) },
  };
}

/**
 * `CABINET_DEMO=1 npm run dev`: the cabinet on the demo data of scripts/cabinet-demo.js (no request leaves the page);
 * `?demo=admin` in the address shows the club's panel. Without it the demo waits to be asked for: `?devdemo` (or
 * `?devdemo=admin`) turns it on for this browser by a cookie — a phone or a simulator, and the cabinet installed from
 * it on the home screen, which opens without the address; `?devdemo=off` turns it off. Development only, never in
 * the build (`apply: 'serve'`).
 */
function demo(): Plugin {
  let pageCookie = '';
  return {
    name: 'tennis-demo',
    apply: 'serve',
    configureServer(server) {
      // The page's own request: whether its browser keeps the demo on (the cookie), for the manifest link below.
      server.middlewares.use((req, _res, next) => {
        if (/^\/cabinet\/(index\.html)?(\?|$)/.test(req.url ?? '')) pageCookie = req.headers.cookie ?? '';
        next();
      });
      // The manifest asked for by a page on the demo: installed from it, the cabinet opens on the demo too.
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const mode = url.searchParams.get('devdemo');
        if (url.pathname !== '/cabinet/manifest.webmanifest' || mode === null) return next();
        const manifest = JSON.parse(readFileSync(resolve(import.meta.dirname, 'public/manifest.webmanifest'), 'utf8'));
        manifest.start_url = `./?devdemo=${encodeURIComponent(mode)}`;
        res.setHeader('Content-Type', 'application/manifest+json');
        res.end(JSON.stringify(manifest));
      });
    },
    transformIndexHtml: (html, ctx) => {
      const gate = process.env.CABINET_DEMO ? '' : 'window.TENNIS_DEMO_GATE = 1;\n';
      let page = html.replace('<script type="module"', `<script>${gate}${readFileSync(join(site, 'scripts/cabinet-demo.js'), 'utf8')}</script>\n<script type="module"`);
      // On the demo (asked for in the address or kept by the cookie), the manifest link carries it: Safari reads the
      // manifest as the page loads, and the cabinet installed from the page opens on the demo too.
      const asked = new URL(ctx.originalUrl ?? '/', 'http://localhost').searchParams.get('devdemo');
      const kept = /(?:^|;\s*)tennis-dev-demo=([^;]*)/.exec(pageCookie);
      const mode = asked === 'off' ? null : asked !== null ? asked || 'player' : kept ? decodeURIComponent(kept[1]) : null;
      if (mode !== null) page = page.replace('href="./manifest.webmanifest"', `href="./manifest.webmanifest?devdemo=${encodeURIComponent(mode)}"`);
      return page;
    },
  };
}

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/cabinet/',
  plugins: [preact(), serviceWorker(), siteAssets(), siteFonts(), demo()],
  build: {
    outDir: '../cabinet',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 2048,
    sourcemap: false,
  },
  server: { port: 5173 },
}));
