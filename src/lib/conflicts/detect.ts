import type { Corridor, Vec2 } from '../types/geometry';
import type { Conflict, Severity } from '../types/conflicts';
import type { EnvelopeBandDto } from '../types/view-model';
import type { Equipment } from '../types/equipment';
import { mm } from '../units/mm';
import { box, boxIntersect, expand } from '../geometry/box';
import { pointInPolygon, pointToPolyline, segmentsIntersect } from '../geometry/segments';
import { corridorToPolygon, corridorBox } from './corridor';
import { uid } from '../util/ids';

const STROKE_MARGIN = 2; // mm，描边安全余量

interface BandGeom {
  id: string;
  box: ReturnType<typeof corridorBox>;
  polygon: Vec2[];
  corridor: Corridor;
}

function severityFromClearance(clearance: number): Severity {
  if (clearance < 0) return 'blocker';
  if (clearance === 0) return 'warning';
  return 'info';
}

/** 折线对走廊：返回最小净距（负=侵入）与最近点 */
function polylineVsCorridor(poly: Vec2[], band: BandGeom): { clearance: number; nearest: Vec2 } {
  let worst = Infinity;
  let nearestPoint = poly[0];
  for (const p of poly) {
    const inside = pointInPolygon(p, band.polygon);
    if (inside) {
      // 内部点：净距为负，侵入量取到中心线距离 - halfWidth
      const d = pointToPolyline(p, band.corridor.centerline.points).distance;
      const clearance = d - (band.corridor.halfWidth as number);
      if (clearance < worst) {
        worst = clearance;
        nearestPoint = p;
      }
    }
  }
  // 段相交检测（折线穿越带边界）
  for (let i = 0; i < poly.length - 1; i++) {
    for (let j = 0; j < band.polygon.length; j++) {
      const a = band.polygon[j];
      const b = band.polygon[(j + 1) % band.polygon.length];
      if (segmentsIntersect(poly[i], poly[i + 1], a, b)) {
        if (0 < worst) {
          worst = -1;
          nearestPoint = poly[i + 1];
        }
      }
    }
  }
  if (worst === Infinity) {
    // 完全在外：取到中心线最近距离 - halfWidth 为净距
    const r = pointToPolyline(poly[0], band.corridor.centerline.points);
    let best = r;
    for (const p of poly) {
      const rr = pointToPolyline(p, band.corridor.centerline.points);
      if (rr.distance < best.distance) best = rr;
    }
    return { clearance: best.distance - (band.corridor.halfWidth as number), nearest: best.nearest };
  }
  return { clearance: worst, nearest: nearestPoint };
}

export interface DetectInput {
  envelopes: EnvelopeBandDto[];
  corridors: Corridor[];
  equipment: Equipment;
}

/** 扫描包络/档位标记与动线走廊的全部冲突 */
export function detectConflicts(input: DetectInput): Conflict[] {
  const conflicts: Conflict[] = [];
  const bands: BandGeom[] = input.corridors.map((c) => ({
    id: c.id,
    box: corridorBox(c),
    polygon: corridorToPolygon(c),
    corridor: c,
  }));

  for (const env of input.envelopes) {
    const polylines = [env.inner.points, env.outer.points, env.convexHull.points];
    for (const poly of polylines) {
      const pBox = expand(boxFromPoly(poly), STROKE_MARGIN);
      for (const band of bands) {
        if (!boxIntersect(pBox, band.box)) continue;
        const { clearance, nearest } = polylineVsCorridor(poly, band);
        if (clearance <= STROKE_MARGIN) {
          conflicts.push({
            id: uid('conflict'),
            kind: 'envelope-corridor',
            corridorId: band.id,
            location: nearest,
            clearance: mm(Math.round(clearance)),
            severity: severityFromClearance(clearance),
            suggestedAction: clearance < 0 ? 'move-label-side' : 'reroute-leader',
            message: conflictMessage(env.joint, band.id, clearance),
          });
        }
      }
    }
  }

  // 档位极限标记线 vs 走廊
  for (const lv of input.equipment.levels) {
    const y = lv.hookHeight as number;
    const seg = [
      { x: 0 as Vec2['x'], y: y as Vec2['y'] },
      { x: input.equipment.footprint.width, y: y as Vec2['y'] },
    ];
    for (const band of bands) {
      const { clearance, nearest } = polylineVsCorridor(seg, band);
      if (clearance <= STROKE_MARGIN) {
        conflicts.push({
          id: uid('conflict'),
          kind: 'level-corridor',
          levelId: lv.id,
          corridorId: band.id,
          location: nearest,
          clearance: mm(Math.round(clearance)),
          severity: severityFromClearance(clearance),
          suggestedAction: 'move-label-side',
          message: `第${lv.index}档挂钩极限位置与动线「${band.id}」净距 ${Math.round(clearance)}mm`,
        });
      }
    }
  }

  return conflicts;
}

function boxFromPoly(poly: Vec2[]) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return box(minX, minY, maxX, maxY);
}

function conflictMessage(joint: string, corridorId: string, clearance: number): string {
  const jointName: Record<string, string> = {
    shoulder: '肩部',
    elbow: '肘部',
    knee: '膝部',
    hip: '髋部',
    hand: '手部',
  };
  const name = jointName[joint] ?? joint;
  if (clearance < 0) {
    return `${name}活动包络侵入动线「${corridorId}」${Math.abs(Math.round(clearance))}mm`;
  }
  return `${name}活动包络与动线「${corridorId}」净距仅 ${Math.round(clearance)}mm`;
}
