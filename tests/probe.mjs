// 快速探针：加载页面、打印统计、按需截图。用法：node tests/probe.mjs [cam] [mode] [out]
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:5173/';
const cam = process.argv[2] || 'overview';
const mode = process.argv[3] || 'day';
const out = process.argv[4] || `probe-${cam}-${mode}`;
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
fs.mkdirSync('tests/shots', { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1600,900']
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction('window.__SZ && window.__SZ.ready', { timeout: 120000 });
if (mode !== 'day') await page.evaluate((m) => window.__SZ.setMode(m), mode);
if (cam !== 'overview') {
  await page.evaluate((c) => window.__SZ.flyTo(c), cam);
  await page.waitForFunction('!window.__SZ.rig.flying', { timeout: 180000 });
}
const frames = (n) => page.evaluate((k) => new Promise((res) => { let i = 0; const s = () => (++i >= k ? res() : requestAnimationFrame(s)); requestAnimationFrame(s); }), n);
await frames(4);
const st = await page.evaluate(() => ({ ...window.__SZ.stats(), fp: window.__SZ.fingerprint().hash }));
console.log(JSON.stringify(st));
await page.screenshot({ path: path.join('tests/shots', out + '.png') });
if (errors.length) console.log('ERRORS:', errors.slice(0, 5).join(' | '));
await browser.close();
