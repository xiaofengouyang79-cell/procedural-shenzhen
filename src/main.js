import * as THREE from 'three';
import { CityManager } from './generators/CityManager.js';
import { CameraRig } from './scene/CameraRig.js';
import { defaultParams, PARAM_GROUPS, CAMERA_PRESETS, TIME_PRESETS, ALL_PARAMS } from './core/params.js';
import { buildParamPanel, buildChips } from './ui/controls.js';
import { Labels } from './ui/labels.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#scene');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 6, 14000);
const city = new CityManager(scene, renderer);
const rig = new CameraRig(camera, canvas);

let params = defaultParams();
let seed = '20261112';
let mode = 'day';
const history = [];
let regenTimer = null;
let pendingCommit = false;

let labels = { visible: true, setAnchors() {}, update() {} };

// ── 生成调度（节流，避免拖动滑块时卡顿） ──
function regenerate(force = false) {
  if (regenTimer) { cancelAnimationFrame(regenTimer); regenTimer = null; }
  const st = city.regenerate(params, seed);
  if (force) labels.setAnchors(city.landmarks.anchors);
  refreshInfo(st);
  return st;
}
function scheduleRegen() {
  setStatus('生成中…', true);
  if (regenTimer) return;
  regenTimer = requestAnimationFrame(() => { regenTimer = null; regenerate(); });
}
function setStatus(text, busy) {
  const el = $('#status');
  el.textContent = text;
  el.classList.toggle('busy', !!busy);
}

function pushHistory() {
  history.push({ params: { ...params }, seed, mode });
  if (history.length > 60) history.shift();
}

// ── 信息面板 ──
function refreshInfo(st) {
  const s = st || city.stats;
  const modeLabel = TIME_PRESETS[mode] ? TIME_PRESETS[mode].label : '自定义';
  const rows = [
    ['当前城市', '深圳'],
    ['随机种子', String(seed)],
    ['建筑数量', s.buildings.toLocaleString() + ' 栋'],
    ['地标数量', s.landmarks + ' 处'],
    ['街区 / 公园', `${s.blocks} / ${s.parks}`],
    ['植被', s.trees.toLocaleString() + ' 株'],
    ['场景模式', modeLabel],
    ['生成状态', `已完成 · ${Math.max(1, s.ms)} ms`]
  ];
  $('#info').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd data-k="${k}">${v}</dd>`).join('');
  setStatus(`已生成 · ${s.ms} ms`, false);
}

// ── 左侧参数面板 ──
const panel = buildParamPanel($('#groups'), PARAM_GROUPS, params, {
  onInput(key, v) {
    if (!pendingCommit) { pushHistory(); pendingCommit = true; }
    params[key] = v;
    if (key === 'time') { mode = matchMode(params.time); syncMode(); }
    scheduleRegen();
  },
  onCommit() {
    pendingCommit = false;
  }
});

// ── 顶部工具栏 ──
const seedInput = $('#seed');
function setSeed(v, record = true) {
  const s = String(v).trim() || '20261112';
  if (record) pushHistory();
  seed = s;
  seedInput.value = s;
  regenerate(true);
}
seedInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') setSeed(seedInput.value); });
seedInput.addEventListener('blur', () => { if (seedInput.value.trim() !== String(seed)) setSeed(seedInput.value); });
$('#btn-random').addEventListener('click', () => setSeed(Math.floor(Math.random() * 1e8)));
$('#btn-gen').addEventListener('click', () => { pushHistory(); regenerate(true); });
$('#btn-undo').addEventListener('click', () => {
  const h = history.pop();
  if (!h) return;
  params = { ...h.params }; seed = h.seed; mode = h.mode;
  seedInput.value = String(seed);
  panel.setAll(params);
  syncMode();
  regenerate(true);
});
$('#btn-reset').addEventListener('click', () => {
  pushHistory();
  params = defaultParams();
  mode = matchMode(params.time);
  panel.setAll(params);
  syncMode();
  regenerate(true);
});

function matchMode(t) {
  for (const [k, v] of Object.entries(TIME_PRESETS)) if (Math.abs(v.time - t) < 0.06) return k;
  return 'custom';
}
function syncMode() {
  document.querySelectorAll('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
}
document.querySelectorAll('#mode button').forEach((b) => {
  b.addEventListener('click', () => {
    const m = b.dataset.mode;
    if (m === mode) return;
    pushHistory();
    mode = m;
    params.time = TIME_PRESETS[m].time;
    panel.set('time', params.time);
    syncMode();
    regenerate();
  });
});
$('#btn-panels').addEventListener('click', () => document.body.classList.toggle('hide-panels'));
$('#btn-full').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
});

// ── 右侧图层 / 动态 ──
const LAYERS = [
  { key: 'buildings', label: '建筑', on: true }, { key: 'roads', label: '道路', on: true },
  { key: 'terrain', label: '地形', on: true }, { key: 'water', label: '水体', on: true },
  { key: 'vegetation', label: '植被', on: true }, { key: 'lights', label: '城市灯光', on: true },
  { key: 'labels', label: '地标标记', on: true }
];
const layerChips = buildChips($('#layers'), LAYERS, {
  onToggle(key, on) {
    city.setLayer(key, on);
    if (key === 'labels') labels.visible = on;
  }
});
const FX = [
  { key: 'cars', label: '车流', on: true }, { key: 'boats', label: '船只', on: true },
  { key: 'waves', label: '水面波动', on: true }, { key: 'clouds', label: '云层', on: true },
  { key: 'orbit', label: '自动环绕', on: false }
];
const fx = { cars: true, boats: true, waves: true, clouds: true, orbit: false };
buildChips($('#dynamics'), FX, {
  onToggle(key, on) {
    fx[key] = on;
    if (key === 'cars' || key === 'boats') city.dynamics.enabled[key] = on;
    if (key === 'orbit') rig.controls.autoRotate = on;
    if (key === 'waves') city.water.uniforms.uWave.value = on ? 1 : 0;
    if (key === 'clouds') city.lighting.skyUniforms.uTime.value = 0;
  }
});
city.dynamics.enabled = { cars: true, boats: true };

// ── 底部镜头预设 ──
const camBar = $('#cameras');
CAMERA_PRESETS.forEach((c) => {
  const b = document.createElement('button');
  b.textContent = c.label;
  b.dataset.cam = c.id;
  b.addEventListener('click', () => flyToPreset(c.id));
  camBar.appendChild(b);
});
const sep = document.createElement('span');
sep.className = 'sep';
camBar.appendChild(sep);
const reset = document.createElement('button');
reset.textContent = '重置镜头';
reset.dataset.cam = 'reset';
reset.addEventListener('click', () => flyToPreset('overview'));
camBar.appendChild(reset);

function flyToPreset(id) {
  const c = CAMERA_PRESETS.find((q) => q.id === id) || CAMERA_PRESETS[0];
  rig.flyTo(c.pos, c.target);
  camBar.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.cam === id));
}
rig.controls.addEventListener('start', () => camBar.querySelectorAll('button').forEach((b) => b.classList.remove('on')));

// ── 尺寸自适应 ──
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// ── 首次生成 ──
const first = regenerate(true);
labels = new Labels($('#labels'), city.landmarks.anchors);
const ov = CAMERA_PRESETS[0];
camera.position.set(...ov.pos);
rig.controls.target.set(...ov.target);
rig.controls.update();
camBar.querySelector('button').classList.add('on');

// ── 主循环 ──
let last = performance.now();
let time = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (fx.clouds) time += dt;
  rig.update(dt);
  city.update(dt, time, camera, rig.controls.target);
  renderer.render(scene, camera);
  labels.update(camera, window.innerWidth, window.innerHeight);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ── 调试 / 自动化测试钩子 ──
window.__SZ = {
  ready: true,
  city, rig, camera, renderer, scene,
  get params() { return params; },
  get seed() { return seed; },
  setParam(key, v) { params[key] = v; panel.set(key, v); if (key === 'time') { mode = matchMode(v); syncMode(); } return regenerate(); },
  setSeed(v) { setSeed(v, false); return city.stats; },
  regenerate,
  setMode(m) { mode = m; params.time = TIME_PRESETS[m].time; panel.set('time', params.time); syncMode(); return regenerate(); },
  flyTo: flyToPreset,
  setLayer(k, on) { const b = layerChips[k]; if (b && b.classList.contains('on') !== on) b.click(); return city.layers[k]; },
  fingerprint: () => city.fingerprint(),
  stats: () => ({ ...city.stats }),
  paramDefs: ALL_PARAMS
};
void first;
