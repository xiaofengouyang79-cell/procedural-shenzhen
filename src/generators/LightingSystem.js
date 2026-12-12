import * as THREE from 'three';
import { facadeShared } from '../scene/facade.js';
import { clamp, lerp } from '../core/rng.js';

const C = (hex) => new THREE.Color(hex);
const k = (o) => ({
  zen: C(o.zen), hor: C(o.hor), sun: C(o.sun), hemiS: C(o.hemiS), hemiG: C(o.hemiG), fog: C(o.fog),
  deep: C(o.deep), shallow: C(o.shallow), ridge: C(o.ridge),
  sunI: o.sunI, hemiI: o.hemiI, fogD: o.fogD, night: o.night, exp: o.exp, cloud: o.cloud
});

const NIGHT = { zen: 0x070d20, hor: 0x16213d, sun: 0x8fa8dc, hemiS: 0x33466e, hemiG: 0x141821, fog: 0x111a30, deep: 0x07131f, shallow: 0x10293a, ridge: 0x101a2c, sunI: 0.26, hemiI: 0.5, fogD: 0.00042, night: 1, exp: 1.05, cloud: 0.3 };
const KEYS = [
  { t: 0, ...k(NIGHT) },
  { t: 5.3, ...k(NIGHT) },
  { t: 6.2, ...k({ zen: 0x2d4c80, hor: 0xeaa07a, sun: 0xffb07a, hemiS: 0x6f86b0, hemiG: 0x4a4038, fog: 0xd8a58c, deep: 0x1b3d52, shallow: 0x4f8a8c, ridge: 0x51627a, sunI: 0.9, hemiI: 0.6, fogD: 0.00055, night: 0.5, exp: 1.0, cloud: 0.4 }) },
  { t: 7.6, ...k({ zen: 0x3f7fce, hor: 0xf0dcc4, sun: 0xffe4bc, hemiS: 0x9fc4ea, hemiG: 0x6b6658, fog: 0xe6dccb, deep: 0x1d587a, shallow: 0x5fb2ae, ridge: 0x6a86a0, sunI: 2.0, hemiI: 0.85, fogD: 0.00048, night: 0.03, exp: 1.0, cloud: 0.35 }) },
  { t: 10.5, ...k({ zen: 0x3b7dd2, hor: 0xcfe4f6, sun: 0xfff5e2, hemiS: 0xb4d4f2, hemiG: 0x77705f, fog: 0xd2e4f3, deep: 0x1c5c80, shallow: 0x5fbcb4, ridge: 0x6f8ea8, sunI: 2.5, hemiI: 0.95, fogD: 0.0004, night: 0, exp: 1.0, cloud: 0.45 }) },
  { t: 15.5, ...k({ zen: 0x3f7bcc, hor: 0xd6e2ee, sun: 0xfff0d6, hemiS: 0xb0cdea, hemiG: 0x77705f, fog: 0xd6e2ec, deep: 0x1c587a, shallow: 0x5eb4ae, ridge: 0x6f8ea8, sunI: 2.4, hemiI: 0.92, fogD: 0.00042, night: 0, exp: 1.0, cloud: 0.45 }) },
  { t: 17.2, ...k({ zen: 0x3a6cb4, hor: 0xf6c78c, sun: 0xffc078, hemiS: 0x9aa9c8, hemiG: 0x6b5c48, fog: 0xe8bd8e, deep: 0x1f4c68, shallow: 0x5f9c98, ridge: 0x6c7c92, sunI: 2.0, hemiI: 0.8, fogD: 0.0005, night: 0.1, exp: 1.0, cloud: 0.5 }) },
  { t: 18.1, ...k({ zen: 0x2b4c90, hor: 0xf0884e, sun: 0xff8546, hemiS: 0x8088b4, hemiG: 0x544338, fog: 0xd8966f, deep: 0x1c3a56, shallow: 0x6a7f8c, ridge: 0x5a5f7c, sunI: 1.35, hemiI: 0.68, fogD: 0.00058, night: 0.5, exp: 1.0, cloud: 0.55 }) },
  { t: 19.0, ...k({ zen: 0x15254f, hor: 0x70507a, sun: 0x9a7aa8, hemiS: 0x4a5a8c, hemiG: 0x24222c, fog: 0x4a3f5c, deep: 0x0e2034, shallow: 0x2a4a5c, ridge: 0x2a3048, sunI: 0.45, hemiI: 0.58, fogD: 0.0005, night: 0.86, exp: 1.02, cloud: 0.4 }) },
  { t: 20.2, ...k(NIGHT) },
  { t: 24, ...k(NIGHT) }
];

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uNight;
uniform float uTime;
uniform float uCloud;
varying vec3 vDir;
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; }
  return s;
}
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 col = mix(uHorizon, uZenith, pow(h, 0.42));
  if (d.y < 0.0) col = mix(uHorizon, uHorizon * 0.72, clamp(-d.y * 3.0, 0.0, 1.0));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 900.0) * 5.0 + pow(sd, 42.0) * 0.32 + pow(sd, 6.0) * 0.10);
  if (uNight > 0.01) {
    vec2 sp = d.xz / (abs(d.y) + 0.35) * 90.0;
    vec2 id = floor(sp);
    float star = step(0.986, hash(id)) * smoothstep(0.34, 0.0, length(fract(sp) - 0.5));
    col += vec3(star) * uNight * (0.5 + 0.5 * hash(id + 3.0)) * smoothstep(0.02, 0.3, d.y);
  }
  if (d.y > 0.01) {
    vec2 cp = d.xz / (d.y + 0.12) * 1.4 + vec2(uTime * 0.006, uTime * 0.002);
    float c = fbm(cp * 1.6);
    c = smoothstep(0.5 - uCloud * 0.22, 0.86, c);
    vec3 cc = mix(uHorizon * 1.05, vec3(1.0), 0.5) * (1.0 - 0.72 * uNight) + uSunColor * 0.25 * pow(sd, 4.0);
    col = mix(col, cc, c * smoothstep(0.02, 0.22, d.y) * 0.72);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** 日夜光照系统：太阳/月光、天穹、雾、曝光、窗灯、水面与远山颜色联动。 */
export class LightingSystem {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.near = 100; sc.far = 2600;
    sc.left = -460; sc.right = 460; sc.top = 460; sc.bottom = -460;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = new THREE.FogExp2(0xcfe4f5, 0.0004);

    this.skyUniforms = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunColor: { value: new THREE.Color() },
      uNight: { value: 0 }, uTime: { value: 0 }, uCloud: { value: 0.4 }
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(6000, 32, 16),
      new THREE.ShaderMaterial({ uniforms: this.skyUniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false })
    );
    this.sky.name = 'sky';
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    this.L = {
      zenith: new THREE.Color(), horizon: new THREE.Color(), sunColor: new THREE.Color(),
      sunDir: new THREE.Vector3(0, 1, 0), fogColor: new THREE.Color(), fogDensity: 0.0004,
      night: 0, waterDeep: new THREE.Color(), waterShallow: new THREE.Color(), ridgeColor: new THREE.Color(),
      sunIntensity: 2, hemiIntensity: 1, exposure: 1
    };
    this.listeners = [];
  }

  onChange(fn) { this.listeners.push(fn); }

  apply(p) {
    const L = this.L;
    const t = ((p.time % 24) + 24) % 24;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].t <= t) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const f = clamp((t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
    const mix = (k1) => lerp(a[k1], b[k1], f);
    L.zenith.copy(a.zen).lerp(b.zen, f);
    L.horizon.copy(a.hor).lerp(b.hor, f);
    L.sunColor.copy(a.sun).lerp(b.sun, f);
    L.fogColor.copy(a.fog).lerp(b.fog, f);
    L.waterDeep.copy(a.deep).lerp(b.deep, f);
    L.waterShallow.copy(a.shallow).lerp(b.shallow, f);
    L.ridgeColor.copy(a.ridge).lerp(b.ridge, f);
    L.night = mix('night');
    L.sunIntensity = mix('sunI');
    L.hemiIntensity = mix('hemiI') * p.ambientIntensity;
    L.exposure = mix('exp');
    L.fogDensity = mix('fogD') * (0.15 + p.fogIntensity * 1.6);

    // 太阳方位：6 点正东、12 点正南偏东、18 点正西
    const day = t > 5.6 && t < 19.0;
    const phi = ((t - 6) / 12) * Math.PI;
    let elev = Math.sin(phi) * 66 + p.sunElevation;
    if (day) {
      const e = (clamp(elev, 5, 86) * Math.PI) / 180;
      L.sunDir.set(Math.cos(phi) * Math.cos(e), Math.sin(e), (Math.sin(phi) * 0.55 + 0.32) * Math.cos(e)).normalize();
      this.sun.color.copy(L.sunColor);
      this.sun.intensity = L.sunIntensity * (elev < 5 ? 0.55 : 1);
    } else {
      L.sunDir.set(-0.42, 0.62, -0.36).normalize(); // 夜间：月光
      this.sun.color.set(0x8fa8dc);
      this.sun.intensity = 0.32;
    }
    this.hemi.color.copy(a.hemiS).lerp(b.hemiS, f);
    this.hemi.groundColor.copy(a.hemiG).lerp(b.hemiG, f);
    this.hemi.intensity = L.hemiIntensity;
    this.scene.fog.color.copy(L.fogColor);
    this.scene.fog.density = L.fogDensity;
    this.renderer.toneMappingExposure = L.exposure;

    const su = this.skyUniforms;
    su.uZenith.value.copy(L.zenith);
    su.uHorizon.value.copy(L.horizon);
    su.uSunDir.value.copy(L.sunDir);
    su.uSunColor.value.copy(L.sunColor);
    su.uNight.value = L.night;
    su.uCloud.value = mix('cloud');

    facadeShared.uNight.value = L.night;
    facadeShared.uWindowLight.value = p.windowLight;
    facadeShared.uSkyTint.value.copy(L.horizon).lerp(L.zenith, 0.35);

    for (const fn of this.listeners) fn(L, p);
    return L;
  }

  /** 阴影相机跟随观察目标 */
  updateShadow(target) {
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).addScaledVector(this.L.sunDir, 1300);
    this.sun.target.updateMatrixWorld();
  }

  update(time, camera) {
    this.skyUniforms.uTime.value = time;
    this.sky.position.copy(camera.position);
  }
}
