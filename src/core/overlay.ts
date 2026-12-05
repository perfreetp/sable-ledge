// 斑块多边形 × 规则网格 的精确求交碎片与等级面积统计

import type { Fragment, PatchPolygon, SceneData, StatsSnapshot, PatchStat } from './types';
import { clipPolygonToRect, polygonArea, ringBBox } from './geometry';

/** 为每个斑块构建与网格的裁剪碎片（几何一次构建，阈值变化时只重新归类等级） */
export function buildPatchFragments(patches: PatchPolygon[], cell: number, x0: number, y0: number, cols: number, rows: number): Map<string, Fragment[]> {
  const map = new Map<string, Fragment[]>();
  for (const patch of patches) {
    const frags: Fragment[] = [];
    const bb = ringBBox(patch.ring);
    const iMin = Math.max(0, Math.floor((bb.minX - x0) / cell));
    const iMax = Math.min(cols - 1, Math.floor((bb.maxX - x0) / cell));
    const jMin = Math.max(0, Math.floor((bb.minY - y0) / cell));
    const jMax = Math.min(rows - 1, Math.floor((bb.maxY - y0) / cell));
    for (let j = jMin; j <= jMax; j++) {
      for (let i = iMin; i <= iMax; i++) {
        const rx0 = x0 + i * cell;
        const ry0 = y0 + j * cell;
        const rx1 = rx0 + cell;
        const ry1 = ry0 + cell;
        const clipped = clipPolygonToRect(patch.ring, rx0, ry0, rx1, ry1);
        if (clipped.length >= 3) {
          const area = polygonArea(clipped);
          if (area > 1e-4) frags.push({ cell: j * cols + i, poly: clipped, area });
        }
      }
    }
    map.set(patch.id, frags);
  }
  return map;
}

/** 依据当前 grade 数组汇总斑块各等级面积与全网格等级面积 */
export function computeStats(scene: SceneData): StatsSnapshot {
  const { grade, patches, fragments, spec } = scene;
  const cellArea = spec.cell * spec.cell;

  const gridByGrade: [number, number, number, number] = [0, 0, 0, 0];
  let waterCells = 0;
  for (let k = 0; k < grade.length; k++) {
    const g = grade[k];
    if (g >= 0 && g <= 3) {
      gridByGrade[g] += cellArea;
      waterCells++;
    }
  }

  const patchByGrade: [number, number, number, number] = [0, 0, 0, 0];
  let patchNodata = 0;
  let patchTotal = 0;
  const perPatch: PatchStat[] = [];

  for (const patch of patches) {
    const frags = fragments.get(patch.id) ?? [];
    const byGrade: [number, number, number, number] = [0, 0, 0, 0];
    let nodata = 0;
    let total = 0;
    for (const f of frags) {
      total += f.area;
      const g = grade[f.cell];
      if (g >= 0 && g <= 3) {
        byGrade[g] += f.area;
        patchByGrade[g] += f.area;
      } else {
        nodata += f.area;
        patchNodata += f.area;
      }
    }
    patchTotal += total;
    const unsuitable = byGrade[0];
    perPatch.push({
      id: patch.id,
      name: patch.name,
      species: patch.species,
      total,
      byGrade,
      nodata,
      unsuitable,
      unsuitablePct: total > 0 ? (unsuitable / total) * 100 : 0,
    });
  }

  return { gridByGrade, waterCells, patchByGrade, patchNodata, patchTotal, perPatch };
}

/**
 * 收集某斑块不适宜碎片的并集边界线段（用于红色描边）。
 * 相邻不适宜单元的共享边会出现两次（方向相反、端点一致），按端点键去重后
 * 只保留出现一次的边 —— 即不适宜区域的外轮廓（含斑块边缘与等级过渡台阶）。
 */
export function unsuitableBoundarySegments(frags: Fragment[], grade: Int8Array): Array<{ a: [number, number]; b: [number, number] }> {
  interface Seg {
    a: [number, number];
    b: [number, number];
  }
  const edgeMap = new Map<string, { seg: Seg; count: number }>();
  const key = (p: [number, number]) => `${Math.round(p[0] * 100) / 100},${Math.round(p[1] * 100) / 100}`;
  for (const f of frags) {
    if (grade[f.cell] !== 0) continue;
    const poly = f.poly;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const ka = key(a);
      const kb = key(b);
      const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      const existing = edgeMap.get(ek);
      if (existing) existing.count++;
      else edgeMap.set(ek, { seg: { a, b }, count: 1 });
    }
  }
  const out: Array<{ a: [number, number]; b: [number, number] }> = [];
  for (const v of edgeMap.values()) {
    if (v.count === 1) out.push(v.seg);
  }
  return out;
}
