import { MAP } from './layout.js';

/** 栅格占用图：防止道路穿过建筑、防止街区互相重叠。 */
export const OCC = { FREE: 0, ROAD: 1, LOT: 2, RESERVED: 3, PARK: 4, ARTERIAL: 5 };

export class Occupancy {
  constructor(cell = 6) {
    this.cs = cell;
    this.nx = Math.ceil(MAP.sizeX / cell);
    this.nz = Math.ceil(MAP.sizeZ / cell);
    this.data = new Uint8Array(this.nx * this.nz);
    this.owner = new Uint8Array(this.nx * this.nz);
  }
  clear() { this.data.fill(0); this.owner.fill(0); }
  idx(x, z) {
    const ix = Math.floor((x - MAP.minX) / this.cs), iz = Math.floor((z - MAP.minZ) / this.cs);
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return -1;
    return iz * this.nx + ix;
  }
  get(x, z) { const i = this.idx(x, z); return i < 0 ? OCC.RESERVED : this.data[i]; }
  ownerAt(x, z) { const i = this.idx(x, z); return i < 0 ? 255 : this.owner[i]; }
  _each(cx, cz, w, d, rot, pad, fn) {
    const c = Math.cos(rot), s = Math.sin(rot);
    const hw = w / 2 + pad, hd = d / 2 + pad;
    const R = Math.hypot(hw, hd);
    const ix0 = Math.max(0, Math.floor((cx - R - MAP.minX) / this.cs));
    const ix1 = Math.min(this.nx - 1, Math.ceil((cx + R - MAP.minX) / this.cs));
    const iz0 = Math.max(0, Math.floor((cz - R - MAP.minZ) / this.cs));
    const iz1 = Math.min(this.nz - 1, Math.ceil((cz + R - MAP.minZ) / this.cs));
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const x = MAP.minX + (ix + 0.5) * this.cs, z = MAP.minZ + (iz + 0.5) * this.cs;
        const dx = x - cx, dz = z - cz;
        const lx = dx * c + dz * s, lz = -dx * s + dz * c;
        if (Math.abs(lx) <= hw && Math.abs(lz) <= hd) fn(iz * this.nx + ix);
      }
    }
  }
  markRect(cx, cz, w, d, rot, v, owner = 0, pad = 1) {
    this._each(cx, cz, w, d, rot, pad, (i) => { this.data[i] = v; this.owner[i] = owner; });
  }
  testRect(cx, cz, w, d, rot, pad = 0) {
    let ok = true;
    this._each(cx, cz, w, d, rot, pad, (i) => { if (this.data[i] !== 0) ok = false; });
    return ok;
  }
  markDisc(cx, cz, r, v, owner = 0) {
    this._each(cx, cz, r * 2, r * 2, 0, 0, (i) => {
      const ix = i % this.nx, iz = (i / this.nx) | 0;
      const x = MAP.minX + (ix + 0.5) * this.cs, z = MAP.minZ + (iz + 0.5) * this.cs;
      if (Math.hypot(x - cx, z - cz) <= r) { this.data[i] = v; this.owner[i] = owner; }
    });
  }
}
