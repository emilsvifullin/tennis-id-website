import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

const site = resolve(import.meta.dirname, '..');

/** The service worker gets the list of built files and a version made from them, so each deploy replaces the cache. */
function serviceWorker(): Plugin {
  return {
    name: 'tennis-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((name) => !name.endsWith('.map')).sort();
      const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
      const source = readFileSync(resolve(import.meta.dirname, 'src/sw.js'), 'utf8')
        .replace("'__VERSION__'", JSON.stringify(version))
        .replace('[/*__PRECACHE__*/]', JSON.stringify(['./', ...files.filter((f) => f !== 'index.html')]));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** In development the site's own fonts and photos answer at /assets, as they do next to the built cabinet. */
function siteAssets(): Plugin {
  const types: Record<string, string> = { '.woff2': 'font/woff2', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg' };
  return {
    name: 'tennis-site-assets',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (!path.startsWith('/assets/') && path !== '/favicon.png') return next();
        const file = join(site, path);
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

export default defineConfig(({ command }) => ({
  base: command === 'build' ? './' : '/cabinet/',
  plugins: [preact(), serviceWorker(), siteAssets(), siteFonts()],
  build: {
    outDir: '../cabinet',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 2048,
    sourcemap: false,
  },
  server: { port: 5173 },
}));
