import * as THREE from 'three';
import { RNG, clamp } from '../core/rng.js';
import { MAP, DISTRICTS, LANDMARKS, PLAZAS, BAY, CITY_Y } from '../core/layout.js';
import { QuadBatch } from '../core/geo.js';
import { OCC } from '../core/occupancy.js';

const C = (hex) => new THREE.Color(hex);
const COL = {
  asphalt: C(0x4a4d52), asphaltMain: C(0x40434a), arterial: C(0x3a3d44),
  sidewalk: C(0xd9d5c9), median: C(0x6f9a55),
  lot: C(0xbfb9a8), lotDark: C(0xb3ad9c),
  park: C(0x86a865), parkPath: C(0xdcd3bb),
  plaza: C(0xddd6c4), promenade: C(0xe3dcc9), greenbelt: C(0x7aa55b)
};

/**
 * 道路与街区规划：
 *  1) 主干道（深南大道 / 滨海大道 / 北环大道 等）作为「额外道路线」插入各片区路网，
 *     保证主干道永远落在街区之间，不会把街区劈成两半；
 *  2) 各片区按自身朝向与街区尺度生成路网，道路遇山、遇水、遇地标自动断开；
 *  3) 片区之间用低密度蔓延街区填充；
 *  4) 输出 blocks（供建筑与植被使用）与 arterials（供车流使用）。
 */
export class RoadGenerator {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'roads';
    this.mesh = null;
    this.blocks = [];
    this.arterials = [];
    this.coast = [];
    this.stats = { roads: 0, blocks: 0, parks: 0, plazas: 0 };
  }

  generate(p, seed, terrain, occ) {
    const rng = new RNG(seed).fork('roads');
    const batch = new QuadBatch();
    this.blocks = [];
    this.arterials = [];
    this.coast = [];
    this.stats = { roads: 0, blocks: 0, parks: 0, plazas: 0 };

    // 地标与广场预留
    for (const l of LANDMARKS) if (l.reserve > 0) occ.markRect(l.x, l.z, l.reserve * 2, l.reserve * 2, 0, OCC.RESERVED);
    for (const s of PLAZAS) occ.markRect(s.x, s.z, s.hw * 2, s.hd * 2, 0, OCC.RESERVED);

    const shore = this._shoreLine(terrain);
    this.coast = shore;
    const art = this._arterialDefs(p, shore);
    for (const a of art) this._drawArterial(a, batch, terrain, occ);

    DISTRICTS.forEach((d, di) => this._district(d, di, p, rng.fork(d.id), terrain, occ, batch));
    this._sprawl(p, rng.fork('sprawl'), terrain, occ, batch);
    this._coastal(shore, batch, terrain);

    const g = batch.build();
    if (!this.mesh) {
      this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0 }));
      this.mesh.receiveShadow = true;
      this.group.add(this.mesh);
    } else {
      this.mesh.geometry.dispose();
      this.mesh.geometry = g;
    }
    return this;
  }

  /** 深圳湾北岸岸线：逐列扫描找到水陆交界 */
  _shoreLine(terrain) {
    const pts = [];
    for (let x = BAY.cx - 640; x <= BAY.cx + 720; x += 20) {
      let z = null;
      for (let zz = 80; zz <= 640; zz += 5) {
        if (terrain.heightAt(x, zz) < 0.5) { z = zz; break; }
      }
      if (z !== null) pts.push([x, z]);
    }
    // 平滑
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      let s = 0, n = 0;
      for (let k = -2; k <= 2; k++) {
        const q = pts[i + k];
        if (q) { s += q[1]; n++; }
      }
      out.push([pts[i][0], s / n]);
    }
    return out;
  }

  _arterialDefs(p, shore) {
    const line = (x1, z1, x2, z2) => {
      const n = Math.max(2, Math.round(Math.hypot(x2 - x1, z2 - z1) / 20));
      const pts = [];
      for (let i = 0; i <= n; i++) pts.push([x1 + ((x2 - x1) * i) / n, z1 + ((z2 - z1) * i) / n]);
      return pts;
    };
    const mw = p.mainRoadWidth;
    const defs = [
      { name: '深南大道', pts: line(-1000, -45, 900, -45), w: mw * 1.25, median: true },
      { name: '北环大道', pts: line(-850, -292, 800, -292), w: mw * 1.1, median: true },
      { name: '红荔路', pts: line(-330, -205, 520, -205), w: mw * 0.9 },
      { name: '彩田路', pts: line(140, -330, 140, 200), w: mw },
      { name: '南海大道', pts: line(-470, -380, -470, 190), w: mw },
      { name: '宝安大道', pts: line(-840, -400, -840, 120), w: mw },
      { name: '沿江高速', pts: line(-958, -360, -958, 300), w: mw }
    ];
    // 滨海大道：沿深圳湾北岸内侧
    const coast = shore.filter((q) => q[0] >= -700 && q[0] <= 420).map((q) => [q[0], q[1] - 54]);
    if (coast.length > 3) defs.push({ name: '滨海大道', pts: coast, w: mw * 1.15, median: true });
    return defs;
  }

  _drawArterial(a, batch, terrain, occ) {
    const runs = this._runs(a.pts, (x, z) => terrain.buildable(x, z) && occ.get(x, z) !== OCC.RESERVED);
    const y = CITY_Y + 0.55;
    for (const run of runs) {
      batch.strip(run, a.w, COL.arterial, () => y);
      if (a.median) batch.strip(run, 1.6, COL.median, () => y + 0.06);
      this._markRun(run, a.w + 5, OCC.ARTERIAL, 255, occ);
      this.stats.roads += run.length - 1;
    }
    if (runs.length) this.arterials.push({ name: a.name, pts: runs, w: a.w });
  }

  /** 把折线切成若干「可用」连续段 */
  _runs(pts, valid) {
    const runs = [];
    let cur = [];
    for (const q of pts) {
      if (valid(q[0], q[1])) cur.push(q);
      else { if (cur.length > 1) runs.push(cur); cur = []; }
    }
    if (cur.length > 1) runs.push(cur);
    return runs;
  }

  _markRun(run, w, v, owner, occ) {
    for (let i = 0; i < run.length - 1; i++) {
      const a = run[i], b = run[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const rot = Math.atan2(b[1] - a[1], b[0] - a[0]);
      occ.markRect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, len, w, rot, v, owner, 0);
    }
  }

  _district(d, di, p, rng, terrain, occ, batch) {
    const cs = p.cityScale;
    const rot = ((d.rot * Math.PI) / 180) * (0.45 + 0.55 * p.regularity) + (rng.next() - 0.5) * (1 - p.regularity) * 0.5;
    const hw = d.hw * cs, hd = d.hd * cs;
    const bs = p.blockSize * d.block;
    const nu = Math.max(1, Math.round((2 * hw) / bs)), nv = Math.max(1, Math.round((2 * hd) / bs));
    const bu = (2 * hw) / nu, bv = (2 * hd) / nv;
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const toW = (u, v) => [d.cx + u * cos - v * sin, d.cz + u * sin + v * cos];

    const uLines = [], vLines = [];
    for (let i = 0; i <= nu; i++) {
      const main = i % 3 === 0;
      const skip = !main && p.roadDensity < 0.62 && i % 2 === 1;
      if (!skip) uLines.push({ pos: -hw + i * bu, w: main ? p.mainRoadWidth : p.secondaryRoadWidth, main });
    }
    for (let j = 0; j <= nv; j++) {
      const main = j % 3 === 0;
      const skip = !main && p.roadDensity < 0.62 && j % 2 === 1;
      if (!skip) vLines.push({ pos: -hd + j * bv, w: main ? p.mainRoadWidth : p.secondaryRoadWidth, main });
    }

    uLines.sort((a, b) => a.pos - b.pos);
    vLines.sort((a, b) => a.pos - b.pos);

    // 绘制路网（主干道由 _drawArterial 绘制，可与片区路网正交相交）
    const drawLine = (L, alongU) => {
      const pts = [];
      const half = alongU ? hd : hw, step = 14;
      for (let s = -half; s <= half + 0.01; s += step) pts.push(alongU ? toW(L.pos, s) : toW(s, L.pos));
      const runs = this._runs(pts, (x, z) => {
        if (!terrain.buildable(x, z)) return false;
        const o = occ.get(x, z);
        if (o === OCC.RESERVED || o === OCC.LOT || o === OCC.PARK) return false;
        if (o === OCC.ROAD && occ.ownerAt(x, z) !== di) return false;
        return true;
      });
      const y = CITY_Y + (L.main ? 0.45 : 0.3);
      for (const run of runs) {
        batch.strip(run, L.w, L.main ? COL.asphaltMain : COL.asphalt, () => y);
        if (L.main) batch.strip(run, 0.8, COL.median, () => y + 0.05);
        this._markRun(run, L.w + 1, OCC.ROAD, di, occ);
        this.stats.roads += run.length - 1;
      }
    };
    for (const L of uLines) drawLine(L, true);
    for (const L of vLines) drawLine(L, false);

    // 街区
    for (let i = 0; i < uLines.length - 1; i++) {
      for (let j = 0; j < vLines.length - 1; j++) {
        const u0 = uLines[i].pos + uLines[i].w / 2, u1 = uLines[i + 1].pos - uLines[i + 1].w / 2;
        const v0 = vLines[j].pos + vLines[j].w / 2, v1 = vLines[j + 1].pos - vLines[j + 1].w / 2;
        if (u1 - u0 < 16 || v1 - v0 < 16) continue;
        const br = rng.fork(`b${i}-${j}`);
        this._block(d, di, toW, rot, (u0 + u1) / 2, (v0 + v1) / 2, u1 - u0, v1 - v0, br, p, terrain, occ, batch, hw, hd);
      }
    }
  }

  _block(d, di, toW, rot, uc, vc, w, dep, rng, p, terrain, occ, batch, hw, hd, sprawl = false) {
    // 收缩到全部可建为止（靠山、靠水的街区自动变小或放弃）
    let bw = w, bd = dep, ok = false;
    for (let it = 0; it < 4; it++) {
      ok = true;
      for (let a = -1; a <= 1 && ok; a++) {
        for (let b = -1; b <= 1 && ok; b++) {
          const [x, z] = toW(uc + (a * bw) / 2 - Math.sign(a) * 3, vc + (b * bd) / 2 - Math.sign(b) * 3);
          const o = occ.get(x, z);
          // 主干道走廊允许穿过街区（由建筑级占用检测避让），其余一律不得占用
          if (!terrain.buildable(x, z) || (o !== OCC.FREE && o !== OCC.ARTERIAL)) ok = false;
        }
      }
      if (ok) break;
      bw *= 0.82; bd *= 0.82;
      if (bw < 16 || bd < 16) break;
    }
    if (!ok || bw < 16 || bd < 16) return null;
    const [cx, cz] = toW(uc, vc);
    const r = rng.next();
    const core = clamp(1 - Math.hypot(uc / hw, vc / hd), 0, 1);
    const parkP = clamp(p.greenRatio * (0.7 + d.green * 2.2), 0, 0.6);
    const plazaP = p.plazaRatio * (0.6 + core * 1.2);
    let type = 'build';
    if (r < parkP) type = 'park';
    else if (r < parkP + plazaP) type = 'plaza';
    const blk = { district: d.id, di, cx, cz, w: bw, d: bd, rot, type, core, u: uc, v: vc, sprawl, seed: rng.int(0, 1e9) };
    this.blocks.push(blk);
    this._blockGround(blk, batch);
    occ.markRect(cx, cz, bw, bd, rot, type === 'park' ? OCC.PARK : OCC.LOT, di, 0);
    this.stats.blocks++;
    if (type === 'park') this.stats.parks++;
    if (type === 'plaza') this.stats.plazas++;
    return blk;
  }

  _blockGround(blk, batch) {
    const y = CITY_Y + 0.4;
    const sw = 1.5;
    const c = Math.cos(blk.rot), s = Math.sin(blk.rot);
    const at = (lx, lz) => [blk.cx + lx * c - lz * s, blk.cz + lx * s + lz * c];
    const hw = blk.w / 2, hd = blk.d / 2;
    const base = blk.type === 'park' ? COL.park : blk.type === 'plaza' ? COL.plaza : (blk.sprawl ? COL.lotDark : COL.lot);
    const [mx, mz] = at(0, 0);
    batch.rect(mx, mz, blk.w - sw * 2, blk.d - sw * 2, blk.rot, y, base);
    // 人行道边框
    const edge = (lx, lz, w, d) => { const [x, z] = at(lx, lz); batch.rect(x, z, w, d, blk.rot, y + 0.02, COL.sidewalk); };
    edge(0, -hd + sw / 2, blk.w, sw); edge(0, hd - sw / 2, blk.w, sw);
    edge(-hw + sw / 2, 0, sw, blk.d - sw * 2); edge(hw - sw / 2, 0, sw, blk.d - sw * 2);
    if (blk.type === 'park') {
      // 公园步道
      const [px, pz] = at(0, 0);
      batch.rect(px, pz, blk.w - sw * 2 - 2, 1.4, blk.rot, y + 0.03, COL.parkPath);
      const [qx, qz] = at(0, 0);
      batch.rect(qx, qz, 1.4, blk.d - sw * 2 - 2, blk.rot, y + 0.03, COL.parkPath);
      const [ox, oz] = at(-hw * 0.45, -hd * 0.4);
      batch.disc(ox, oz, Math.min(blk.w, blk.d) * 0.12, y + 0.035, COL.plaza, 16);
    } else if (blk.type === 'plaza') {
      const [px, pz] = at(0, 0);
      batch.disc(px, pz, Math.min(blk.w, blk.d) * 0.3, y + 0.03, COL.parkPath, 28);
    }
  }

  /** 片区之间的低密度蔓延街区 */
  _sprawl(p, rng, terrain, occ, batch) {
    const step = p.blockSize * (1.5 - 0.45 * p.roadDensity) * (0.85 + 0.15 * p.cityScale);
    const rot = 0.06 * (1 - p.regularity);
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const ext = Math.hypot(MAP.sizeX, MAP.sizeZ) / 2;
    const n = Math.ceil(ext / step);
    const toW = (u, v) => [u * cos - v * sin, v * cos + u * sin];
    const free = (x, z) => {
      if (x < MAP.minX + 30 || x > MAP.maxX - 30 || z < MAP.minZ + 30 || z > MAP.maxZ - 30) return false;
      if (!terrain.buildable(x, z)) return false;
      return occ.get(x, z) === OCC.FREE;
    };
    // 蔓延区道路
    const w = Math.max(3, p.secondaryRoadWidth * 0.72);
    for (let k = -n; k <= n; k++) {
      for (const alongU of [true, false]) {
        const pts = [];
        for (let s = -ext; s <= ext; s += 16) pts.push(alongU ? toW(k * step, s) : toW(s, k * step));
        const runs = this._runs(pts, free);
        for (const run of runs) {
          batch.strip(run, w, COL.asphalt, () => CITY_Y + 0.28);
          this._markRun(run, w + 1, OCC.ROAD, 200, occ);
          this.stats.roads += run.length - 1;
        }
      }
    }
    const fake = { id: 'sprawl', green: 0.1 };
    for (let i = -n; i < n; i++) {
      for (let j = -n; j < n; j++) {
        const uc = (i + 0.5) * step, vc = (j + 0.5) * step;
        const [cx, cz] = toW(uc, vc);
        if (cx < MAP.minX + 40 || cx > MAP.maxX - 40 || cz < MAP.minZ + 40 || cz > MAP.maxZ - 40) continue;
        // 距最近片区的归一化距离
        let best = 9;
        for (const d of DISTRICTS) {
          const dd = Math.hypot((cx - d.cx) / (d.hw * p.cityScale), (cz - d.cz) / (d.hd * p.cityScale));
          if (dd < best) best = dd;
        }
        if (best < 1.02) continue;
        const r = rng.fork(`s${i}-${j}`);
        const prob = clamp(1.25 - best * 0.5, 0.15, 0.95) * p.density;
        if (r.next() > prob) continue;
        const blk = this._block(fake, 200, toW, rot, uc, vc, step - w - 1, step - w - 1, r, p, terrain, occ, batch, step, step, true);
        if (blk) { blk.core = clamp(1.1 - best * 0.5, 0, 0.6); blk.near = best; }
      }
    }
  }

  /** 滨海：绿带 + 步行道 */
  _coastal(shore, batch, terrain) {
    if (shore.length < 4) return;
    const belt = shore.map((q) => [q[0], q[1] - 30]);
    const walk = shore.map((q) => [q[0], q[1] - 11]);
    const yFn = (x, z) => terrain.heightAt(x, z) + 0.18;
    batch.strip(belt, 34, COL.greenbelt, yFn);
    batch.strip(walk, 3.2, COL.promenade, (x, z) => terrain.heightAt(x, z) + 0.26);
  }
}
