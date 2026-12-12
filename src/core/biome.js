import * as THREE from 'three';
import { fbm, smoothstep } from './rng.js';
import { CITY_Y } from './layout.js';

const C = (hex) => new THREE.Color(hex);
export const BIOME = {
  sand: C(0xd6c49a), seabed: C(0x7c9a96), deep: C(0x3f6672),
  urban: C(0xc6c1b1), urban2: C(0xb9b3a2),
  grass: C(0x6c9a4e), forest: C(0x3f7038), forestDark: C(0x2e5a30),
  rock: C(0x857e72)
};

/** 地表配色：海床 / 沙滩 / 城市用地 / 植被 / 岩石。rural=true 时平地按郊野绿地处理（用于城市边界之外） */
export function biomeColor(out, y, slope, n, rural = false) {
  if (y < 0) {
    out.copy(BIOME.sand).lerp(BIOME.seabed, smoothstep(0, 6, -y)).lerp(BIOME.deep, smoothstep(6, 26, -y));
  } else if (y < CITY_Y - 0.3) {
    out.copy(BIOME.sand).lerp(BIOME.grass, smoothstep(CITY_Y - 1.2, CITY_Y - 0.3, y) * 0.6);
  } else if (y < 5.5 && !rural) {
    out.copy(BIOME.urban).lerp(BIOME.urban2, n).lerp(BIOME.grass, smoothstep(3.4, 5.5, y));
  } else {
    out.copy(BIOME.grass).lerp(BIOME.forest, smoothstep(5, 45, y)).lerp(BIOME.forestDark, smoothstep(45, 150, y));
    out.lerp(BIOME.rock, smoothstep(0.45, 0.9, slope) * 0.8);
    if (!rural) out.lerp(BIOME.urban, (1 - smoothstep(5.5, 9, y)) * 0.5);
  }
  return out;
}

export function noiseAt(x, z, seed) {
  return fbm(x * 0.01, z * 0.01, seed + 3, 3);
}
