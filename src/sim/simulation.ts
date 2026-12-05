/**
 * Simulation —— 把地形、流场、颗粒、曲线、区域事件组织成确定性的逐帧模拟。
 *
 * 时间轴语义：frame 为整数帧（0..totalFrames）。每 step() 前进一帧：
 *   1. 应用落在该帧的区域密度事件（框选增减，可被拖动重放）；
 *   2. 按密度曲线计算本帧发射量（密度 = 颗/m² 关键帧值，经代表颗粒换算）；
 *   3. 颗粒按速度曲线倍率与分层参数推进；
 *   4. 每 CHECKPOINT_INTERVAL 帧保存全量快照，供拖回时快速寻帧。
 *
 * 寻帧 seekTo(f)：恢复 ≤ f 的最近检查点后逐帧重放，结果确定。
 */

import type {
  AppState,
  CurvePoint,
  LayerId,
  RegionEvent,
} from '../core/types';
import { Rng, clamp, evalCurve } from '../core/math';
import { CurrentField } from './currentField';
import { TerrainField } from './terrain';
import { ParticleField, ParticleSnapshot } from './particles';

const CHECKPOINT_INTERVAL = 20;
/** 密度（颗/m²）→ 每帧发射代表颗粒数 的换算系数（视觉示踪尺度） */
const DENSITY_EMISSION_K = 0.55;
/** 每次区域 ± 事件注入 / 移除的代表颗粒数 */
export const REGION_EVENT_AMOUNT = 110;

export class Simulation {
  readonly terrain = new TerrainField();
  readonly field = new CurrentField(this.terrain);
  readonly particles: ParticleField;
  readonly rng = new Rng(0x5eed1234);

  frame = 0;
  events: RegionEvent[] = [];
  private checkpoints = new Map<number, ParticleSnapshot>();

  /** 由控制器在状态变化时同步 */
  densityCurve: CurvePoint[] = [];
  velocityCurve: CurvePoint[] = [];
  layerScales: Record<LayerId, number> = { surface: 1, mid: 1, bottom: 1 };
  layerCreep: Record<LayerId, number> = { surface: 0.35, mid: 1.0, bottom: 1.9 };
  totalFrames = 240;

  /** 本帧曲线取值（HUD 用） */
  densityValue = 0;
  velocityMul = 1;

  /** 渲染缓冲需要重新上传 */
  dirty = true;

  constructor() {
    this.particles = new ParticleField(this.rng);
    this.reset();
  }

  /** 重建初始条件并清空检查点（保留区域事件日志） */
  reset(): void {
    this.frame = 0;
    this.rng.state = 0x5eed1234;
    this.particles.clear();
    this.particles.rng = this.rng;
    this.particles.seedInitialCorridor();
    this.checkpoints.clear();
    this.densityValue = evalCurve(this.densityCurve, 0);
    this.velocityMul = evalCurve(this.velocityCurve, 0);
    this.saveCheckpoint(0);
    this.dirty = true;
  }

  syncFromState(state: AppState): void {
    this.densityCurve = state.densityCurve;
    this.velocityCurve = state.velocityCurve;
    this.totalFrames = state.totalFrames;
    for (const l of state.layers) {
      this.layerScales[l.id] = l.speedScale;
      this.layerCreep[l.id] = l.creepFactor;
    }
  }

  addRegionEvent(regionId: string, delta: 1 | -1, frame: number): RegionEvent {
    const ev: RegionEvent = {
      id: `re-${this.events.length + 1}-${frame}-${regionId.slice(-4)}`,
      frame: clamp(Math.round(frame), 0, this.totalFrames),
      regionId,
      delta,
      amount: REGION_EVENT_AMOUNT,
    };
    this.events.push(ev);
    this.events.sort((a, b) => a.frame - b.frame);
    return ev;
  }

  /** 立即把一个区域事件作用到当前状态（暂停时点击也能立刻看到反馈） */
  applyEventNow(ev: RegionEvent, regionRect?: {
    xmin: number;
    xmax: number;
    zmin: number;
    zmax: number;
  }): void {
    if (!regionRect) return;
    if (ev.delta === 1) {
      this.particles.spawnInRect(
        regionRect.xmin,
        regionRect.xmax,
        regionRect.zmin,
        regionRect.zmax,
        ev.amount,
      );
    } else {
      this.particles.removeInRect(
        regionRect.xmin,
        regionRect.xmax,
        regionRect.zmin,
        regionRect.zmax,
        ev.amount,
      );
    }
    this.dirty = true;
  }

  private eventsAt(frame: number): RegionEvent[] {
    return this.events.filter((e) => e.frame === frame);
  }

  /** 前进一步（frame + 1） */
  step(): void {
    const next = Math.min(this.totalFrames, this.frame + 1);
    this.frame = next;

    // 区域事件（需要区域矩形；从 state 同步的 regions 由控制器传入）
    const evs = this.eventsAt(next);
    for (const ev of evs) {
      const rect = this.regionRects.get(ev.regionId);
      if (rect) {
        if (ev.delta === 1) {
          this.particles.spawnInRect(
            rect.xmin,
            rect.xmax,
            rect.zmin,
            rect.zmax,
            ev.amount,
          );
        } else {
          this.particles.removeInRect(
            rect.xmin,
            rect.xmax,
            rect.zmin,
            rect.zmax,
            ev.amount,
          );
        }
      }
    }

    this.densityValue = evalCurve(this.densityCurve, next);
    this.velocityMul = evalCurve(this.velocityCurve, next);

    // 密度曲线 → 发射
    const rate = this.densityValue * DENSITY_EMISSION_K;
    this.particles.spawnAcc += rate;
    let toSpawn = Math.floor(this.particles.spawnAcc);
    this.particles.spawnAcc -= toSpawn;
    if (toSpawn > 90) toSpawn = 90; // 单帧上限保护
    for (let k = 0; k < toSpawn; k++) this.particles.spawnFromSource();

    this.particles.step(this.terrain, this.field, {
      frame: next,
      velocityMul: this.velocityMul,
      layerScales: this.layerScales,
      layerCreep: this.layerCreep,
    });

    if (next % CHECKPOINT_INTERVAL === 0) this.saveCheckpoint(next);
    this.dirty = true;
  }

  /** regionId → 矩形（控制器在状态变化时同步） */
  readonly regionRects = new Map<
    string,
    { xmin: number; xmax: number; zmin: number; zmax: number }
  >();

  syncRegions(
    regions: Array<{
      id: string;
      xmin: number;
      xmax: number;
      zmin: number;
      zmax: number;
    }>,
  ): void {
    this.regionRects.clear();
    for (const r of regions) this.regionRects.set(r.id, r);
  }

  private saveCheckpoint(frame: number): void {
    this.checkpoints.set(frame, this.particles.snapshot(frame));
    // 仅保留最近 40 个检查点，防止长时间运行膨胀
    if (this.checkpoints.size > 40) {
      const keys = [...this.checkpoints.keys()].sort((a, b) => a - b);
      const removeCount = this.checkpoints.size - 40;
      for (let i = 0; i < removeCount; i++) this.checkpoints.delete(keys[i]);
    }
  }

  /** 拖动预览：寻帧到 target（确定性重放） */
  seekTo(target: number): void {
    const t = clamp(Math.round(target), 0, this.totalFrames);
    if (t === this.frame) return;

    // 找 ≤ t 的最近检查点
    let ck = 0;
    for (const key of this.checkpoints.keys()) {
      if (key <= t && key > ck) ck = key;
    }
    const snap = this.checkpoints.get(ck);
    if (snap) {
      this.particles.restore(snap);
      this.frame = ck;
    } else {
      this.reset();
    }
    while (this.frame < t) this.step();
    this.dirty = true;
  }

  /** 统计快照（HUD） */
  stats(regions: AppState['regions']): ReturnType<ParticleField['computeCounts']> {
    return this.particles.computeCounts(regions);
  }
}
