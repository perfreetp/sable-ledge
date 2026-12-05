import type { Box2, Vec2 } from '../types/geometry';
import type { PathDto } from '../types/view-model';
import { boxIntersect, expand } from '../geometry/box';
import { boundingBox } from '../geometry/box';
import { polylineIntersectsSegment } from '../geometry/segments';

/** 路由用障碍：盒障碍（快速过滤）+ 可选路径采样段（精确相交） */
export interface Obstacle {
  id: string;
  box: Box2;
  /** 路径障碍的采样折线（毫米）；盒障碍为 undefined */
  segments?: Vec2[];
}

const OBSTACLE_INFLATE = 1.5; // mm，障碍外膨胀，保证标注不贴线

/** 把场景路径 DTO 转成路由障碍 */
export function pathsToObstacles(paths: PathDto[]): Obstacle[] {
  return paths
    .filter((p) => p.role !== 'dimension' && p.role !== 'leader' && p.role !== 'conflict')
    .map((p) => {
      const b = boundingBox(p.points);
      return {
        id: p.id,
        box: b ? expand(b, OBSTACLE_INFLATE) : { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } },
        segments: p.points,
      };
    });
}

/** 已定标签盒也是障碍 */
export function labelBoxesToObstacles(boxes: { id: string; box: Box2 }[]): Obstacle[] {
  return boxes.map((b) => ({ id: b.id, box: expand(b.box, OBSTACLE_INFLATE) }));
}

/** 候选盒是否与任一障碍盒重叠 */
export function boxHitsObstacle(candidate: Box2, obstacles: Obstacle[]): boolean {
  return obstacles.some((o) => boxIntersect(candidate, o.box));
}

/** 线段是否与障碍相交（盒预检 + 路径段精算） */
export function segmentHitsObstacle(
  a: Vec2,
  b: Vec2,
  obstacles: Obstacle[],
): string | null {
  for (const o of obstacles) {
    const segBox: Box2 = {
      min: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
      max: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) },
    };
    if (!boxIntersect(segBox, o.box)) continue;
    // 盒障碍：线段两端或中段落入即阻挡（用盒相交已足够，路径障碍再精算）
    if (!o.segments) return o.id;
    if (polylineIntersectsSegment(o.segments, a, b, o.box)) return o.id;
  }
  return null;
}
