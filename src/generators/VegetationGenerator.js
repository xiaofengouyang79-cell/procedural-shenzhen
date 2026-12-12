import * as THREE from 'three';
import { RNG, fbm, clamp } from '../core/rng.js';
import { MAP, CITY_Y } from '../core/layout.js';
import { merge, paint } from '../core/geo.js';

const CAP = { broad: 14000, conifer: 12000, mangrove: 4000 };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

function treeGeo(kind) {
  if (kind === 'conifer') {
    const canopy = paint(new THREE.ConeGeometry(1.05, 3.4, 7).translate(0, 2.7, 0), 0x3f6f3c);
    const trunk = paint(new THREE.CylinderGeometry(0.14, 0.2, 1.3, 5).translate(0, 0.65, 0), 0x6b5540);
    return merge([canopy, trunk]);
  }
  if (kind === 'mangrove') {
    const canopy = paint(new THREE.IcosahedronGeometry(1, 0).scale(1.7, 0.62, 1.7).translate(0, 0.75, 0), 0x2f6b46);
    const trunk = paint(new THREE.CylinderGeometry(0.1, 0.16, 0.8, 4).translate(0, 0.3, 0), 0x4f4334);
    return merge([canopy, trunk]);
  }
  const canopy = paint(new THREE.IcosahedronGeometry(1, 1).scale(1.05, 1.15, 1.05).translate(0, 2.2, 0), 0x4f8a45);
  const trunk = paint(new THREE.CylinderGeometry(0.16, 0.24, 1.7, 5).translate(0, 0.85, 0), 0x6b5540);
  return merge([canopy, trunk]);
}

/** 植被：山体森林、公园、广场、行道树、滨海绿带与红树林，全部实例化。 */
export class VegetationGenerator {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'vegetation';
    this.meshes = {};
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    for (const kind of ['broad', 'conifer', 'mangrove']) {
      const mesh = new THREE.InstancedMesh(treeGeo(kind), mat, CAP[kind]);
      mesh.count = 0;
      mesh.setColorAt(0, new THREE.Color(0xffffff));
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mesh.name = 'veg-' + kind;
      this.meshes[kind] = mesh;
      this.group.add(mesh);
    }
    this.stats = { trees: 0, mangroves: 0 };
  }

  generate(p, seed, terrain, blocks, coast) {
    const rng = new RNG(seed).fork('vegetation');
    const list = { broad: [], conifer: [], mangrove: [] };
    const vd = p.vegetationDensity;
    const green = 0.75 + p.greenRatio * 1.6;

    // 1) 山体森林
    const hillN = Math.round(15000 * vd);
    for (let i = 0; i < hillN; i++) {
      const x = rng.range(MAP.minX + 10, MAP.maxX - 10), z = rng.range(MAP.minZ + 10, MAP.maxZ - 10);
      const h = terrain.heightAt(x, z);
      if (h < 5.5) continue;
      if (terrain.slopeAt(x, z) > 1.05) continue;
      const n = fbm(x * 0.008, z * 0.008, seed + 41, 3);
      if (n < 0.34 + (1 - vd) * 0.28) continue;
      const conifer = h > 40 ? rng.chance(0.7) : rng.chance(0.25);
      list[conifer ? 'conifer' : 'broad'].push([x, h - 0.2, z, rng.range(0.85, 1.7) * (h > 60 ? 1.2 : 1), rng.next()]);
    }

    // 2) 公园 / 广场 / 行道树
    const budget = 9000;
    const street = [];
    for (const b of blocks) {
      const r = new RNG(b.seed).fork('veg');
      const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
      const at = (lx, lz) => [b.cx + lx * cos - lz * sin, b.cz + lx * sin + lz * cos];
      if (b.type === 'park') {
        const n = Math.round(((b.w * b.d) / 42) * vd * green);
        for (let i = 0; i < n; i++) {
          const lx = r.range(-b.w / 2 + 4, b.w / 2 - 4), lz = r.range(-b.d / 2 + 4, b.d / 2 - 4);
          if (Math.abs(lx) < 2.2 || Math.abs(lz) < 2.2) continue; // 让出步道
          const [x, z] = at(lx, lz);
          list.broad.push([x, CITY_Y + 0.4, z, r.range(0.9, 1.6), r.next()]);
        }
      } else if (b.type === 'plaza') {
        const n = Math.round(4 + 6 * vd);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rr = Math.min(b.w, b.d) * 0.4;
          const [x, z] = at(Math.cos(a) * rr, Math.sin(a) * rr);
          list.broad.push([x, CITY_Y + 0.4, z, r.range(1.0, 1.4), r.next()]);
        }
      } else if (!b.sprawl) {
        // 行道树：沿街区四边
        const hw = b.w / 2 - 0.8, hd = b.d / 2 - 0.8;
        const stepX = Math.max(8, b.w / Math.round(b.w / 11)), stepZ = Math.max(8, b.d / Math.round(b.d / 11));
        for (let lx = -hw + 3; lx <= hw - 3; lx += stepX) {
          for (const s of [-1, 1]) { const [x, z] = at(lx, s * hd); street.push([x, z, r.next()]); }
        }
        for (let lz = -hd + 3; lz <= hd - 3; lz += stepZ) {
          for (const s of [-1, 1]) { const [x, z] = at(s * hw, lz); street.push([x, z, r.next()]); }
        }
      }
    }
    const keepP = street.length > budget ? budget / street.length : 1;
    for (const s of street) {
      if (s[2] > keepP * (0.5 + vd)) continue;
      list.broad.push([s[0], CITY_Y + 0.4, s[1], 0.85 + s[2] * 0.5, s[2]]);
    }

    // 3) 滨海绿带与红树林
    for (let i = 0; i < coast.length; i++) {
      const [cx, cz] = coast[i];
      const r = rng.fork('c' + i);
      const belt = Math.round(7 * vd * green);
      for (let k = 0; k < belt; k++) {
        const x = cx + r.range(-12, 12), z = cz - r.range(15, 46);
        const h = terrain.heightAt(x, z);
        if (h < 0.4) continue;
        list[r.chance(0.3) ? 'conifer' : 'broad'].push([x, h, z, r.range(0.9, 1.6), r.next()]);
      }
      // 红树林：浅滩 + 东段更密（福田红树林保护区）
      const east = cx > 40 ? 1.6 : 0.55;
      const mg = Math.round(34 * p.mangroveRatio * east * vd);
      for (let k = 0; k < mg; k++) {
        const x = cx + r.range(-14, 14), z = cz + r.range(1, 40);
        const h = terrain.heightAt(x, z);
        if (h > 0.3 || h < -3.2) continue;
        list.mangrove.push([x, Math.max(h, -0.4), z, r.range(0.8, 1.5), r.next()]);
      }
    }

    let total = 0, mg = 0;
    for (const kind of ['broad', 'conifer', 'mangrove']) {
      const arr = list[kind].slice(0, CAP[kind]);
      const mesh = this.meshes[kind];
      for (let i = 0; i < arr.length; i++) {
        const [x, y, z, s, v] = arr[i];
        _p.set(x, y, z);
        _q.setFromAxisAngle(_up, v * 6.283);
        _s.set(s, s * (0.9 + v * 0.3), s);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
        const g = kind === 'mangrove' ? 0.75 + v * 0.5 : 0.72 + v * 0.5;
        if (kind === 'conifer') _c.setRGB(g * 0.85, g, g * 0.85);
        else _c.setRGB(g * 0.95, g, g * 0.85);
        mesh.setColorAt(i, _c);
      }
      mesh.count = arr.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      total += arr.length;
      if (kind === 'mangrove') mg = arr.length;
    }
    this.stats = { trees: total - mg, mangroves: mg };
    return this;
  }

  dispose() {
    for (const k of Object.keys(this.meshes)) { this.meshes[k].geometry.dispose(); this.meshes[k].dispose(); }
  }
}
