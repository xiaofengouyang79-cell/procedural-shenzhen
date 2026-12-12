import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * 放样：把一串闭合截面环（每环点数相同）连成塔身。
 * uv 使用世界单位（u = 周长方向，v = 高度），便于立面着色器按真实尺寸排窗格。
 */
export function loft(rings, { smooth = false, capTop = true, capBottom = false } = {}) {
  const n = rings[0].length;
  const pos = [], uv = [], idx = [];
  let per = 0;
  for (let j = 0; j < n; j++) {
    const a = rings[0][j], b = rings[0][(j + 1) % n];
    per += a.distanceTo(b);
  }
  const pushV = (p, u, v) => { pos.push(p.x, p.y, p.z); uv.push(u, v); return pos.length / 3 - 1; };

  if (smooth) {
    for (let i = 0; i < rings.length; i++) {
      for (let j = 0; j <= n; j++) {
        const p = rings[i][j % n];
        pushV(p, (j / n) * per, p.y);
      }
    }
    const row = n + 1;
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < n; j++) {
        const A = i * row + j, B = i * row + j + 1, C = (i + 1) * row + j, D = (i + 1) * row + j + 1;
        idx.push(A, C, B, B, C, D);
      }
    }
  } else {
    let acc = 0;
    const us = [0];
    for (let j = 0; j < n; j++) {
      acc += rings[0][j].distanceTo(rings[0][(j + 1) % n]);
      us.push(acc);
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < n; j++) {
        const p0 = rings[i][j], p1 = rings[i][(j + 1) % n];
        const q0 = rings[i + 1][j], q1 = rings[i + 1][(j + 1) % n];
        const A = pushV(p0, us[j], p0.y), B = pushV(p1, us[j + 1], p1.y);
        const C = pushV(q0, us[j], q0.y), D = pushV(q1, us[j + 1], q1.y);
        idx.push(A, C, B, B, C, D);
      }
    }
  }
  const addCap = (ring, up) => {
    const c = new THREE.Vector3();
    ring.forEach((p) => c.add(p));
    c.multiplyScalar(1 / ring.length);
    const ci = pushV(c, 0, c.y);
    const start = pos.length / 3;
    for (let j = 0; j < n; j++) pushV(ring[j], 0, ring[j].y);
    for (let j = 0; j < n; j++) {
      const a = start + j, b = start + ((j + 1) % n);
      if (up) idx.push(ci, b, a); else idx.push(ci, a, b);
    }
  };
  if (capTop) addCap(rings[rings.length - 1], true);
  if (capBottom) addCap(rings[0], false);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 生成正多边形/超椭圆截面环 */
export function ring(cx, cz, y, rx, rz, n, { start = 0, chamfer = 0, round = 1 } = {}) {
  const pts = [];
  for (let j = 0; j < n; j++) {
    const a = start + (j / n) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    // round<1 时趋向方形（超椭圆）
    const e = 2 / round;
    const x = Math.sign(c) * Math.pow(Math.abs(c), e) * rx;
    const z = Math.sign(s) * Math.pow(Math.abs(s), e) * rz;
    pts.push(new THREE.Vector3(cx + x, y, cz + z));
  }
  return pts;
}

/** 带倒角的方形环（8 点） */
export function chamferRing(cx, cz, y, half, chamfer) {
  const h = half, c = chamfer;
  return [
    new THREE.Vector3(cx + h, y, cz - h + c), new THREE.Vector3(cx + h, y, cz + h - c),
    new THREE.Vector3(cx + h - c, y, cz + h), new THREE.Vector3(cx - h + c, y, cz + h),
    new THREE.Vector3(cx - h, y, cz + h - c), new THREE.Vector3(cx - h, y, cz - h + c),
    new THREE.Vector3(cx - h + c, y, cz - h), new THREE.Vector3(cx + h - c, y, cz - h)
  ];
}

/** 地面四边形批量累加器（道路 / 广场 / 公园 / 步道），统一向上法线 + 顶点色 */
export class QuadBatch {
  constructor() { this.pos = []; this.col = []; this.idx = []; }
  get count() { return this.pos.length / 3; }
  vert(x, y, z, c) { this.pos.push(x, y, z); this.col.push(c.r, c.g, c.b); return this.pos.length / 3 - 1; }
  /** 沿折线的带状面 */
  strip(points, width, color, yFn) {
    if (points.length < 2) return;
    const hw = width / 2;
    const left = [], right = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      left.push([points[i][0] - dz * hw, points[i][1] + dx * hw]);
      right.push([points[i][0] + dz * hw, points[i][1] - dx * hw]);
    }
    let prev = null;
    for (let i = 0; i < points.length; i++) {
      const a = this.vert(left[i][0], yFn ? yFn(left[i][0], left[i][1]) : 0, left[i][1], color);
      const b = this.vert(right[i][0], yFn ? yFn(right[i][0], right[i][1]) : 0, right[i][1], color);
      if (prev) this.idx.push(prev[0], a, prev[1], a, b, prev[1]);
      prev = [a, b];
    }
  }
  /** 旋转矩形 */
  rect(cx, cz, w, d, rot, y, color) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const hw = w / 2, hd = d / 2;
    const P = (lx, lz) => this.vert(cx + lx * c - lz * s, y, cz + lx * s + lz * c, color);
    const a = P(-hw, -hd), b = P(hw, -hd), cc = P(hw, hd), dd = P(-hw, hd);
    this.idx.push(a, dd, b, b, dd, cc);
  }
  /** 圆盘（用于广场铺装、路口） */
  disc(cx, cz, r, y, color, seg = 24) {
    const ci = this.vert(cx, y, cz, color);
    const start = this.count;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      this.vert(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, color);
    }
    for (let j = 0; j < seg; j++) {
      const a = start + j, b = start + ((j + 1) % seg);
      this.idx.push(ci, b, a);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const nrm = new Float32Array(this.pos.length);
    for (let i = 1; i < nrm.length; i += 3) nrm[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(this.idx);
    return g;
  }
}

/** 给几何体整体上色（顶点色） */
export function paint(g, color) {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** 盒体（底面在 y=0），带 uv（世界单位） */
export function boxAt(w, h, d, x, y, z, rotY = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

export function merge(list) {
  const clean = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!n.attributes.color) paint(n, 0xffffff);
    if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
    // 只保留公共属性，避免 mergeGeometries 报属性不一致
    for (const k of Object.keys(n.attributes)) {
      if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k);
    }
    return n;
  });
  return mergeGeometries(clean, false);
}
