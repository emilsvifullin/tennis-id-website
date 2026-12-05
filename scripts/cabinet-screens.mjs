#!/usr/bin/env node
// Экраны личного кабинета для макетов телефона на сайте: настоящий кабинет из cabinet/ на демо-данных.
//
// Запуск (нужны Node 22+, Google Chrome и Python 3 с Pillow):
//   (cd cabinet-src && npm ci && npm run build)    # собирает cabinet/
//   node scripts/cabinet-screens.mjs
// Пишет:
//   assets/img/02-schedule, 03-membership, 04-chat — кабинет на экране iPhone 17 Pro Max (440×956, 3×), открытый
//     с экрана «Домой»: строка состояния сверху, полоска «Домой» снизу; .webp шириной 660 и -440, -330, -220.webp;
//   assets/img/cabinet-desktop — кабинет на экране MacBook (1440×932, 2×), без рамки: -1800 и -900, .avif и .webp;
//   assets/ui/days, today, membership — карточки кабинета с прозрачными краями: -960, -640 и -480, .avif и .webp.
//
// Данные — scripts/cabinet-demo.js: он подменяет сеть и сессию в странице, так что ни один запрос не уходит
// на сервер и в базе ничего не появляется. Часы в странице стоят в субботу 5 декабря 2026, 09:41 по Москве: до ближайшей тренировки (пн, 7-го) больше суток, и под ней идёт отсчёт отмены с отработкой.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';

const SITE = resolve(import.meta.dirname, '..');
const DEMO = join(SITE, 'scripts', 'cabinet-demo.js');
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PHONE = { width: 440, height: 956, deviceScaleFactor: 3, mobile: true };
const DESKTOP = { width: 1440, height: 932, deviceScaleFactor: 2, mobile: false };
// [маршрут, режим, экран, файлы: имя → что снять (весь экран или карточка по селектору)]
const SHOTS = [
  ['schedule', 'phone', PHONE, { '02-schedule': 'page' }],
  ['membership', 'phone', PHONE, { '03-membership': 'page' }],
  ['chat/support', 'phone', PHONE, { '04-chat': 'page' }],
  ['schedule', 'desktop', DESKTOP, { 'cabinet-desktop': 'page' }],
  ['schedule', 'cutout', PHONE, { days: 'days', today: '.session' }],
  ['membership', 'cutout', PHONE, { membership: '.membership' }],
];
// Готовые файлы: [папка, ширины, форматы, прозрачный фон]. Экраны телефона — 660 без суффикса и -440, у остальных ширина в имени.
const OUT = {
  '02-schedule': ['img', [660, 440, 330, 220], ['webp'], false],
  '03-membership': ['img', [660, 440, 330, 220], ['webp'], false],
  '04-chat': ['img', [660, 440, 330, 220], ['webp'], false],
  'cabinet-desktop': ['img', [1800, 900], ['avif', 'webp'], false],
  days: ['ui', [960, 640, 480], ['avif', 'webp'], true],
  today: ['ui', [960, 640, 480], ['avif', 'webp'], true],
  membership: ['ui', [960, 640, 480], ['avif', 'webp'], true],
};
// Прямоугольник карточки в CSS-пикселях; days — пять дней ленты, начиная с выбранного.
const rectOf = (what) => `(() => {
  let a, b;
  if (${JSON.stringify(what)} === 'days') {
    const d = [...document.querySelectorAll('.strip .day')];
    const i = d.findIndex((x) => x.classList.contains('is-selected'));
    a = d[i].getBoundingClientRect(); b = d[i + 4].getBoundingClientRect();
  } else {
    a = b = document.querySelector(${JSON.stringify(what)}).getBoundingClientRect();
  }
  return { x: a.left, y: a.top, width: b.right - a.left, height: b.bottom - a.top, scale: 1 };
})()`;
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
  for (const [route, mode, screen, files] of SHOTS) {
    // Каждый снимок в новой вкладке: кабинет открывается сразу на нужной странице.
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Emulation.setDeviceMetricsOverride', screen, sessionId);
    await send('Emulation.setTouchEmulationEnabled', { enabled: screen.mobile, maxTouchPoints: 5 }, sessionId);
    if (mode === 'cutout') await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }, sessionId);
    await send('Page.navigate', { url: `${origin}/cabinet/?shot=${mode}#/${route}` }, sessionId);
    await sleep(4000); // загрузка, шрифты, фото фона и появление карточек
    for (const [name, what] of Object.entries(files)) {
      const clip = what === 'page' ? undefined : (await send('Runtime.evaluate', { expression: rectOf(what), returnByValue: true }, sessionId)).result.value;
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip }, sessionId);
      writeFileSync(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
      console.log('снимок', name);
    }
    await send('Target.closeTarget', { targetId });
  }
} finally {
  browser.close();
  chrome.kill();
  server.close();
}

// 3. Уменьшение до нужных ширин и сжатие.
const py = `
import json, sys
from pathlib import Path
from PIL import Image
src, site, out = Path(sys.argv[1]), Path(sys.argv[2]), json.loads(sys.argv[3])
for name, (folder, widths, formats, alpha) in out.items():
    im = Image.open(src / (name + '.png')).convert('RGBA' if alpha else 'RGB')
    phone = name[0].isdigit()
    for i, w in enumerate(widths):
        r = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        for fmt in formats:
            suffix = ('' if i == 0 else f'-{w}') if phone else f'-{w}'
            dst = site / 'assets' / folder / f'{name}{suffix}.{fmt}'
            if fmt == 'avif':
                r.save(dst, 'AVIF', quality=60, speed=4)
            else:
                r.save(dst, 'WEBP', quality=80, method=6)
            print(dst.relative_to(site), r.size, dst.stat().st_size // 1024, 'КБ')
`;
const done = spawnSync('python3', ['-c', py, shots, SITE, JSON.stringify(OUT)], { stdio: 'inherit' });
rmSync(shots, { recursive: true, force: true });
rmSync(profile, { recursive: true, force: true });
process.exit(done.status ?? 1);
