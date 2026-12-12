import * as THREE from 'three';
import { MAP, terrainHeight, CITY_Y } from '../core/layout.js';
import { clamp, smoothstep } from '../core/rng.js';
import { biomeColor, noiseAt } from '../core/biome.js';

export class TerrainGenerator {
  constructor() {
    this.heights = new Float32Array(MAP.nx * MAP.nz);
    this.mesh = null;
    this.depthTex = null;
  }

  /** 采样高程（双线性） */
  heightAt(x, z) {
    const fx = clamp((x - MAP.minX) / MAP.cell, 0, MAP.nx - 1.001);
    const fz = clamp((z - MAP.minZ) / MAP.cell, 0, MAP.nz - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const tx = fx - ix, tz = fz - iz;
    const h = this.heights, i = iz * MAP.nx + ix;
    return (h[i] * (1 - tx) + h[i + 1] * tx) * (1 - tz) + (h[i + MAP.nx] * (1 - tx) + h[i + MAP.nx + 1] * tx) * tz;
  }

  slopeAt(x, z) {
    const e = MAP.cell;
    const dx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const dz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    return Math.hypot(dx, dz);
  }

  /** 是否为可建设用地：陆地、平坦、不是水面 */
  buildable(x, z) {
    const h = this.heightAt(x, z);
    if (h < CITY_Y - 0.25) return false;
    if (h > 9) return false;
    return this.slopeAt(x, z) < 0.22;
  }

  generate(p, seed) {
    const { nx, nz, minX, minZ, cell } = MAP;
    const h = this.heights;
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const depth = new Uint8Array(nx * nz);
    const c = new THREE.Color();

    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const x = minX + ix * cell, z = minZ + iz * cell;
        const y = terrainHeight(x, z, p, seed);
        const i = iz * nx + ix;
        h[i] = y;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        depth[i] = Math.round(clamp(-y / 22, 0, 1) * 255);
      }
    }
    // 着色需要坡度，单独一遍
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const i = iz * nx + ix;
        const x = pos[i * 3], y = h[i], z = pos[i * 3 + 2];
        const hx = h[iz * nx + Math.min(nx - 1, ix + 1)] - h[iz * nx + Math.max(0, ix - 1)];
        const hz = h[Math.min(nz - 1, iz + 1) * nx + ix] - h[Math.max(0, iz - 1) * nx + ix];
        const slope = Math.hypot(hx, hz) / (2 * cell);
        const n = noiseAt(x, z, seed);
        biomeColor(c, y, slope, n);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
    }

    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let k = 0;
    for (let iz = 0; iz < nz - 1; iz++) {
      for (let ix = 0; ix < nx - 1; ix++) {
        const a = iz * nx + ix, b = a + 1, cc = a + nx, d = cc + 1;
        idx[k++] = a; idx[k++] = cc; idx[k++] = b;
        idx[k++] = b; idx[k++] = cc; idx[k++] = d;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();

    if (!this.mesh) {
      this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 }));
      this.mesh.receiveShadow = true;
      this.mesh.name = 'terrain';
    } else {
      this.mesh.geometry.dispose();
      this.mesh.geometry = g;
    }

    // 水深贴图：供水面着色器做深浅色与岸线泡沫
    const tex = new THREE.DataTexture(depth, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    if (this.depthTex) this.depthTex.dispose();
    this.depthTex = tex;
    return this.mesh;
  }

  dispose() {
    if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
    if (this.depthTex) this.depthTex.dispose();
  }
}
