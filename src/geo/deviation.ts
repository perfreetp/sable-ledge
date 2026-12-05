import type { BathPoint, DeviationStats } from '../types';
import { SpatialHash } from './spatial';

interface VRec { x: number; z: number; i: number }

export interface DeviationResult {
  perPoint: Float32Array;    // 每个实测点:最近网格顶点与实测水深的偏差(m)
  perVertex: Float32Array;   // 每个顶点:最近实测点的水深偏差(m,无邻近点为 0)
  hasData: Uint8Array;       // 顶点附近是否有实测点
  stats: DeviationStats;
}

/** 网格顶点与实测水深点的贴合偏差 */
export function computeDeviations(
  xs: Float32Array,
  zs: Float32Array,
  ys: Float32Array,
  points: BathPoint[],
  threshold: number,
  searchCell = 40
): DeviationResult {
  const vhash = new SpatialHash<VRec>(searchCell);
  const n = xs.length;
  for (let i = 0; i < n; i++) vhash.add({ x: xs[i], z: zs[i], i });

  const active = points.filter(p => !p.suppressed);
  const perPoint = new Float32Array(points.length);
  let max = 0, sum = 0, sum2 = 0, over = 0;

  for (const p of points) {
    if (p.suppressed) { perPoint[p.id] = 0; continue; }
    const v = vhash.nearest(p.x, p.z, searchCell * 3);
    const dev = v ? Math.abs(ys[v.i] - -p.depth) : 0;
    perPoint[p.id] = dev;
    max = Math.max(max, dev);
    sum += dev;
    sum2 += dev * dev;
    if (dev > threshold) over++;
  }

  // 顶点侧:找最近实测点,用其水深对比
  const phash = new SpatialHash<BathPoint>(searchCell);
  phash.addAll(active);
  const perVertex = new Float32Array(n);
  const hasData = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = phash.nearest(xs[i], zs[i], searchCell * 2);
    if (p) {
      perVertex[i] = Math.abs(ys[i] - -p.depth);
      hasData[i] = 1;
    }
  }

  const cnt = active.length || 1;
  return {
    perPoint, perVertex, hasData,
    stats: {
      max,
      mean: sum / cnt,
      rms: Math.sqrt(sum2 / cnt),
      overCount: over,
      pointCount: active.length,
    },
  };
}

/** 偏差 → 颜色(蓝→绿→黄→红) */
export function deviationColor(t: number): [number, number, number] {
  const x = Math.max(0, Math.min(1, t));
  if (x < 0.33) { // 蓝→绿
    const k = x / 0.33;
    return [0.15 * (1 - k), 0.35 + 0.45 * k, 0.85 * (1 - k) + 0.15 * k];
  } else if (x < 0.66) { // 绿→黄
    const k = (x - 0.33) / 0.33;
    return [0.15 + 0.8 * k, 0.8, 0.15 * (1 - k)];
  }
  const k = (x - 0.66) / 0.34; // 黄→红
  return [0.95, 0.8 * (1 - k) + 0.1, 0.15 * (1 - k) + 0.05];
}
