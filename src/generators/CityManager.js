import * as THREE from 'three';
import { Occupancy } from '../core/occupancy.js';
import { ALL_PARAMS } from '../core/params.js';
import { RNG } from '../core/rng.js';
import { TerrainGenerator } from './TerrainGenerator.js';
import { WaterGenerator } from './WaterGenerator.js';
import { RoadGenerator } from './RoadGenerator.js';
import { BuildingGenerator } from './BuildingGenerator.js';
import { LandmarkGenerator } from './LandmarkGenerator.js';
import { VegetationGenerator } from './VegetationGenerator.js';
import { LightingSystem } from './LightingSystem.js';
import { DynamicsSystem } from './DynamicsSystem.js';
import { facadeShared } from '../scene/facade.js';

/**
 * 城市管理：按「脏模块」增量重建。
 *  - 地形参数变更 → 地形 / 水体 / 路网 / 建筑 / 植被 全部重建
 *  - 道路参数变更 → 路网 / 建筑 / 植被 / 车流 重建（地形不动）
 *  - 建筑参数变更 → 建筑 / 植被 重建
 *  - 植被参数变更 → 仅植被
 *  - 光照参数变更 → 仅光照（不重建任何几何）
 */
export class CityManager {
  constructor(scene, renderer) {
    this.scene = scene;
    this.occ = new Occupancy(6);
    this.terrain = new TerrainGenerator();
    this.water = new WaterGenerator();
    this.roads = new RoadGenerator();
    this.buildings = new BuildingGenerator();
    this.landmarks = new LandmarkGenerator();
    this.vegetation = new VegetationGenerator();
    this.dynamics = new DynamicsSystem();
    this.lighting = new LightingSystem(scene, renderer);

    this.lighting.onChange((L, p) => {
      this.water.setLighting(L);
      const lit = this.layers.lights ? L : { ...L, night: 0 };
      this.landmarks.setLighting(lit);
      this.dynamics.setLighting(lit);
      facadeShared.uWindowLight.value = this.layers.lights ? p.windowLight : 0;
    });
    this._attached = false;

    this.seed = 20261112;
    this.params = null;
    this.layers = { buildings: true, roads: true, terrain: true, water: true, vegetation: true, lights: true, labels: true };
    this.stats = { buildings: 0, landmarks: 0, trees: 0, blocks: 0, parks: 0, plazas: 0, roads: 0, ms: 0 };
    this.lastDirty = {};
  }

  _dirty(next, prev, seedChanged) {
    const d = { terrain: false, roads: false, buildings: false, vegetation: false, lighting: false, all: false };
    if (!prev || seedChanged) { d.all = true; d.terrain = d.roads = d.buildings = d.vegetation = d.lighting = true; return d; }
    for (const it of ALL_PARAMS) {
      if (Math.abs((next[it.key] ?? it.def) - (prev[it.key] ?? it.def)) < 1e-9) continue;
      for (const m of it.affects) d[m] = true;
    }
    if (d.terrain) d.roads = d.buildings = d.vegetation = true;
    if (d.roads) d.buildings = d.vegetation = true;
    if (d.buildings) d.vegetation = true;
    return d;
  }

  regenerate(params, seed) {
    const t0 = performance.now();
    const seedChanged = String(seed) !== String(this.seed);
    const d = this._dirty(params, this.params, seedChanged);
    this.lastDirty = d;
    this.seed = String(seed);
    this.params = { ...params };
    // 统一按字符串哈希，保证「初始种子」与「输入框里键入同一值」得到同一座城市
    const seedInt = new RNG(String(seed)).s;
    this.seedInt = seedInt;

    if (d.terrain) {
      this.terrain.generate(params, seedInt);
      this.water.generate(this.terrain, params, seedInt);
    }
    if (d.roads) {
      this.occ.clear();
      this.roads.generate(params, seedInt, this.terrain, this.occ);
      this.dynamics.setup(this.roads, this.terrain, params, seedInt);
    }
    if (d.buildings) this.buildings.generate(params, seedInt, this.terrain, this.occ, this.roads.blocks);
    if (d.terrain) this.landmarks.generate(this.terrain);
    if (d.vegetation) this.vegetation.generate(params, seedInt, this.terrain, this.roads.blocks, this.roads.coast);
    this.lighting.apply(params);

    if (!this._attached) {
      this.scene.add(
        this.terrain.mesh, this.water.outer, this.water.water, ...this.water.ridges,
        this.roads.group, this.buildings.group, this.landmarks.group,
        this.vegetation.group, this.dynamics.group
      );
      this._attached = true;
    }
    this.stats = {
      buildings: this.buildings.stats.buildings,
      parts: this.buildings.stats.parts,
      candidates: this.buildings.stats.candidates,
      blocked: this.buildings.stats.blocked,
      supertall: this.buildings.stats.supertall,
      office: this.buildings.stats.office,
      residential: this.buildings.stats.residential,
      commercial: this.buildings.stats.commercial,
      landmarks: this.landmarks.anchors.length,
      trees: this.vegetation.stats.trees + this.vegetation.stats.mangroves,
      blocks: this.roads.stats.blocks,
      parks: this.roads.stats.parks,
      plazas: this.roads.stats.plazas,
      roads: this.roads.stats.roads,
      ms: Math.round(performance.now() - t0)
    };
    this.applyLayers();
    return this.stats;
  }

  applyLayers() {
    const L = this.layers;
    this.buildings.group.visible = L.buildings;
    this.landmarks.group.visible = L.buildings;
    this.roads.group.visible = L.roads;
    this.terrain.mesh.visible = L.terrain;
    this.water.outer.visible = L.terrain;
    this.water.ridges.forEach((r) => (r.visible = L.terrain));
    this.water.water.visible = L.water;
    this.vegetation.group.visible = L.vegetation;
    if (this.params) this.lighting.apply(this.params);
  }

  setLayer(name, on) {
    this.layers[name] = !!on;
    this.applyLayers();
  }

  /** 用于验证 Seed 可复现：把实例矩阵求和成指纹 */
  fingerprint() {
    let h = 0;
    const acc = (mesh) => {
      const a = mesh.instanceMatrix.array;
      for (let i = 0; i < mesh.count * 16; i++) h = (Math.imul(h, 31) + Math.round(a[i] * 100)) | 0;
      return mesh.count;
    };
    let n = 0;
    for (const k of Object.keys(this.buildings.meshes)) n += acc(this.buildings.meshes[k]);
    for (const k of Object.keys(this.vegetation.meshes)) n += acc(this.vegetation.meshes[k]);
    return { hash: h >>> 0, instances: n };
  }

  update(dt, time, camera, target) {
    this.lighting.update(time, camera);
    this.water.update(time, this.params);
    this.dynamics.update(dt, time);
    if (target) this.lighting.updateShadow(target);
  }
}
