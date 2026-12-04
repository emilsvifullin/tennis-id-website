#!/usr/bin/env node
// Экраны личного кабинета для макетов телефона на сайте: настоящий кабинет из cabinet/ на демо-данных.
//
// Запуск (нужны Node 22+, Google Chrome и Python 3 с Pillow):
//   (cd cabinet-src && npm ci && npm run build)    # собирает cabinet/
//   node scripts/cabinet-screens.mjs
// Пишет assets/img/02-schedule, 03-membership, 04-chat: .webp шириной 660 и -440.webp.
//
// Кабинет открывается как на iPhone 16 Pro Max (440×956 pt, 3×), добавленный на экран «Домой»: строка состояния
// сверху (09:41, полная батарея), отступы под неё и под полоску «Домой». Данные — scripts/cabinet-demo.js: он
// подменяет сеть и сессию в странице, так что ни один запрос не уходит на сервер и в базе ничего не появляется.
// Часы в странице стоят на понедельнике 7 декабря 2026, 09:41 по Москве.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';

const SITE = resolve(import.meta.dirname, '..');
const DEMO = join(SITE, 'scripts', 'cabinet-demo.js');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SCREENS = [
  ['schedule', '02-schedule'],
  ['membership', '03-membership'],
  ['chat/support', '04-chat'],
];
if (!existsSync(join(SITE, 'cabinet', 'index.html'))) {
  console.error('Нет cabinet/: сначала (cd cabinet-src && npm ci && npm run build)');
  process.exit(1);
}

// 1. Сайт с диска; в страницу кабинета перед его кодом вставляется демо.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(SITE, path));
  if (!file.startsWith(SITE) || !existsSync(file)) return res.writeHead(404).end();
  let body = readFileSync(file);
  if (path === '/cabinet/index.html') {
    body = body.toString().replace('<script type="module"', `<script>${readFileSync(DEMO, 'utf8')}</script>\n<script type="module"`);
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

// 2. Chrome без окна, через протокол DevTools: точный размер экрана телефона.
const profile = mkdtempSync(join(tmpdir(), 'cabinet-screens-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, fail) => {
  let log = '';
  chrome.stderr.on('data', (d) => {
    log += d;
    const m = log.match(/DevTools listening on (ws:\S+)/);
    if (m) ok(m[1]);
  });
  chrome.on('exit', () => fail(new Error(`Chrome не запустился:\n${log}`)));
});
const browser = new WebSocket(wsUrl);
await new Promise((r) => (browser.onopen = r));
let seq = 0;
const pending = new Map();
browser.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
};
const send = (method, params = {}, sessionId) =>
  new Promise((ok, fail) => {
    const id = ++seq;
    pending.set(id, (m) => (m.error ? fail(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
    browser.send(JSON.stringify({ id, method, params, sessionId }));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const shots = mkdtempSync(join(tmpdir(), 'cabinet-shots-'));
try {
  for (const [route, name] of SCREENS) {
    // Каждый экран в новой вкладке: кабинет открывается сразу на нужной странице, как с экрана «Домой».
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', { width: 440, height: 956, deviceScaleFactor: 3, mobile: true }, sessionId);
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
    await send('Page.navigate', { url: `${origin}/cabinet/#/${route}` }, sessionId);
    await sleep(4000); // загрузка, шрифты, фото фона и появление карточек
    const { data } = await send('Page.captureScreenshot', { format: 'png' }, sessionId);
    writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
    await send('Target.closeTarget', { targetId });
    console.log('снимок', name);
  }
} finally {
  browser.close();
  chrome.kill();
  server.close();
}

// 3. 1320×2868 → 660 и 440 по ширине, WebP.
const py = `
import sys
from pathlib import Path
from PIL import Image
src, out = Path(sys.argv[1]), Path(sys.argv[2])
for f in sorted(src.glob('*.png')):
    im = Image.open(f).convert('RGB')
    assert im.size == (1320, 2868), im.size
    for w, suffix in ((660, ''), (440, '-440')):
        dst = out / (f.stem + suffix + '.webp')
        im.resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(dst, 'WEBP', quality=80, method=6)
        print('экран', dst.name, dst.stat().st_size // 1024, 'КБ')
`;
const done = spawnSync('python3', ['-c', py, shots, join(SITE, 'assets', 'img')], { stdio: 'inherit' });
rmSync(shots, { recursive: true, force: true });
rmSync(profile, { recursive: true, force: true });
process.exit(done.status ?? 1);
