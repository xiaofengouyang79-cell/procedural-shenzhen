// 无头 Chrome 冒烟测试：真实启动页面，验证参数生效、Seed 可复现、镜头与日夜切换。
// 用法：先 `npm run dev`，再 `npm test`（或 node tests/smoke.mjs [url]）
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const URL = process.argv[2] || 'http://127.0.0.1:5173/';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SHOTS = path.resolve('tests/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1600,900']
});
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const frames = (n = 3) => page.evaluate((k) => new Promise((res) => {
  let i = 0;
  const step = () => (++i >= k ? res() : requestAnimationFrame(step));
  requestAnimationFrame(step);
}), n);
const shot = async (name) => { await frames(3); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
const measure = () => page.evaluate(() => {
  const { city } = window.__SZ;
  const h = city.terrain.heights;
  let max = -1e9, water = 0;
  for (let i = 0; i < h.length; i++) { if (h[i] > max) max = h[i]; if (h[i] < 0) water++; }
  const fp = city.fingerprint();
  let roadVerts = 0;
  city.roads.group.traverse((o) => { if (o.geometry) roadVerts += o.geometry.attributes.position.count; });
  return {
    ...city.stats, terrainMax: +max.toFixed(2), waterCells: water,
    fp: fp.hash, instances: fp.instances, roadVerts,
    night: +city.lighting.L.night.toFixed(3),
    sunY: +city.lighting.L.sunDir.y.toFixed(3),
    fog: city.scene.fog.color.getHexString(),
    treeCount: city.vegetation.meshes.broad.count + city.vegetation.meshes.conifer.count,
    mangrove: city.vegetation.meshes.mangrove.count
  };
});

const t0 = Date.now();
await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
await page.waitForFunction('window.__SZ && window.__SZ.ready', { timeout: 120000 });
await frames(3);
const base = await measure();
const DEFS = await page.evaluate(() => Object.fromEntries(window.__SZ.paramDefs.map((i) => [i.key, i.def])));
console.log('首屏生成耗时(ms):', Date.now() - t0, JSON.stringify(base));

check('页面加载且无 JS 错误', errors.length === 0, errors.slice(0, 3).join(' | '));
check('建筑数量充足', base.buildings > 800, `${base.buildings} 栋`);
check('地标齐全', base.landmarks >= 10, `${base.landmarks} 处`);
check('植被生成', base.trees > 3000, `${base.trees} 株`);
check('地形有山有海', base.terrainMax > 60 && base.waterCells > 3000, `山高 ${base.terrainMax} / 水域格 ${base.waterCells}`);
await shot('01-overview-day');

// ── 参数真实生效 ──
const setP = (k, v) => page.evaluate(([key, val]) => { window.__SZ.setParam(key, val); return null; }, [k, v]);
const restore = async () => { await page.evaluate(() => { const d = window.__SZ.paramDefs; for (const it of d) window.__SZ.setParam(it.key, it.def); }); };

await setP('density', 0.3); const lowD = await measure();
await setP('density', 1.0); const highD = await measure();
check('城市密度改变建筑数量', lowD.buildings !== highD.buildings && highD.buildings > lowD.buildings, `${lowD.buildings} → ${highD.buildings}`);
await setP('density', DEFS.density);

const h0 = await measure();
await setP('heightScale', 1.6); const h1 = await measure();
check('建筑高度改变天际线', h0.fp !== h1.fp, `指纹 ${h0.fp} → ${h1.fp}`);
await setP('heightScale', DEFS.heightScale);

await setP('greenRatio', 0.0); const g0 = await measure();
await setP('greenRatio', 0.45); const g1 = await measure();
check('绿地比例改变公园数量', g1.parks > g0.parks, `${g0.parks} → ${g1.parks}`);
await setP('greenRatio', DEFS.greenRatio);

await setP('mountainHeight', 0.4); const m0 = await measure();
await setP('mountainHeight', 1.8); const m1 = await measure();
check('山地高度改变山体', m1.terrainMax > m0.terrainMax * 1.8, `${m0.terrainMax} → ${m1.terrainMax}`);
await setP('mountainHeight', DEFS.mountainHeight);

await setP('coastShape', 0.0); const c0 = await measure();
await setP('coastShape', 1.0); const c1 = await measure();
check('海岸线形态改变水域面积', c0.waterCells !== c1.waterCells, `${c0.waterCells} → ${c1.waterCells}`);
await setP('coastShape', DEFS.coastShape);

await setP('blockSize', 44); const b0 = await measure();
await setP('blockSize', 104); const b1 = await measure();
check('街区大小改变街区数量', b0.blocks > b1.blocks, `${b0.blocks} → ${b1.blocks}`);
await setP('blockSize', DEFS.blockSize);

await setP('mainRoadWidth', 6); const r0 = await measure();
await setP('mainRoadWidth', 20); const r1 = await measure();
check('主干道宽度改变道路几何', r0.roadVerts !== r1.roadVerts || r0.fp !== r1.fp, `道路顶点 ${r0.roadVerts} → ${r1.roadVerts}`);
await setP('mainRoadWidth', DEFS.mainRoadWidth);

await setP('mangroveRatio', 0.0); const mg0 = await measure();
await setP('mangroveRatio', 1.0); const mg1 = await measure();
check('红树林比例改变红树林数量', mg1.mangrove > mg0.mangrove, `${mg0.mangrove} → ${mg1.mangrove}`);
await setP('mangroveRatio', DEFS.mangroveRatio);

await setP('vegetationDensity', 0.1); const v0 = await measure();
await setP('vegetationDensity', 1.0); const v1 = await measure();
check('植被密度改变树木数量', v1.treeCount > v0.treeCount, `${v0.treeCount} → ${v1.treeCount}`);
await setP('vegetationDensity', DEFS.vegetationDensity);

await setP('maxBuildings', 600); const mb = await measure();
check('建筑数量上限生效', mb.buildings <= 600, `${mb.buildings} 栋`);
await setP('maxBuildings', DEFS.maxBuildings);

// ── Seed 可复现 ──
await page.evaluate(() => window.__SZ.setSeed('777'));
const s1 = await measure();
await page.evaluate(() => window.__SZ.setSeed('20261112'));
const s2 = await measure();
await page.evaluate(() => window.__SZ.setSeed('777'));
const s3 = await measure();
check('相同 Seed 结果一致', s1.fp === s3.fp && s1.buildings === s3.buildings, `指纹 ${s1.fp} / ${s3.fp}`);
check('不同 Seed 结果不同', s1.fp !== s2.fp, `${s1.fp} vs ${s2.fp}`);
check('地标不随 Seed 改变', s1.landmarks === s2.landmarks);
await page.evaluate(() => window.__SZ.setSeed('20261112'));

// ── 日夜模式 ──
await page.evaluate(() => window.__SZ.setMode('day')); const d1 = await measure();
await page.evaluate(() => window.__SZ.setMode('dusk')); const d2 = await measure();
await shot('02-overview-dusk');
await page.evaluate(() => window.__SZ.setMode('night')); const d3 = await measure();
await shot('03-overview-night');
check('日景/黄昏/夜景光照不同', d1.night < 0.05 && d2.night > 0.2 && d3.night > 0.9 && d1.fog !== d3.fog, `night=${d1.night}/${d2.night}/${d3.night}`);
await page.evaluate(() => window.__SZ.setMode('day'));

// ── 镜头预设 ──
for (const id of ['cbd', 'bay', 'nanshan', 'street', 'mountain']) {
  await page.evaluate((c) => window.__SZ.flyTo(c), id);
  await page.waitForFunction('!window.__SZ.rig.flying', { timeout: 120000 }).catch(() => {});
  const p = await page.evaluate(() => window.__SZ.camera.position.toArray().map((v) => +v.toFixed(1)));
  await shot('04-cam-' + id);
  const want = { cbd: [150, 110, -470], bay: [-520, 74, 520], nanshan: [-730, 150, 250], street: [230, 16, -45], mountain: [1240, 360, 560] }[id];
  const d = Math.hypot(p[0] - want[0], p[1] - want[1], p[2] - want[2]);
  check(`镜头预设 ${id} 平滑到位`, d < 60, `终点 ${p.join(',')}，偏差 ${d.toFixed(0)}`);
}
await page.evaluate(() => window.__SZ.flyTo('overview'));

// ── 图层开关 ──
const vis = await page.evaluate(() => {
  const { city } = window.__SZ;
  window.__SZ.setLayer('buildings', false);
  const a = city.buildings.group.visible;
  window.__SZ.setLayer('buildings', true);
  window.__SZ.setLayer('water', false);
  const b = city.water.water.visible;
  window.__SZ.setLayer('water', true);
  return { a, b, c: city.buildings.group.visible && city.water.water.visible };
});
check('图层可独立显示/隐藏', vis.a === false && vis.b === false && vis.c === true, JSON.stringify(vis));

// ── UI 面板 ──
const ui = await page.evaluate(() => {
  const sliders = document.querySelectorAll('#groups input[type=range]').length;
  const groups = document.querySelectorAll('#groups details.group').length;
  const cams = document.querySelectorAll('#cameras button').length;
  const chips = document.querySelectorAll('#right .chip').length;
  const rects = ['#left', '#right', '#cameras', '#topbar'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [s, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
  return { sliders, groups, cams, chips, rects };
});
check('参数面板完整（5 组 / 30 项）', ui.groups === 5 && ui.sliders === 30, `${ui.groups} 组 / ${ui.sliders} 项`);
check('镜头栏与图层面板齐全', ui.cams >= 7 && ui.chips >= 12, `${ui.cams} 个镜头按钮 / ${ui.chips} 个开关`);
check('面板无重叠', ui.rects.every((a, i) => ui.rects.every((b, j) => i === j || a[1] >= b[3] || b[1] >= a[3] || a[2] >= b[4] || b[2] >= a[4])), JSON.stringify(ui.rects));

// ── 真实滑块交互（DOM 事件） ──
const before = await measure();
await page.evaluate(() => {
  const el = document.querySelector('#p-heightScale');
  el.value = '1.5';
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
});
await frames(3);
const after = await measure();
check('拖动滑块真实改变场景', before.fp !== after.fp, `${before.fp} → ${after.fp}`);
await page.evaluate(() => document.querySelector('#btn-undo').click());
await frames(3);
const undone = await measure();
check('撤销恢复上一状态', undone.fp === before.fp, `${undone.fp}`);

await shot('05-final');
check('全程无 JS 错误', errors.length === 0, errors.slice(0, 5).join(' | '));

await browser.close();
const failed = results.filter((r) => !r.ok);
fs.writeFileSync(path.resolve('tests/report.json'), JSON.stringify({ when: new Date().toISOString(), base, results, errors }, null, 2));
console.log(`\n${results.length - failed.length}/${results.length} 通过，截图在 tests/shots/`);
process.exit(failed.length ? 1 : 0);
