import * as THREE from 'three';
import { RNG } from '../core/rng.js';
import { merge, paint, boxAt } from '../core/geo.js';
import { CITY_Y } from '../core/layout.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _up = new THREE.Vector3(0, 1, 0);
const CAR_COLORS = [0xf2f2f2, 0x2c2f36, 0xb5342c, 0x2f5f9e, 0xd9b23c, 0x8a8f96, 0x1f4d3a];

/** 动态效果：主干道车流 + 海湾船只。数量与开关由参数控制。 */
export class DynamicsSystem {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'dynamics';
    this.carMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.3, emissive: 0xfff0d0, emissiveIntensity: 0 });
    this.cars = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 0.95, 2.9).translate(0, 0.55, 0), this.carMat, 240);
    this.cars.count = 0; this.cars.frustumCulled = false; this.cars.castShadow = true;
    this.cars.setColorAt(0, new THREE.Color(0xffffff));
    this.group.add(this.cars);

    const hull = paint(boxAt(3.4, 1.5, 11, 0, 0, 0), 0xf5f5f2);
    const cabin = paint(boxAt(2.4, 1.6, 4, 0, 1.5, -1), 0xd8542f);
    const mast = paint(boxAt(0.3, 2.6, 0.3, 0, 3.1, -1), 0xdedede);
    this.boatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, emissive: 0xffe2b0, emissiveIntensity: 0 });
    this.boats = new THREE.InstancedMesh(merge([hull, cabin, mast]), this.boatMat, 16);
    this.boats.count = 0; this.boats.frustumCulled = false; this.boats.castShadow = true;
    this.group.add(this.boats);

    this.paths = [];
    this.carsState = [];
    this.boatsState = [];
    this.enabled = { cars: true, boats: true };
  }

  setup(roads, terrain, p, seed) {
    const rng = new RNG(seed).fork('dynamics');
    this.paths = [];
    for (const a of roads.arterials) {
      const run = a.pts.reduce((m, r) => (r.length > m.length ? r : m), []);
      if (run.length < 3) continue;
      const cum = [0];
      for (let i = 1; i < run.length; i++) cum.push(cum[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]));
      this.paths.push({ pts: run, cum, len: cum[cum.length - 1], w: a.w });
    }
    const n = Math.round(30 + 130 * p.density);
    this.carsState = [];
    for (let i = 0; i < n && this.paths.length; i++) {
      const path = this.paths[i % this.paths.length];
      const dir = rng.chance(0.5) ? 1 : -1;
      this.carsState.push({
        path, s: rng.range(0, path.len), dir,
        lane: (rng.chance(0.5) ? 1 : -1) * path.w * 0.22,
        speed: rng.range(16, 30), color: rng.pick(CAR_COLORS)
      });
    }
    this.cars.count = this.carsState.length;
    this.carsState.forEach((c, i) => this.cars.setColorAt(i, new THREE.Color(c.color)));
    if (this.cars.instanceColor) this.cars.instanceColor.needsUpdate = true;

    this.boatsState = [];
    for (let i = 0; i < 10; i++) {
      this.boatsState.push({
        cx: -300 + rng.range(-120, 120), cz: 520 + rng.range(-20, 60),
        rx: rng.range(160, 400), rz: rng.range(70, 170),
        a: rng.range(0, 6.283), sp: rng.range(0.012, 0.03) * (rng.chance(0.5) ? 1 : -1),
        scale: rng.range(0.9, 1.6), terrain
      });
    }
    this.boats.count = this.boatsState.length;
  }

  update(dt, time) {
    if (this.enabled.cars) {
      for (let i = 0; i < this.carsState.length; i++) {
        const c = this.carsState[i];
        c.s += c.speed * dt * c.dir;
        if (c.s > c.path.len) c.s -= c.path.len;
        if (c.s < 0) c.s += c.path.len;
        const { pts, cum } = c.path;
        let k = 1;
        while (k < cum.length - 1 && cum[k] < c.s) k++;
        const a = pts[k - 1], b = pts[k];
        const seg = cum[k] - cum[k - 1] || 1;
        const t = (c.s - cum[k - 1]) / seg;
        const dx = (b[0] - a[0]) / seg, dz = (b[1] - a[1]) / seg;
        const x = a[0] + (b[0] - a[0]) * t + -dz * c.lane;
        const z = a[1] + (b[1] - a[1]) * t + dx * c.lane;
        _p.set(x, CITY_Y + 0.6, z);
        _q.setFromAxisAngle(_up, Math.atan2(dx * c.dir, dz * c.dir));
        _m.compose(_p, _q, _s);
        this.cars.setMatrixAt(i, _m);
      }
      this.cars.instanceMatrix.needsUpdate = true;
    }
    if (this.enabled.boats) {
      for (let i = 0; i < this.boatsState.length; i++) {
        const b = this.boatsState[i];
        b.a += b.sp * dt;
        const x = b.cx + Math.cos(b.a) * b.rx, z = b.cz + Math.sin(b.a) * b.rz;
        const ok = b.terrain.heightAt(x, z) < -3;
        const tx = -Math.sin(b.a) * b.rx * Math.sign(b.sp), tz = Math.cos(b.a) * b.rz * Math.sign(b.sp);
        _p.set(x, ok ? 0.1 + Math.sin(time * 0.9 + i) * 0.18 : -60, z);
        _q.setFromAxisAngle(_up, Math.atan2(tx, tz));
        _s.setScalar(b.scale);
        _m.compose(_p, _q, _s);
        this.boats.setMatrixAt(i, _m);
      }
      this.boats.instanceMatrix.needsUpdate = true;
      _s.set(1, 1, 1);
    }
  }

  setLighting(L) {
    this.carMat.emissiveIntensity = 0.5 * L.night;
    this.boatMat.emissiveIntensity = 0.35 * L.night;
  }

  dispose() {
    this.cars.geometry.dispose(); this.cars.material.dispose(); this.cars.dispose();
    this.boats.geometry.dispose(); this.boats.material.dispose(); this.boats.dispose();
  }
}
