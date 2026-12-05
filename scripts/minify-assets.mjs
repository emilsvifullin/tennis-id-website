#!/usr/bin/env node
// Сжимает assets/site.css и assets/site.js в собранном сайте (scripts/deploy.sh, после сборки кабинета).
// В репозитории файлы остаются читаемыми; минификаторы — те же, что у Vite в cabinet-src (lightningcss и oxc).
// Запуск: node scripts/minify-assets.mjs _site   (нужен npm ci в cabinet-src)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const site = resolve(process.argv[2] ?? '_site');
const require = createRequire(resolve(import.meta.dirname, '..', 'cabinet-src', 'package.json'));
const { transform } = require('lightningcss');
const { minifySync } = await import(require.resolve('rolldown/experimental'));

const size = (n) => `${(n / 1024).toFixed(1)} КБ`;

const cssPath = join(site, 'assets', 'site.css');
const css = readFileSync(cssPath);
const cssOut = transform({ filename: 'site.css', code: css, minify: true }).code;
writeFileSync(cssPath, cssOut);
console.log('site.css', size(css.length), '→', size(cssOut.length));

const jsPath = join(site, 'assets', 'site.js');
const js = readFileSync(jsPath, 'utf8');
const res = minifySync('site.js', js, { compress: true, mangle: true });
if (res.errors?.length) throw new Error(res.errors.map((e) => e.message).join('\n'));
writeFileSync(jsPath, res.code);
console.log('site.js', size(Buffer.byteLength(js)), '→', size(Buffer.byteLength(res.code)));
