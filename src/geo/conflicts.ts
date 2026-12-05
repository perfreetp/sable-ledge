import type { BathPoint, ConflictPair } from '../types';
import { SpatialHash } from './spatial';

/**
 * 测线交叉冲突检测:
 * 不同测线的水深点水平距离 < horizTol 且水深差 > depthTol 即判为"打架"。
 * 取舍规则:测线优先级 rank 数值小者优先(主测线优先),保留其点,压制对方点。
 */
export function detectConflicts(
  points: BathPoint[],
  lineRank: Map<string, number>,
  horizTol = 6,
  depthTol = 0.3
): ConflictPair[] {
  const active = points.filter(p => !p.suppressed);
  const hash = new SpatialHash<BathPoint>(Math.max(horizTol, 4));
  hash.addAll(active);
  const out: ConflictPair[] = [];
  const seen = new Set<string>();

  for (const p of active) {
    for (const q of hash.queryRadius(p.x, p.z, horizTol)) {
      if (q.id <= p.id || q.lineId === p.lineId) continue;
      const dz = Math.abs(p.depth - q.depth);
      if (dz <= depthTol) continue;
      const key = p.id + '_' + q.id;
      if (seen.has(key)) continue;
      seen.add(key);
      const rp = lineRank.get(p.lineId) ?? 99;
      const rq = lineRank.get(q.lineId) ?? 99;
      const keep = rp <= rq ? p : q;
      const drop = keep === p ? q : p;
      out.push({ a: p, b: q, dz, keep, drop });
    }
  }
  return out;
}

/** 应用取舍:压制所有冲突中落败的点,返回压制数量 */
export function applyConflictResolution(conflicts: ConflictPair[]): number {
  let n = 0;
  for (const c of conflicts) {
    if (!c.drop.suppressed) { c.drop.suppressed = true; n++; }
  }
  return n;
}

/** 按测线分组统计冲突,用于面板展示 */
export function summarizeConflicts(conflicts: ConflictPair[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of conflicts) {
    const k = [c.a.lineId, c.b.lineId].sort().join(' × ');
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}
