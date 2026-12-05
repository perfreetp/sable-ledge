import { SpatialHash } from './spatial';

export interface DepthSample { x: number; z: number; depth: number }

/**
 * 反距离加权(IDW)内插器。
 * 半径内无样本时逐级扩大搜索半径,直到 maxRadius。
 */
export class IDWInterpolator {
  private hash: SpatialHash<DepthSample>;
  readonly meanDepth: number;

  constructor(samples: DepthSample[], cellSize = 60) {
    this.hash = new SpatialHash<DepthSample>(cellSize);
    this.hash.addAll(samples);
    let s = 0;
    for (const p of samples) s += p.depth;
    this.meanDepth = samples.length ? s / samples.length : 0;
  }

  /**
   * 返回 (x,z) 处内插水深;实在无数据时返回 null(调用方用 meanDepth 兜底)。
   */
  sample(x: number, z: number, radius = 200, power = 2, maxRadius = 1200): number | null {
    let r = radius;
    while (r <= maxRadius) {
      const nb = this.hash.queryRadius(x, z, r);
      if (nb.length > 0) {
        let wsum = 0, vsum = 0;
        for (const p of nb) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < 1e-6) return p.depth;
          const w = 1 / Math.pow(d, power);
          wsum += w;
          vsum += w * p.depth;
        }
        return vsum / wsum;
      }
      r *= 2;
    }
    return null;
  }
}
