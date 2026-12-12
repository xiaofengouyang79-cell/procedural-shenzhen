import * as THREE from 'three';
import { MAP, terrainHeight } from '../core/layout.js';
import { ridged, fbm } from '../core/rng.js';
import { biomeColor, noiseAt } from '../core/biome.js';

const VERT = /* glsl */ `
varying vec3 vW;
void main(){
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */ `
uniform sampler2D uDepth;
uniform vec4 uMap;
uniform vec2 uTex;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform float uNight;
uniform float uReflect;
uniform float uTime;
uniform float uFogDensity;
uniform float uWave;
varying vec3 vW;

void main(){
  vec2 t = (vW.xz - uMap.xy) / uMap.z;
  float d = texture2D(uDepth, (t + 0.5) / uTex).r;
  vec2 p = vW.xz * 0.045;
  float t1 = uTime * 0.55;
  float hx = cos(p.x * 1.3 + t1) * 0.5 + cos((p.x + p.y) * 0.9 - t1 * 1.2) * 0.35 + cos(p.x * 2.9 + p.y * 1.7 + t1 * 1.6) * 0.2;
  float hz = cos(p.y * 1.1 - t1 * 0.9) * 0.5 + cos((p.x - p.y) * 1.4 + t1 * 1.1) * 0.35 + cos(p.y * 3.1 - p.x * 1.3 + t1 * 1.4) * 0.2;
  vec3 n = normalize(vec3(-hx * 0.17 * uWave, 1.0, -hz * 0.17 * uWave));
  vec3 v = normalize(cameraPosition - vW);
  float fres = mix(0.05, 1.0, pow(1.0 - max(dot(n, v), 0.0), 4.0));
  vec3 r = reflect(-v, n);
  r.y = abs(r.y);
  vec3 sky = mix(uSkyHorizon, uSkyZenith, pow(clamp(r.y, 0.0, 1.0), 0.6));
  float shallow = 1.0 - smoothstep(0.0, 0.5, d);
  vec3 base = mix(uDeep, uShallow, shallow * 0.85);
  vec3 col = mix(base, sky, clamp(fres * uReflect, 0.0, 1.0));
  float sd = max(dot(r, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 260.0) * 2.2 + pow(sd, 24.0) * 0.12) * uReflect * (1.0 - 0.72 * uNight);
  // 夜景：近岸处映出城市灯光
  float glow = exp(-d * 5.0) * uNight;
  col += vec3(1.0, 0.72, 0.40) * glow * (0.5 + 0.25 * hx);
  // 岸线泡沫
  float foam = (1.0 - smoothstep(0.004, 0.05, d)) * (0.6 + 0.4 * sin(vW.x * 0.21 + uTime * 1.1) * sin(vW.z * 0.17 - uTime * 0.9));
  col = mix(col, vec3(0.96, 0.97, 0.98) * (1.0 - 0.6 * uNight), clamp(foam, 0.0, 1.0) * 0.55);
  float alpha = mix(0.6, 0.97, smoothstep(0.0, 0.22, d));
  float fd = length(cameraPosition - vW);
  col = mix(col, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * fd * fd));
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class WaterGenerator {
  constructor() {
    this.uniforms = {
      uDepth: { value: null },
      uMap: { value: new THREE.Vector4(MAP.minX, MAP.minZ, MAP.cell, MAP.cell) },
      uTex: { value: new THREE.Vector2(MAP.nx, MAP.nz) },
      uDeep: { value: new THREE.Color(0x1d5a7a) },
      uShallow: { value: new THREE.Color(0x5fb7b0) },
      uSkyHorizon: { value: new THREE.Color(0xcfe3f2) },
      uSkyZenith: { value: new THREE.Color(0x4d8fd6) },
      uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },
      uSunColor: { value: new THREE.Color(0xfff2d8) },
      uFogColor: { value: new THREE.Color(0xcfe3f2) },
      uNight: { value: 0 },
      uReflect: { value: 0.7 },
      uTime: { value: 0 },
      uFogDensity: { value: 0.0004 },
      uWave: { value: 1 }
    };
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
        transparent: true, depthWrite: false
      })
    );
    this.water.name = 'water';
    this.water.renderOrder = 1;

    this.outer = null;
    this.ridges = [];
    this._buildRidges();
  }

  /** 远景层叠山脉：两道环形剪影，随光照变色 */
  _buildRidges() {
    const layers = [
      { r: 3700, base: 90, amp: 300, seed: 11, mix: 0.45 },
      { r: 4700, base: 140, amp: 420, seed: 23, mix: 0.68 }
    ];
    for (const L of layers) {
      const seg = 120;
      const pos = [], idx = [];
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const x = Math.cos(a) * L.r, z = Math.sin(a) * L.r;
        const n = ridged(Math.cos(a) * 3.1, Math.sin(a) * 3.1, L.seed, 4);
        const h = L.base + L.amp * n * (0.55 + 0.45 * fbm(Math.cos(a) * 1.3, Math.sin(a) * 1.3, L.seed + 5, 2));
        pos.push(x, -20, z, x, h, z);
        if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x6f8ea6, fog: false, side: THREE.DoubleSide }));
      m.userData.mix = L.mix;
      m.name = 'ridge';
      this.ridges.push(m);
    }
  }

  generate(terrain, p, seed) {
    this.uniforms.uDepth.value = terrain.depthTex;

    // 外围粗网格地形：让城市边界之外仍有山、海与陆地
    const ext = 4200, cell = 100;
    const n = Math.round((ext * 2) / cell) + 1;
    const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3);
    const c = new THREE.Color();
    for (let iz = 0; iz < n; iz++) {
      for (let ix = 0; ix < n; ix++) {
        const x = -ext + ix * cell, z = -ext + iz * cell;
        const inside = x > MAP.minX + 60 && x < MAP.maxX - 60 && z > MAP.minZ + 60 && z < MAP.maxZ - 60;
        const y = inside ? -60 : terrainHeight(x, z, p, seed) - 1.2;
        const i = (iz * n + ix) * 3;
        pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
        biomeColor(c, y + 1.2, 0.3, noiseAt(x, z, seed), true);
        col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
      }
    }
    const idx = [];
    for (let iz = 0; iz < n - 1; iz++) {
      for (let ix = 0; ix < n - 1; ix++) {
        const cx = -ext + (ix + 0.5) * cell, cz = -ext + (iz + 0.5) * cell;
        if (cx > MAP.minX && cx < MAP.maxX && cz > MAP.minZ && cz < MAP.maxZ) continue;
        const a = iz * n + ix, b = a + 1, cc = a + n, d = cc + 1;
        idx.push(a, cc, b, b, cc, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (!this.outer) {
      this.outer = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
      this.outer.name = 'outer-terrain';
    } else {
      this.outer.geometry.dispose();
      this.outer.geometry = g;
    }
    return this;
  }

  setLighting(L) {
    const u = this.uniforms;
    u.uSkyHorizon.value.copy(L.horizon);
    u.uSkyZenith.value.copy(L.zenith);
    u.uSunDir.value.copy(L.sunDir);
    u.uSunColor.value.copy(L.sunColor);
    u.uFogColor.value.copy(L.fogColor);
    u.uNight.value = L.night;
    u.uFogDensity.value = L.fogDensity;
    u.uDeep.value.copy(L.waterDeep);
    u.uShallow.value.copy(L.waterShallow);
    for (const r of this.ridges) {
      r.material.color.copy(L.ridgeColor).lerp(L.fogColor, r.userData.mix);
    }
  }

  update(time, p) {
    this.uniforms.uTime.value = time;
    this.uniforms.uReflect.value = p.waterReflect;
  }

  dispose() {
    this.water.geometry.dispose(); this.water.material.dispose();
    if (this.outer) { this.outer.geometry.dispose(); this.outer.material.dispose(); }
    this.ridges.forEach((r) => { r.geometry.dispose(); r.material.dispose(); });
  }
}
