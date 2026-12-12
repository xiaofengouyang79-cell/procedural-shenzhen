import * as THREE from 'three';
import { CITY_Y, LANDMARKS, PLAZAS } from '../core/layout.js';
import { loft, ring, chamferRing, QuadBatch, boxAt, merge, paint } from '../core/geo.js';
import { createFacadeMaterial, FACADE_STYLES } from '../scene/facade.js';
import { smoothstep } from '../core/rng.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Y0 = CITY_Y + 0.4;

/**
 * 深圳地标：位置固定、造型独立建模，不参与随机。
 * 塔楼类使用与普通建筑相同的程序化立面着色器（uv 为世界单位）。
 */
export class LandmarkGenerator {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'landmarks';
    this.anchors = [];
    this.nightMats = [];
    this.mats = {
      glassTower: createFacadeMaterial({ ...FACADE_STYLES.curtain, cell: [1.7, 3.4], frame: 0.06, uvAttr: true }),
      glassDark: createFacadeMaterial({ ...FACADE_STYLES.curtainDark, cell: [1.6, 3.2], frame: 0.05, uvAttr: true }),
      finTower: createFacadeMaterial({ ...FACADE_STYLES.fin, cell: [1.3, 3.0], frame: 0.09, frameColor: 0xf2f4f5, glass: 0x8fb0c8, uvAttr: true }),
      bandTower: createFacadeMaterial({ ...FACADE_STYLES.band, cell: [2.0, 3.2], frame: 0.08, uvAttr: true }),
      steel: new THREE.MeshStandardMaterial({ color: 0xe9ecee, roughness: 0.42, metalness: 0.35 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0xcfd2d4, roughness: 0.85, metalness: 0.05 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x4a5258, roughness: 0.7, metalness: 0.2 })
    };
    this.built = false;
  }

  generate(terrain) {
    if (this.built) { this._place(terrain); return this; }
    const M = this.mats;
    const add = (geo, mat, cast = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast; m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    const L = (id) => LANDMARKS.find((l) => l.id === id);

    // ── 平安金融中心：倒角方塔 + 收分 + 塔尖 ──
    {
      const l = L('pingan');
      const rs = [];
      const prof = [[0, 13, 3.2], [12, 13, 3.2], [62, 11.8, 2.9], [102, 10.4, 2.5], [116, 9.2, 2.1], [124, 6.4, 1.4], [129, 2.6, 0.6], [132, 0.4, 0.1]];
      for (const [y, h, c] of prof) rs.push(chamferRing(l.x, l.z, Y0 + y, h, c));
      add(loft(rs, { smooth: false, capTop: true }), M.glassTower);
      add(boxAt(34, 9, 34, l.x, Y0, l.z), this._plainFacade('retail'));
      add(new THREE.ConeGeometry(1.1, 9, 8).translate(l.x, Y0 + 136, l.z), M.steel);
      this.anchors.push({ ...l, y: Y0 + 140 });
    }
    // ── 华润大厦「春笋」：圆润纺锤体 + 竖向线条 ──
    {
      const l = L('chunsun');
      const rs = [];
      const H = 78;
      const prof = [[0, 1.0], [0.22, 1.07], [0.45, 1.0], [0.66, 0.82], [0.82, 0.55], [0.93, 0.26], [1.0, 0.04]];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        let r = 11;
        for (let k = 0; k < prof.length - 1; k++) {
          if (t >= prof[k][0] && t <= prof[k + 1][0]) {
            const u = (t - prof[k][0]) / (prof[k + 1][0] - prof[k][0]);
            r = 11 * (prof[k][1] + (prof[k + 1][1] - prof[k][1]) * u);
          }
        }
        rs.push(ring(l.x, l.z, Y0 + t * H, r, r, 28));
      }
      add(loft(rs, { smooth: true, capTop: true }), M.finTower);
      add(boxAt(26, 7, 26, l.x, Y0, l.z), this._plainFacade('retail'));
      this.anchors.push({ ...l, y: Y0 + 84 });
    }
    // ── 京基 100：弧形收分塔楼 ──
    {
      const l = L('kk100');
      const rs = [];
      const H = 88;
      const prof = [[0, 13], [0.5, 12.2], [0.74, 10.4], [0.88, 7.2], [0.96, 3.6], [1.0, 0.9]];
      for (let i = 0; i <= 36; i++) {
        const t = i / 36;
        let w = 13;
        for (let k = 0; k < prof.length - 1; k++) {
          if (t >= prof[k][0] && t <= prof[k + 1][0]) {
            const u = (t - prof[k][0]) / (prof[k + 1][0] - prof[k][0]);
            w = prof[k][1] + (prof[k + 1][1] - prof[k][1]) * (u * u * (3 - 2 * u));
          }
        }
        rs.push(ring(l.x, l.z, Y0 + t * H, w, w * 0.82, 24, { round: 0.55 }));
      }
      add(loft(rs, { smooth: true, capTop: true }), M.glassDark);
      add(boxAt(30, 8, 26, l.x, Y0, l.z), this._plainFacade('retail'));
      this.anchors.push({ ...l, y: Y0 + 94 });
    }
    // ── 地王大厦：主楼 + 弧形塔冠 + 双副楼 ──
    {
      const l = L('diwang');
      const rs = [];
      for (const [y, h, c] of [[0, 10, 2.2], [40, 9.8, 2.2], [64, 9.2, 2.0], [70, 7.2, 1.6], [74, 4.6, 1.0]]) {
        rs.push(chamferRing(l.x, l.z, Y0 + y, h, c));
      }
      add(loft(rs, { smooth: false, capTop: true }), M.bandTower);
      const crown = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        crown.push(ring(l.x, l.z, Y0 + 74 + t * 9, 4.6 * (1 - t * 0.9), 2.2 * (1 - t * 0.7), 12));
      }
      add(loft(crown, { smooth: true, capTop: true }), M.steel);
      add(new THREE.CylinderGeometry(0.35, 0.5, 12, 6).translate(l.x - 2.6, Y0 + 86, l.z), M.steel);
      add(new THREE.CylinderGeometry(0.35, 0.5, 12, 6).translate(l.x + 2.6, Y0 + 86, l.z), M.steel);
      add(boxAt(13, 46, 13, l.x - 17, Y0, l.z), this._plainFacade('band'));
      add(boxAt(13, 46, 13, l.x + 17, Y0, l.z), this._plainFacade('band'));
      add(boxAt(46, 7, 22, l.x, Y0, l.z), this._plainFacade('retail'));
      this.anchors.push({ ...l, y: Y0 + 92 });
    }
    // ── 前海世茂大厦：扭转塔楼 ──
    {
      const l = L('qianhai');
      const rs = [];
      const H = 62;
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        const w = 10.5 - 2.2 * t;
        rs.push(ring(l.x, l.z, Y0 + t * H, w, w * 0.72, 8, { start: t * 1.15, round: 0.6 }));
      }
      add(loft(rs, { smooth: false, capTop: true }), M.glassTower);
      add(boxAt(28, 7, 24, l.x, Y0, l.z), this._plainFacade('retail'));
      this.anchors.push({ ...l, y: Y0 + 68 });
    }
    // ── 腾讯滨海大厦：双塔 + 三层连廊 ──
    {
      const l = L('tencent');
      const fa = this._plainFacade('tech');
      add(boxAt(13, 52, 15, l.x - 11, Y0, l.z), fa);
      add(boxAt(13, 40, 15, l.x + 11, Y0, l.z), fa);
      for (const y of [13, 27, 37]) add(boxAt(10, 4.2, 9, l.x, Y0 + y, l.z), this._plainFacade('band'));
      add(boxAt(38, 6, 22, l.x, Y0, l.z), this._plainFacade('retail'));
      this.anchors.push({ ...l, y: Y0 + 60 });
    }
    // ── 深圳市民中心：大鹏展翅屋顶 ──
    {
      const l = L('civic');
      const rs = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        const x = l.x - 36 + t * 72;
        const c = Math.cos((t - 0.5) * Math.PI);
        const yc = Y0 + 10.5 + 4.2 * Math.pow(c, 0.8);
        const dz = 6.5 + 9.5 * Math.pow(c, 0.9);
        const th = 1.0 + 3.4 * Math.pow(c, 1.2);
        const sec = [];
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          sec.push(V(x, yc + (Math.sin(a) * th) / 2, l.z + Math.cos(a) * dz));
        }
        rs.push(sec);
      }
      add(loft(rs, { smooth: true, capTop: true, capBottom: true }), M.steel);
      add(boxAt(44, 8.5, 15, l.x, Y0, l.z), this._plainFacade('band'));
      add(new THREE.CylinderGeometry(7, 7, 10.5, 20).translate(l.x, Y0 + 5.2, l.z + 12), this._plainFacade('curtain'));
      const cols = [];
      for (let i = -5; i <= 5; i++) {
        if (Math.abs(i) < 2) continue;
        const t = (i + 5) / 10;
        const c = Math.cos((t - 0.5) * Math.PI);
        const x = l.x - 36 + t * 72;
        const dz = 6.5 + 9.5 * Math.pow(c, 0.9);
        for (const s of [-1, 1]) cols.push(new THREE.CylinderGeometry(0.5, 0.6, 11, 8).translate(x, Y0 + 5.5, l.z + s * dz * 0.82));
      }
      add(merge(cols), M.concrete);
      this.anchors.push({ ...l, y: Y0 + 22 });
    }
    // ── 深圳湾体育中心「春茧」：白色网壳 ──
    {
      const l = L('cocoon');
      const shell = new THREE.SphereGeometry(1, 44, 22);
      shell.scale(33, 12.5, 18);
      shell.translate(l.x, Y0 + 6, l.z);
      const tex = latticeTexture();
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.2, emissive: 0xfff2d6, emissiveIntensity: 0, emissiveMap: tex });
      this.nightMats.push({ mat, base: 0.55 });
      add(shell, mat);
      add(boxAt(52, 4, 28, l.x, Y0, l.z), M.concrete);
      this.anchors.push({ ...l, y: Y0 + 24 });
    }
    // ── 深圳湾大桥：S 形跨海 + 独塔斜拉 ──
    {
      const l = L('bridge');
      const N = 64, z0 = 226, z1 = 838;
      const path = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        path.push([l.x - 38 + 76 * t + 34 * Math.sin(t * Math.PI * 2) * 0.55, z0 + (z1 - z0) * t]);
      }
      const yAt = (t) => 3.4 + 12.6 * smoothstep(0, 0.1, t) * (1 - smoothstep(0.9, 1, t));
      const deck = [];
      for (let i = 0; i <= N; i++) {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(N, i + 1)];
        let dx = b[0] - a[0], dz = b[1] - a[1];
        const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
        const Lx = -dz, Lz = dx; // L = D × y
        const hw = 4.6, y = yAt(i / N);
        const P = path[i];
        deck.push([V(P[0] + Lx * hw, y - 0.9, P[1] + Lz * hw), V(P[0] + Lx * hw, y + 0.5, P[1] + Lz * hw), V(P[0] - Lx * hw, y + 0.5, P[1] - Lz * hw), V(P[0] - Lx * hw, y - 0.9, P[1] - Lz * hw)]);
      }
      add(loft(deck, { smooth: false, capTop: true, capBottom: true }), M.concrete);
      const piers = [];
      const cables = [];
      for (const ti of [0.3, 0.7]) {
        const i = Math.round(ti * N), P = path[i];
        const top = yAt(ti) + 54;
        piers.push(new THREE.CylinderGeometry(1.5, 2.2, top + 22, 10).translate(P[0], (top - 22) / 2, P[1]));
        for (let k = -9; k <= 9; k++) {
          if (k === 0) continue;
          const j = Math.max(0, Math.min(N, i + k));
          cables.push(P[0], top - Math.abs(k) * 1.4, P[1], path[j][0], yAt(j / N) + 0.6, path[j][1]);
        }
      }
      for (let i = 6; i < N - 5; i += 6) {
        const P = path[i];
        piers.push(new THREE.CylinderGeometry(0.9, 1.1, yAt(i / N) + 20, 8).translate(P[0], (yAt(i / N) - 20) / 2, P[1]));
      }
      add(merge(piers), M.concrete);
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(cables, 3));
      const cm = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0xe6eaee, transparent: true, opacity: 0.85 }));
      this.cableMat = cm.material;
      this.group.add(cm);
      this.anchors.push({ ...l, y: 46 });
    }
    // ── 广场铺装 ──
    {
      const b = new QuadBatch();
      const pave = new THREE.Color(0xe2dccb), acc = new THREE.Color(0xc9c1ac);
      for (const s of PLAZAS) {
        b.rect(s.x, s.z, s.hw * 2, s.hd * 2, 0, Y0 + 0.02, pave);
        b.disc(s.x, s.z, Math.min(s.hw, s.hd) * 0.55, Y0 + 0.04, acc, 32);
      }
      const mesh = new THREE.Mesh(b.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
      mesh.receiveShadow = true;
      this.group.add(mesh);
      // 市民中心广场旗杆
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 26, 8).translate(0, Y0 + 13, -196), this.mats.steel);
      this.group.add(pole);
    }
    // ── 莲花山山顶广场 ──
    {
      const l = L('lotus');
      const top = new THREE.Group();
      const plat = new THREE.Mesh(new THREE.CylinderGeometry(11, 12, 1.2, 28).translate(0, 0.6, 0), this.mats.concrete);
      const mon = new THREE.Mesh(boxAt(2.4, 7, 2.4, 0, 1.2, -2), this.mats.dark);
      const pav = new THREE.Mesh(boxAt(7, 3.4, 5, 0, 1.2, 4), this.mats.steel);
      top.add(plat, mon, pav);
      top.userData.anchor = l;
      this.group.add(top);
      this.lotus = top;
      this.anchors.push({ ...l, y: 30 });
    }
    this.built = true;
    this._place(terrain);
    return this;
  }

  _place(terrain) {
    if (this.lotus) {
      const l = this.lotus.userData.anchor;
      this.lotus.position.set(l.x, terrain.heightAt(l.x, l.z) - 0.3, l.z);
    }
  }

  /** 非实例化的地标体量复用建筑立面材质（盒体按真实尺寸建模，uv 即世界单位） */
  _plainFacade(key) {
    this._facadeCache = this._facadeCache || {};
    if (!this._facadeCache[key]) this._facadeCache[key] = createFacadeMaterial({ ...FACADE_STYLES[key], uvAttr: false });
    return this._facadeCache[key];
  }

  setLighting(L) {
    for (const n of this.nightMats) n.mat.emissiveIntensity = n.base * L.night;
    if (this.cableMat) this.cableMat.color.setHex(0xe6eaee).lerp(new THREE.Color(0x4a5564), L.night);
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
  }
}

/** 程序化生成「春茧」网壳贴图（本地 canvas，不依赖外部图片） */
function latticeTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#dbe3e8';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 5;
  for (let i = -8; i < 16; i++) {
    g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, 128); g.stroke();
    g.beginPath(); g.moveTo(i * 32 + 128, 0); g.lineTo(i * 32, 128); g.stroke();
  }
  g.strokeStyle = '#b9c6cf';
  g.lineWidth = 2;
  for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, 128); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(7, 3);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
