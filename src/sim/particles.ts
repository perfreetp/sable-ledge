/**
 * 示踪颗粒场（Structure-of-Arrays）。
 *
 * 每帧推进规则（在 Simulation 的固定帧步中调用）：
 *  v = 层流向（沿等深线）× 层基础速度 × 速度曲线倍率 × 个体差异
 *    + 地形坡降蠕移（∇D 方向，底层加权更强 → 入槽汇聚、绕丘下滑）
 *    + 小幅横向摆动（有机感）
 * 边界 / 浅滩做滑行避让，保证隆起处绕行而不是穿顶。
 *
 * 渲染缓冲（位置 / 颜色 / 尺寸）由 SceneManager 每帧从这里写入 GPU。
 */

import type { LayerId } from '../core/types';
import { Rng, clamp } from '../core/math';
import { CurrentField } from './currentField';
import { DOMAIN, MIN_WATER_DEPTH, SOURCE_ZONE, TerrainField } from './terrain';

export const MAX_PARTICLES = 14000;
export const MAX_AGE = 520;

/** 三层颗粒的颜色（与 UI 图层配色一致） */
export const LAYER_COLORS: Record<LayerId, [number, number, number]> = {
  surface: [0.22, 0.745, 0.988], // #38bdf8
  mid: [0.961, 0.62, 0.027], // #f59e0b
  bottom: [0.91, 0.937, 0.97], // #e8eef7
};

/** 每层点精灵直径（场景米，着色器按距离衰减并限幅） */
export const LAYER_POINT_SIZE: Record<LayerId, number> = {
  surface: 5.6,
  mid: 4.9,
  bottom: 4.2,
};

const LAYER_INDEX: Record<LayerId, number> = { surface: 0, mid: 1, bottom: 2 };
export const INDEX_LAYER: LayerId[] = ['surface', 'mid', 'bottom'];

/** 坡度蠕移系数：位移 = CREEP_K × |∇D| × 层系数（米/帧） */
const CREEP_K = 3.2;
/** 源区颗粒分层权重 */
const LAYER_WEIGHTS = [0.3, 0.46, 0.24];

export interface StepParams {
  frame: number;
  velocityMul: number;
  layerScales: Record<LayerId, number>;
  layerCreep: Record<LayerId, number>;
}

export interface ParticleSnapshot {
  frame: number;
  rngState: number;
  spawnAcc: number;
  cursor: number;
  count: number;
  px: Float32Array;
  pz: Float32Array;
  seed: Float32Array;
  age: Uint16Array;
  layer: Uint8Array;
  active: Uint8Array;
}

export class ParticleField {
  readonly px = new Float32Array(MAX_PARTICLES);
  readonly pz = new Float32Array(MAX_PARTICLES);
  readonly seed = new Float32Array(MAX_PARTICLES);
  readonly age = new Uint16Array(MAX_PARTICLES);
  readonly layer = new Uint8Array(MAX_PARTICLES);
  readonly active = new Uint8Array(MAX_PARTICLES);

  /** 活跃颗粒数（统计用） */
  count = 0;
  /** 下一次分配槽位的轮转游标 */
  private cursor = 0;
  /** 模拟随机源（与 Simulation 共用语义，快照时由 Simulation 统一管理） */
  rng: Rng;
  spawnAcc = 0;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  /** 清空全部颗粒 */
  clear(): void {
    this.active.fill(0);
    this.count = 0;
    this.cursor = 0;
    this.spawnAcc = 0;
  }

  /** 分配一个空闲槽位并写入颗粒 */
  spawn(x: number, z: number, layerId: LayerId, age = 0): number {
    let slot = -1;
    for (let k = 0; k < MAX_PARTICLES; k++) {
      const i = (this.cursor + k) % MAX_PARTICLES;
      if (this.active[i] === 0) {
        slot = i;
        this.cursor = (i + 1) % MAX_PARTICLES;
        break;
      }
    }
    if (slot < 0) return -1;
    this.active[slot] = 1;
    this.px[slot] = x;
    this.pz[slot] = z;
    this.seed[slot] = this.rng.next();
    this.age[slot] = Math.min(age, MAX_AGE - 1);
    this.layer[slot] = LAYER_INDEX[layerId];
    this.count++;
    return slot;
  }

  spawnLayered(x: number, z: number, age = 0): number {
    const li = this.rng.weighted(LAYER_WEIGHTS);
    return this.spawn(x, z, INDEX_LAYER[li], age);
  }

  deactivate(i: number): void {
    if (this.active[i] === 1) {
      this.active[i] = 0;
      this.count--;
    }
  }

  /** 在矩形区域内随机注入 n 个颗粒（区域密度加密事件） */
  spawnInRect(
    xmin: number,
    xmax: number,
    zmin: number,
    zmax: number,
    n: number,
  ): number {
    let added = 0;
    for (let k = 0; k < n; k++) {
      const x = this.rng.range(xmin + 2, xmax - 2);
      const z = this.rng.range(zmin + 2, zmax - 2);
      if (this.spawnLayered(x, z) >= 0) added++;
    }
    return added;
  }

  /** 移除矩形区域内最多 n 个活跃颗粒（区域疏减事件），返回移除数 */
  removeInRect(
    xmin: number,
    xmax: number,
    zmin: number,
    zmax: number,
    n: number,
  ): number {
    let removed = 0;
    for (let i = 0; i < MAX_PARTICLES && removed < n; i++) {
      if (!this.active[i]) continue;
      const x = this.px[i];
      const z = this.pz[i];
      if (x >= xmin && x <= xmax && z >= zmin && z <= zmax) {
        this.deactivate(i);
        removed++;
      }
    }
    return removed;
  }

  /** 源区随机撒一个颗粒 */
  spawnFromSource(): number {
    const x = this.rng.range(
      SOURCE_ZONE.cx - SOURCE_ZONE.hx,
      SOURCE_ZONE.cx + SOURCE_ZONE.hx,
    );
    const z = this.rng.range(
      SOURCE_ZONE.cz - SOURCE_ZONE.hz,
      SOURCE_ZONE.cz + SOURCE_ZONE.hz,
    );
    return this.spawnLayered(x, z);
  }

  /**
   * 初始条件：源区密集起撒 + 沿“源区 → 海山 → 海槽”搬运走廊预铺一批颗粒，
   * 使第 0 帧画面即呈现完整输运格局（确定性，可被检查点复现）。
   */
  seedInitialCorridor(): void {
    // 源区 260 颗
    for (let k = 0; k < 260; k++) this.spawnFromSource();

    // 走廊折线（穿过海山附近，通向海槽）
    const waypoints: Array<[number, number]> = [
      [SOURCE_ZONE.cx, SOURCE_ZONE.cz],
      [-150, 150], // 海山中心附近（实际由流场绕行）
      [120, 40],
      [170, -150], // 海槽中段
      [120, -300],
    ];
    const segments: Array<{ ax: number; az: number; bx: number; bz: number; len: number }> = [];
    let totalLen = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const [ax, az] = waypoints[i];
      const [bx, bz] = waypoints[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      segments.push({ ax, az, bx, bz, len });
      totalLen += len;
    }
    for (let k = 0; k < 460; k++) {
      let t = this.rng.next() * totalLen;
      let seg = segments[0];
      for (const s of segments) {
        if (t <= s.len) {
          seg = s;
          break;
        }
        t -= s.len;
      }
      const u = seg.len === 0 ? 0 : t / seg.len;
      const cx = seg.ax + (seg.bx - seg.ax) * u;
      const cz = seg.az + (seg.bz - seg.az) * u;
      // 垂直于走廊的横向散布
      const dx = seg.bx - seg.ax;
      const dz = seg.bz - seg.az;
      const m = Math.hypot(dx, dz) || 1;
      const perpX = -dz / m;
      const perpZ = dx / m;
      const spread = this.rng.range(-78, 78);
      const x = clamp(cx + perpX * spread + this.rng.range(-10, 10), DOMAIN.xmin + 6, DOMAIN.xmax - 6);
      const z = clamp(cz + perpZ * spread + this.rng.range(-10, 10), DOMAIN.zmin + 6, DOMAIN.zmax - 6);
      this.spawnLayered(x, z, Math.floor(this.rng.range(0, 170)));
    }
  }

  /** 推进所有活跃颗粒一帧 */
  step(terrain: TerrainField, field: CurrentField, params: StepParams): void {
    const dir = { dx: 0, dz: 0 };
    const grad = { gx: 0, gz: 0 };
    const scales = params.layerScales;
    const creeps = params.layerCreep;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.active[i] === 0) continue;
      const x = this.px[i];
      const z = this.pz[i];
      const li = this.layer[i];
      const layerId = INDEX_LAYER[li];
      const age = this.age[i];
      const sd = this.seed[i];

      field.sample(layerId, x, z, dir);

      // 层速度 = 层基础速度 × 用户倍率 × 时间轴速度曲线 × 个体差异
      const base = [3.7, 2.55, 1.45][li];
      const speed = base * scales[layerId] * params.velocityMul * (0.85 + 0.3 * sd);

      // 地形坡降蠕移（指向更深；底层加权）
      terrain.gradient(x, z, grad);
      const gm = Math.hypot(grad.gx, grad.gz);
      let slopeX = 0;
      let slopeZ = 0;
      if (gm > 1e-5) {
        const creep = CREEP_K * gm * creeps[layerId];
        slopeX = (grad.gx / gm) * creep;
        slopeZ = (grad.gz / gm) * creep;
      }

      // 沿流向的小幅横向摆动
      const wob = Math.sin(age * 0.045 + sd * 6.28318) * 0.12;
      const wobX = -dir.dz * wob;
      const wobZ = dir.dx * wob;

      let vx = dir.dx * speed + slopeX + wobX;
      let vz = dir.dz * speed + slopeZ + wobZ;

      let nx = x + vx;
      let nz = z + vz;

      // 出界 → 消亡（搬运到域外观测边界）
      if (
        nx < DOMAIN.xmin + 3 ||
        nx > DOMAIN.xmax - 3 ||
        nz < DOMAIN.zmin + 3 ||
        nz > DOMAIN.zmax - 3
      ) {
        this.deactivate(i);
        continue;
      }

      // 浅滩 / 隆起顶部避让：若新位置过浅，改为仅沿等深线滑行
      const newDepth = terrain.sample(nx, nz);
      if (newDepth < MIN_WATER_DEPTH) {
        const slideX = x + dir.dx * speed * 0.65;
        const slideZ = z + dir.dz * speed * 0.65;
        if (
          terrain.inDomain(slideX, slideZ, 3) &&
          terrain.sample(slideX, slideZ) >= MIN_WATER_DEPTH
        ) {
          nx = slideX;
          nz = slideZ;
        } else {
          // 原地停留一帧，等待流场转向
          this.age[i] = Math.min(age + 1, MAX_AGE - 1);
          continue;
        }
      }

      this.px[i] = nx;
      this.pz[i] = nz;
      this.age[i] = Math.min(age + 1, MAX_AGE);

      if (this.age[i] >= MAX_AGE) this.deactivate(i);
    }
  }

  /** 统计各层活跃数与区域内数量 */
  computeCounts(
    regions: Array<{ id: string; xmin: number; xmax: number; zmin: number; zmax: number }>,
  ): { active: number; byLayer: [number, number, number]; regionCounts: Record<string, number>; avgSpeed: number } {
    const byLayer: [number, number, number] = [0, 0, 0];
    const regionCounts: Record<string, number> = {};
    for (const r of regions) regionCounts[r.id] = 0;
    let speedSum = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.active[i] === 0) continue;
      byLayer[this.layer[i]]++;
      speedSum += [3.7, 2.55, 1.45][this.layer[i]] * (0.85 + 0.3 * this.seed[i]);
      const x = this.px[i];
      const z = this.pz[i];
      for (const r of regions) {
        if (x >= r.xmin && x <= r.xmax && z >= r.zmin && z <= r.zmax) {
          regionCounts[r.id]++;
        }
      }
    }
    return {
      active: this.count,
      byLayer,
      regionCounts,
      avgSpeed: this.count > 0 ? speedSum / this.count : 0,
    };
  }

  snapshot(frame: number): ParticleSnapshot {
    return {
      frame,
      rngState: this.rng.state,
      spawnAcc: this.spawnAcc,
      cursor: this.cursor,
      count: this.count,
      px: this.px.slice(),
      pz: this.pz.slice(),
      seed: this.seed.slice(),
      age: this.age.slice(),
      layer: this.layer.slice(),
      active: this.active.slice(),
    };
  }

  restore(snap: ParticleSnapshot): void {
    this.px.set(snap.px);
    this.pz.set(snap.pz);
    this.seed.set(snap.seed);
    this.age.set(snap.age);
    this.layer.set(snap.layer);
    this.active.set(snap.active);
    this.rng.state = snap.rngState;
    this.spawnAcc = snap.spawnAcc;
    this.cursor = snap.cursor;
    this.count = snap.count;
  }
}
