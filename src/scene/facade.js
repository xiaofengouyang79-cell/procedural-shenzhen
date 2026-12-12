import * as THREE from 'three';

// 立面着色器：在 MeshStandardMaterial 上打补丁，按「世界单位」程序化生成
// 玻璃幕墙 / 横向带窗 / 竖向线条 / 住宅分格 / 无窗素面，并支持夜间窗灯。
// 所有建筑共用一个 InstancedMesh 批次，窗格尺寸由实例缩放推导，不会被拉伸。

export const facadeShared = {
  uNight: { value: 0 },
  uWindowLight: { value: 1 },
  uSkyTint: { value: new THREE.Color(0x9fc4e8) }
};

const VERT_PARS = /* glsl */ `
varying vec2 vFuv;
varying float vRoof;
varying float vSeed;
`;

const VERT_BODY = /* glsl */ `
#ifdef FACADE_UV_ATTR
  vFuv = uv;
  vRoof = step(0.7, normal.y);
  vSeed = 0.37;
#else
  #ifdef USE_INSTANCING
    vec3 iSc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vec3 iOff = instanceMatrix[3].xyz;
  #else
    vec3 iSc = vec3(1.0);
    vec3 iOff = vec3(0.0);
  #endif
  vec3 an = abs(normal);
  float uu = an.x > 0.5 ? position.z * iSc.z + iOff.z : position.x * iSc.x + iOff.x;
  vFuv = vec2(uu, position.y * iSc.y);
  vRoof = step(0.5, normal.y);
  vSeed = fract(iOff.x * 0.137 + iOff.z * 0.291);
#endif
`;

const FRAG_PARS = /* glsl */ `
uniform vec2 uCell;
uniform float uFrameW;
uniform float uFrameH;
uniform vec3 uGlass;
uniform vec3 uGlass2;
uniform vec3 uFrameColor;
uniform vec3 uRoofColor;
uniform float uStyle;
uniform float uLitRatio;
uniform float uNight;
uniform float uWindowLight;
uniform vec3 uSkyTint;
varying vec2 vFuv;
varying float vRoof;
varying float vSeed;
float hash12(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * .1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

const FRAG_BODY = /* glsl */ `
vec3 fEmit = vec3(0.0);
if (vRoof > 0.5) {
  diffuseColor.rgb = uRoofColor * (0.82 + 0.3 * vSeed);
} else if (uStyle > 4.5) {
  diffuseColor.rgb = uFrameColor;
} else {
  vec2 cell = vec2(vFuv.x / uCell.x, vFuv.y / uCell.y);
  vec2 id = floor(cell);
  vec2 f = fract(cell);
  float wx = smoothstep(uFrameW, uFrameW + 0.03, f.x) * (1.0 - smoothstep(1.0 - uFrameW - 0.03, 1.0 - uFrameW, f.x));
  float wy = smoothstep(uFrameH, uFrameH + 0.04, f.y) * (1.0 - smoothstep(1.0 - uFrameH - 0.04, 1.0 - uFrameH, f.y));
  float fWin = wx * wy;
  float avg = 0.7;
  if (uStyle > 0.5 && uStyle < 1.5) {
    fWin = smoothstep(0.22, 0.30, f.y) * (1.0 - smoothstep(0.80, 0.88, f.y));
    avg = 0.55;
  } else if (uStyle > 1.5 && uStyle < 2.5) {
    fWin = smoothstep(0.10, 0.18, f.x) * (1.0 - smoothstep(0.82, 0.90, f.x));
    avg = 0.68;
  } else if (uStyle > 2.5 && uStyle < 3.5) {
    float rx = smoothstep(0.16, 0.24, f.x) * (1.0 - smoothstep(0.76, 0.84, f.x));
    float ry = smoothstep(0.20, 0.28, f.y) * (1.0 - smoothstep(0.72, 0.80, f.y));
    fWin = rx * ry;
    avg = 0.42;
  } else if (uStyle > 3.5) {
    fWin = smoothstep(0.10, 0.16, f.y) * (1.0 - smoothstep(0.84, 0.90, f.y)) * (0.55 + 0.45 * smoothstep(0.05, 0.12, f.x));
    avg = 0.6;
  }
  // 远处窗格小于像素时退化为平均亮度，避免闪烁
  float fw = max(fwidth(cell.x), fwidth(cell.y));
  float fade = clamp(1.0 - (fw - 0.3) / 0.45, 0.0, 1.0);
  fWin = mix(avg, fWin, fade);

  vec3 tint = vec3(1.0);
  #ifdef USE_COLOR
    tint = vColor;
  #endif
  vec3 glass = mix(uGlass, uGlass2, hash12(id * 0.37 + vSeed * 17.0) * 0.6);
  float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0.0, 1.0), 3.0);
  glass = mix(glass, uSkyTint, 0.16 + 0.52 * fres);
  diffuseColor.rgb = mix(uFrameColor, glass, fWin) * tint;

  float r1 = hash12(id + vSeed * 91.7);
  float r2 = hash12(vec2(id.y * 3.1, vSeed * 57.3));
  float lit = step(1.0 - uLitRatio, mix(r1, r2, 0.45));
  lit = mix(uLitRatio * 0.38, lit, fade);
  vec3 lamp = mix(vec3(1.0, 0.74, 0.42), vec3(0.78, 0.90, 1.0), step(0.78, hash12(id * 1.7 + vSeed)));
  fEmit = lamp * fWin * lit * 0.9;
}
`;

export function createFacadeMaterial(o = {}) {
  const {
    style = 0, cell = [2.4, 3.6], frame = 0.08,
    glass = 0x6f93b5, glass2 = 0x47698c, frameColor = 0xd6dade, roofColor = 0x8d9296,
    litRatio = 0.42, uvAttr = false, roughness = 0.3, metalness = 0.38
  } = o;
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness, metalness });
  const uniforms = {
    uCell: { value: new THREE.Vector2(cell[0], cell[1]) },
    uFrameW: { value: frame },
    uFrameH: { value: frame * 1.25 },
    uGlass: { value: new THREE.Color(glass) },
    uGlass2: { value: new THREE.Color(glass2) },
    uFrameColor: { value: new THREE.Color(frameColor) },
    uRoofColor: { value: new THREE.Color(roofColor) },
    uStyle: { value: style },
    uLitRatio: { value: litRatio },
    ...facadeShared
  };
  mat.userData.uniforms = uniforms;
  if (uvAttr) mat.defines = { FACADE_UV_ATTR: '' };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_BODY}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += fEmit * uNight * uWindowLight;`);
  };
  mat.customProgramCacheKey = () => 'facade-v1';
  return mat;
}

/** 立面风格预设（对应不同建筑类型） */
export const FACADE_STYLES = {
  curtain: { style: 0, cell: [2.0, 3.4], frame: 0.07, glass: 0x7fa6c8, glass2: 0x4f7599, frameColor: 0xdfe4e8, litRatio: 0.22 },
  curtainDark: { style: 0, cell: [1.9, 3.3], frame: 0.06, glass: 0x4c6a8a, glass2: 0x2f4660, frameColor: 0x9aa3ab, litRatio: 0.24 },
  band: { style: 1, cell: [2.2, 3.2], frame: 0.08, glass: 0x86a9c4, glass2: 0x5b7f9f, frameColor: 0xe6e8ea, litRatio: 0.2 },
  fin: { style: 2, cell: [1.5, 3.4], frame: 0.08, glass: 0x7494b0, glass2: 0x4d6c88, frameColor: 0xd9dcd8, litRatio: 0.2 },
  residential: { style: 3, cell: [2.2, 2.9], frame: 0.1, glass: 0x7b97ad, glass2: 0x5d7a92, frameColor: 0xe9e2d4, roofColor: 0x9a8f86, litRatio: 0.17 },
  residentialWarm: { style: 3, cell: [2.1, 2.8], frame: 0.1, glass: 0x8097a8, glass2: 0x60788c, frameColor: 0xdfc9ae, roofColor: 0x8f8377, litRatio: 0.16 },
  tech: { style: 4, cell: [2.6, 3.4], frame: 0.08, glass: 0x5f86a8, glass2: 0x3d5f7e, frameColor: 0xc9d2d8, litRatio: 0.26 },
  retail: { style: 1, cell: [3.6, 4.0], frame: 0.1, glass: 0x93b2c8, glass2: 0x6c8ea8, frameColor: 0xf0ece2, roofColor: 0xa39c92, litRatio: 0.4 },
  plain: { style: 5, cell: [3, 3], frame: 0.1, glass: 0x999999, glass2: 0x888888, frameColor: 0xb9bcbd, roofColor: 0x8d9296, litRatio: 0 }
};
