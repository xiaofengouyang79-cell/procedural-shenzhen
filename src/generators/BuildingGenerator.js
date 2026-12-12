import * as THREE from 'three';
import { RNG, clamp } from '../core/rng.js';
import { CITY_Y, DISTRICTS } from '../core/layout.js';
import { OCC } from '../core/occupancy.js';
import { createFacadeMaterial, FACADE_STYLES } from '../scene/facade.js';

const STYLE_KEYS = ['curtain', 'curtainDark', 'band', 'fin', 'residential', 'residentialWarm', 'tech', 'retail', 'plain'];
const CAP = 7000; // 每个立面风格的实例上限

const TINTS = {
  office: [0xffffff, 0xe8eef2, 0xdde6ee, 0xf2efe8, 0xcfd8e0, 0xe9e4da],
  res: [0xffffff, 0xf3ece0, 0xe8ddd0, 0xf0e6d8, 0xe2e6e6],
  retail: [0xffffff, 0xf4efe6, 0xe6e9ec]
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

/**
 * 建筑生成：按街区类型生成体量，全部走 InstancedMesh（每种立面风格一个批次）。
 * 退台、裙楼、屋顶机房通过叠加实例实现，超高层另有收分与塔尖。
 */
export class BuildingGenerator {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'buildings';
    this.meshes = {};
    this.materials = {};
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    for (const key of STYLE_KEYS) {
      const mat = createFacadeMaterial(FACADE_STYLES[key]);
      const mesh = new THREE.InstancedMesh(geo, mat, CAP);
      mesh.count = 0;
      mesh.setColorAt(0, new THREE.Color(0xffffff));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = 'bld-' + key;
      this.meshes[key] = mesh;
      this.materials[key] = mat;
      this.group.add(mesh);
    }
    this.stats = { buildings: 0, parts: 0, supertall: 0, office: 0, residential: 0, commercial: 0 };
  }

  generate(p, seed, terrain, occ, blocks) {
    const counts = {};
    for (const k of STYLE_KEYS) counts[k] = 0;
    const rng = new RNG(seed).fork('buildings');
    const candidates = [];

    for (const blk of blocks) {
      if (blk.type !== 'build') continue;
      const r = new RNG(blk.seed);
      const d = DISTRICTS.find((q) => q.id === blk.district) || { hBase: 18, mix: [0, 0.2, 0.6, 0.2] };
      const W = blk.w - 4.5, D = blk.d - 4.5;
      if (W < 10 || D < 10) continue;
      // 类型权重：参数 B 组与片区自身性格各占一半
      let gS = p.supertallRatio, gO = p.officeRatio, gR = p.residentialRatio;
      const gSum = gS + gO + gR;
      if (gSum > 0.98) { gS *= 0.98 / gSum; gO *= 0.98 / gSum; gR *= 0.98 / gSum; }
      const gC = 1 - gS - gO - gR;
      const mix = [
        0.45 * gS + 0.55 * d.mix[0],
        0.45 * gO + 0.55 * d.mix[1],
        0.45 * gR + 0.55 * d.mix[2],
        0.45 * gC + 0.55 * d.mix[3]
      ];
      if (blk.sprawl) { mix[0] = 0; mix[1] *= 0.5; mix[2] += 0.4; mix[3] *= 0.7; }
      const sum = mix.reduce((a, b) => a + b, 0);
      const pick = r.next() * sum;
      let type = 'commercial';
      if (pick < mix[0]) type = 'supertall';
      else if (pick < mix[0] + mix[1]) type = 'office';
      else if (pick < mix[0] + mix[1] + mix[2]) type = 'residential';
      if (blk.sprawl && type === 'supertall') type = 'office';
      const list = this._layout(type, blk, W, D, d, p, r);
      for (const b of list) candidates.push({ blk, type, parts: b, key: r.next() - blk.core * 0.35 });
    }

    // 建筑数量上限：优先保留片区核心
    candidates.sort((a, b) => a.key - b.key);
    const keep = Math.min(candidates.length, Math.round(p.maxBuildings));
    const st = { buildings: 0, parts: 0, supertall: 0, office: 0, residential: 0, commercial: 0, candidates: candidates.length, blocked: 0 };
    const baseY = CITY_Y + 0.4;

    for (let i = 0; i < keep; i++) {
      const c = candidates[i];
      const cos = Math.cos(c.blk.rot), sin = Math.sin(c.blk.rot);
      let placed = 0;
      for (const part of c.parts) {
        const wx = c.blk.cx + part.lx * cos - part.lz * sin;
        const wz = c.blk.cz + part.lx * sin + part.lz * cos;
        if (counts[part.style] >= CAP) continue;
        // 建筑级占用检测：不压道路、不压主干道、不压地标预留
        let blocked = false;
        occ._each(wx, wz, part.w, part.d, c.blk.rot, 0.5, (k) => {
          const v = occ.data[k];
          if (v === OCC.ROAD || v === OCC.RESERVED || v === OCC.ARTERIAL) blocked = true;
        });
        if (blocked) { st.blocked++; if (part.base) break; continue; }
        _p.set(wx, baseY + (part.y || 0), wz);
        _q.setFromAxisAngle(_up, -c.blk.rot);
        _s.set(part.w, part.h, part.d);
        _m.compose(_p, _q, _s);
        const mesh = this.meshes[part.style];
        mesh.setMatrixAt(counts[part.style], _m);
        mesh.setColorAt(counts[part.style], _c.setHex(part.tint || 0xffffff));
        counts[part.style]++;
        placed++;
      }
      if (placed === 0) continue;
      st.buildings++;
      st.parts += placed;
      st[c.type]++;
    }

    for (const k of STYLE_KEYS) {
      const mesh = this.meshes[k];
      mesh.count = counts[k];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    this.stats = st;
    this.rng = rng;
    return this;
  }

  /** 在街区局部坐标系内排布建筑体量，返回「每栋建筑 = 一组部件」的数组 */
  _layout(type, blk, W, D, d, p, r) {
    const out = [];
    let parts = [];
    const begin = () => { parts = []; out.push(parts); };
    const fill = 0.92 - 0.42 * p.buildingSpacing;
    const wide = p.buildingWidth;
    const rich = p.facadeRichness;
    const core = blk.core;
    const hv = p.heightVariance;
    const hs = p.heightScale;
    const v = () => 1 + (r.next() - 0.5) * 2 * hv * 0.85;
    const officeStyles = rich > 0.3 ? ['curtain', 'band', 'fin', 'tech', 'curtainDark'] : ['curtain', 'band'];
    const add = (style, lx, lz, w, h, dd, y = 0, tint = 0xffffff) => {
      if (w < 2 || dd < 2 || h < 1) return;
      parts.push({ style, lx, lz, w, h, d: dd, y, tint, base: parts.length === 0 });
    };

    if (type === 'supertall') {
      begin();
      const h = Math.min(104, (72 + r.next() * 40) * hs * (0.62 + 0.55 * core) * v());
      const tw = clamp(Math.min(W, D) * 0.56 * wide, 11, 30);
      const pd = Math.max(3.5, 5 + r.next() * 4);
      add('retail', 0, 0, W * 0.84, pd, D * 0.84, 0, pick(TINTS.retail, r));
      const style = r.chance(0.5) ? 'curtainDark' : 'curtain';
      const tint = pick(TINTS.office, r);
      add(style, 0, 0, tw, h * 0.8, tw, pd, tint);
      add(style, 0, 0, tw * 0.8, h * 0.14, tw * 0.8, pd + h * 0.8, tint);
      add(style, 0, 0, tw * 0.56, h * 0.06, tw * 0.56, pd + h * 0.94, tint);
      if (rich > 0.25) add('plain', 0, 0, tw * 0.1, h * 0.1, tw * 0.1, pd + h, 0xd0d4d8);
    } else if (type === 'office') {
      const nx = W > 50 ? 3 : W > 20 ? 2 : 1;
      const nz = D > 50 ? 3 : D > 20 ? 2 : 1;
      const cw = W / nx, cd = D / nz;
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          if (r.next() > p.buildingDensity + 0.12) continue;
          begin();
          const lx = -W / 2 + cw * (i + 0.5), lz = -D / 2 + cd * (j + 0.5);
          const bw = clamp(cw * fill * (0.72 + 0.28 * wide), 8, 44);
          const bd = clamp(cd * fill * (0.7 + 0.3 * wide), 8, 40);
          const h = d.hBase * (0.6 + 0.95 * core) * hs * v() * (0.85 + r.next() * 0.7);
          const style = r.pick(officeStyles);
          const tint = pick(TINTS.office, r);
          let y = 0;
          if (rich > 0.35 && r.chance(0.45 * rich)) {
            const ph = 4 + r.next() * 4;
            add('retail', lx, lz, bw * 1.1, ph, bd * 1.1, 0, tint);
            y = ph;
          }
          add(style, lx, lz, bw, Math.max(8, h), bd, y, tint);
          if (rich > 0.3 && r.chance(0.65)) add('plain', lx, lz, bw * 0.45, 2.2 + r.next() * 2, bd * 0.45, y + Math.max(8, h), 0xc9ccd0);
        }
      }
    } else if (type === 'residential') {
      const rows = clamp(Math.floor(D / 11), 1, 7);
      const cols = W > 60 ? 3 : W > 24 ? 2 : 1;
      const gap = 7 + 5 * p.buildingSpacing;
      const rw = (W - gap * (cols - 1)) / cols;
      const depth = clamp(5.2 * wide, 4, 7.5);
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          if (r.next() > p.buildingDensity + 0.1) continue;
          begin();
          const lz = -D / 2 + (D / rows) * (j + 0.5);
          const lx = -W / 2 + rw * (i + 0.5) + gap * i;
          const h = (15 + r.next() * 15) * hs * v() * (0.8 + 0.4 * core);
          const style = r.chance(0.55) ? 'residential' : 'residentialWarm';
          const tint = pick(TINTS.res, r);
          add(style, lx, lz, rw * (0.72 + 0.2 * fill), h, depth, 0, tint);
          if (rich > 0.5 && r.chance(0.4)) add('plain', lx, lz, rw * 0.3, 1.6, depth * 0.6, h, 0xd8d2c8);
        }
      }
    } else {
      // 商业低层 / 公共建筑
      const nx = W > 40 ? 3 : W > 16 ? 2 : 1, nz = D > 40 ? 3 : D > 16 ? 2 : 1;
      if (r.chance(0.3) && W > 24 && D > 24) {
        begin();
        const h = (9 + r.next() * 6) * hs * v();
        add('retail', 0, 0, W * 0.74 * fill, h, D * 0.7 * fill, 0, pick(TINTS.retail, r));
        if (rich > 0.4) add('plain', 0, 0, W * 0.3, 2, D * 0.25, h, 0xd6d2c8);
      } else {
        const cw = W / nx, cd = D / nz;
        for (let i = 0; i < nx; i++) {
          for (let j = 0; j < nz; j++) {
            if (r.next() > p.buildingDensity + 0.15) continue;
            begin();
            const h = (5 + r.next() * 8) * hs * v();
            add('retail', -W / 2 + cw * (i + 0.5), -D / 2 + cd * (j + 0.5), cw * fill * 0.86, h, cd * fill * 0.86, 0, pick(TINTS.retail, r));
          }
        }
      }
    }
    return out.filter((b) => b.length > 0);
  }

  setLighting(L) {
    // 立面着色器的共享 uniform 由 LightingSystem 统一更新
    void L;
  }

  dispose() {
    for (const k of STYLE_KEYS) { this.meshes[k].material.dispose(); this.meshes[k].dispose(); }
  }
}

function pick(arr, r) { return arr[Math.floor(r.next() * arr.length) % arr.length]; }
