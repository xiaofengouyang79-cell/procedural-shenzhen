// 深圳空间模型：坐标系 X 向东、Z 向南、Y 向上；1 单位 ≈ 5 米（水平方向做了压缩抽象）。
// 地标与片区位置固定，不随 Seed 变化；Seed 只改变普通建筑、街区细节与植被分布。
import { fbm, smoothstep, clamp } from './rng.js';

export const MAP = { minX: -1300, maxX: 1300, minZ: -900, maxZ: 1000, cell: 10 };
MAP.sizeX = MAP.maxX - MAP.minX;
MAP.sizeZ = MAP.maxZ - MAP.minZ;
MAP.nx = Math.round(MAP.sizeX / MAP.cell) + 1;
MAP.nz = Math.round(MAP.sizeZ / MAP.cell) + 1;
export const SEA_LEVEL = 0;
export const CITY_Y = 2.0; // 城市用地基准高程

/** 深圳湾：椭圆海湾，北岸即深圳湾公园一带 */
export const BAY = { cx: -300, cz: 520, rx: 760, rz: 300 };

/** 山体（梧桐山、塘朗山、银湖山、笔架山、莲花山、大南山） */
export const PEAKS = [
  { name: '梧桐山', x: 1080, z: -230, r: 400, h: 190 },
  { name: '塘朗山', x: -520, z: -540, r: 290, h: 88 },
  { name: '银湖山', x: 250, z: -670, r: 260, h: 62 },
  { name: '笔架山', x: 40, z: -600, r: 170, h: 36 },
  { name: '莲花山', x: 0, z: -400, r: 150, h: 22 },
  { name: '大南山', x: -800, z: 180, r: 170, h: 66 }
];

/**
 * 城市片区。mix = [超高层, 写字楼, 住宅, 商业低层] 权重（会被参数 B 组重新归一化）。
 * rot 为片区路网朝向（度），体现不同片区的肌理差异。
 */
export const DISTRICTS = [
  { id: 'qianhai', name: '前海 · 宝安', cx: -890, cz: -140, hw: 200, hd: 300, rot: -14, block: 1.3, hBase: 30, mix: [0.10, 0.50, 0.22, 0.18], green: 0.16 },
  { id: 'nanshan', name: '南山科技园', cx: -520, cz: -130, hw: 180, hd: 220, rot: 6, block: 1.15, hBase: 24, mix: [0.03, 0.58, 0.24, 0.15], green: 0.12 },
  { id: 'houhai', name: '后海总部基地', cx: -330, cz: 95, hw: 105, hd: 80, rot: 0, block: 0.95, hBase: 52, mix: [0.26, 0.56, 0.06, 0.12], green: 0.08 },
  { id: 'futian', name: '福田 CBD', cx: 0, cz: -70, hw: 210, hd: 220, rot: 0, block: 1.0, hBase: 44, mix: [0.20, 0.60, 0.08, 0.12], green: 0.10 },
  { id: 'luohu', name: '罗湖', cx: 650, cz: 40, hw: 180, hd: 190, rot: 13, block: 0.72, hBase: 30, mix: [0.07, 0.42, 0.32, 0.19], green: 0.06 },
  { id: 'shekou', name: '蛇口', cx: -640, cz: 195, hw: 90, hd: 45, rot: -8, block: 0.85, hBase: 18, mix: [0.0, 0.22, 0.50, 0.28], green: 0.14 },
  { id: 'buji', name: '布吉 · 坂田', cx: 540, cz: -340, hw: 140, hd: 110, rot: 20, block: 0.9, hBase: 20, mix: [0.0, 0.22, 0.60, 0.18], green: 0.10 },
  { id: 'meilin', name: '梅林', cx: 190, cz: -300, hw: 100, hd: 60, rot: -6, block: 0.9, hBase: 20, mix: [0.0, 0.25, 0.58, 0.17], green: 0.12 },
  { id: 'longhua', name: '龙华', cx: -130, cz: -650, hw: 120, hd: 55, rot: 4, block: 0.95, hBase: 22, mix: [0.02, 0.30, 0.50, 0.18], green: 0.12 },
  { id: 'yantian', name: '盐田 · 沙头角', cx: 1100, cz: 150, hw: 95, hd: 85, rot: -20, block: 0.8, hBase: 16, mix: [0.0, 0.20, 0.55, 0.25], green: 0.14 },
  { id: 'xixiang', name: '宝安 · 西乡', cx: -880, cz: -520, hw: 130, hd: 90, rot: -8, block: 0.95, hBase: 18, mix: [0.0, 0.25, 0.52, 0.23], green: 0.12 },
  { id: 'xili', name: '西丽', cx: -230, cz: -360, hw: 110, hd: 80, rot: 9, block: 0.95, hBase: 20, mix: [0.0, 0.34, 0.46, 0.20], green: 0.14 },
  { id: 'huaqiang', name: '华强北', cx: 340, cz: -40, hw: 120, hd: 150, rot: 5, block: 0.78, hBase: 26, mix: [0.02, 0.44, 0.30, 0.24], green: 0.06 }
];

/** 地标：位置固定，造型独立建模 */
export const LANDMARKS = [
  { id: 'pingan', name: '平安金融中心', sub: '599 m', x: 70, z: -25, reserve: 26, labelY: 128 },
  { id: 'civic', name: '深圳市民中心', sub: '大鹏展翅屋顶', x: 0, z: -250, reserve: 48, labelY: 26 },
  { id: 'cocoon', name: '深圳湾体育中心', sub: '春茧', x: -345, z: 192, reserve: 40, labelY: 30 },
  { id: 'tencent', name: '腾讯滨海大厦', sub: '双塔连廊', x: -470, z: 30, reserve: 30, labelY: 62 },
  { id: 'chunsun', name: '华润大厦', sub: '春笋 392 m', x: -320, z: 140, reserve: 20, labelY: 86 },
  { id: 'diwang', name: '地王大厦', sub: '384 m', x: 610, z: 60, reserve: 24, labelY: 86 },
  { id: 'kk100', name: '京基 100', sub: '442 m', x: 700, z: 45, reserve: 22, labelY: 96 },
  { id: 'qianhai', name: '前海世茂大厦', sub: '扭转塔楼', x: -900, z: -150, reserve: 22, labelY: 72 },
  { id: 'bridge', name: '深圳湾大桥', sub: '跨海通道', x: -262, z: 520, reserve: 0, labelY: 40 },
  { id: 'lotus', name: '莲花山', sub: '山顶广场', x: 0, z: -400, reserve: 16, labelY: 34 }
];

/** 市民中心广场（开放空间，不放建筑） */
export const PLAZAS = [
  { x: 0, z: -196, hw: 42, hd: 26, kind: 'civic' },
  { x: -345, z: 152, hw: 22, hd: 14, kind: 'bay' }
];

/**
 * 水域场：>0 为水域，数值近似「离岸距离 / 300」。
 * 深圳湾是海湾（不是穿城河流）：椭圆海湾 + 西侧珠江口 + 东侧沙头角湾，南岸为香港山体。
 */
export function waterField(x, z, p, seed) {
  const wob = (fbm(x * 0.0035, z * 0.0035, seed + 7, 3) - 0.5) * 0.55 * p.coastShape;
  // 深圳湾
  const bx = (x - BAY.cx) / BAY.rx, bz = (z - BAY.cz) / BAY.rz;
  const bay = 1 - Math.sqrt(bx * bx + bz * bz) + wob;
  // 西侧珠江口（前海西岸）
  const xw = -1010 + 46 * Math.sin(z * 0.004) + wob * 180;
  const west = Math.min((xw - x) / 300, (z + 380) / 300);
  // 东侧沙头角湾
  const xe = 1205 + 30 * Math.sin(z * 0.006) + wob * 150;
  const east = Math.min((x - xe) / 300, (z - 40) / 300);
  return Math.max(bay, west, east);
}

/** 山体高度贡献（不含海域） */
export function mountainField(x, z, p, seed) {
  let h = 0;
  for (const pk of PEAKS) {
    const d = Math.hypot(x - pk.x, z - pk.z) / pk.r;
    if (d >= 1) continue;
    const f = Math.pow(1 - d, 1.7);
    // 山脊噪声让山体不是规则圆锥
    const n = 0.62 + 0.75 * fbm(x * 0.006, z * 0.006, seed + 31, 4);
    h += pk.h * f * n;
  }
  // 北部远山带
  const north = smoothstep(-700, -900, z);
  if (north > 0) h += north * 85 * (0.35 + 0.9 * ridgedMask(x, z, seed));
  // 东部山脉（梧桐山一带）
  const east = smoothstep(930, 1260, x) * smoothstep(120, -160, z);
  if (east > 0) h += east * 70 * (0.3 + 0.9 * ridgedMask(x + 300, z, seed));
  // 南岸香港山体
  const south = smoothstep(800, 900, z);
  if (south > 0) h += south * 58 * (0.3 + 0.9 * ridgedMask(x, z + 500, seed));
  return h * p.mountainHeight;
}

function ridgedMask(x, z, seed) {
  let amp = 0.5, f = 1, sum = 0, norm = 0;
  for (let i = 0; i < 4; i++) {
    const n = 1 - Math.abs(fbm(x * 0.004 * f, z * 0.004 * f, seed + 91 + i * 13, 1) * 2 - 1);
    sum += amp * n * n; norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

/** 地形高程：城市用地基本平坦，山地自然起伏，海床向深处下降 */
export function terrainHeight(x, z, p, seed) {
  const w = waterField(x, z, p, seed);
  const m = mountainField(x, z, p, seed);
  if (w > 0) {
    // 海床
    const depth = clamp(w * 300, 0, 400) * 0.3;
    return -Math.min(30, depth) - m * 0.15;
  }
  const shore = smoothstep(0, 34, -w * 300);
  const micro = (fbm(x * 0.012, z * 0.012, seed + 5, 3) - 0.5) * 2.4 * p.terrainRoughness * clamp(m / 14, 0, 1);
  const rough = m * (0.75 + 0.5 * p.terrainRoughness * (fbm(x * 0.02, z * 0.02, seed + 77, 3) - 0.3));
  return CITY_Y * shore + Math.max(0, rough) + micro + (m > 2 ? 0 : 0);
}
