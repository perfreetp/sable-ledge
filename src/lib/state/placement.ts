import type { Equipment } from '../types/equipment';
import type { Vec2 } from '../types/geometry';
import { vec, add } from '../geometry/vec';

/**
 * 把以踝为原点的矢状面姿态（x 向前、y 向上）定位到侧立面框架局部坐标。
 * 踝放在底座横梁上、立柱内侧靠前，留出足长空间。
 */
export function placeAnkleInElevation(e: Equipment): Vec2 {
  const t = e.tube.outer as number;
  // 踝 x：左立柱内缘 + 一段足长；y：底座顶面
  return vec(t * 1.4, (e.baseHeight as number) || 0);
}

/** 平移一组毫米点 */
export function translatePoints(points: Vec2[], offset: Vec2): Vec2[] {
  return points.map((p) => add(p, offset));
}

/** 俯视：把矢状面 x（前后）映射到占地深度方向，取身体中线宽度位置 */
export function planBodyCenter(e: Equipment): { x: number; y: number } {
  return {
    x: (e.footprint.width as number) / 2,
    y: (e.footprint.depth as number) * 0.55,
  };
}
