// 多镜头探针：一次会话拍多张。用法：node tests/shots.mjs name:cam:mode ...
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';

const URL = process.env.URL || 'http://127.0.0.1:5173/';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
fs.mkdirSync('tests/shots', { recursive: true });
const jobs = process.argv.slice(2).map((s) => s.split(':'));

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1600,900']
});
const page = await browser.newPage();
const [VW, VH] = (process.env.VIEW || '1600x900').split('x').map(Number);
await page.setViewport({ width: VW, height: VH });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction('window.__SZ && window.__SZ.ready', { timeout: 120000 });
const frames = (n) => page.evaluate((k) => new Promise((res) => { let i = 0; const s = () => (++i >= k ? res() : requestAnimationFrame(s)); requestAnimationFrame(s); }), n);

for (const [name, cam, mode, hide, js] of jobs) {
  if (mode && mode !== 'keep') await page.evaluate((m) => window.__SZ.setMode(m), mode);
  if (cam && cam !== 'keep') {
    if (cam.includes('>')) {
      const [p, t] = cam.split('>').map((s) => s.split(',').map(Number));
      await page.evaluate(([a, b]) => window.__SZ.rig.flyTo(a, b, 0.6), [p, t]);
    } else {
      await page.evaluate((c) => window.__SZ.flyTo(c), cam);
    }
    await page.waitForFunction('!window.__SZ.rig.flying', { timeout: 180000 });
  }
  if (hide === 'clean') await page.evaluate(() => document.body.classList.add('hide-panels'));
  if (hide === 'ui') await page.evaluate(() => document.body.classList.remove('hide-panels'));
  if (js) await page.evaluate(js);
  await frames(4);
  await page.screenshot({ path: path.join('tests/shots', name + '.png') });
  console.log('shot', name);
}
if (errors.length) console.log('ERRORS:', errors.slice(0, 5).join(' | '));
await browser.close();
