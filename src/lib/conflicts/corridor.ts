import type { Corridor, Vec2 } from '../types/geometry';
import { vec } from '../geometry/vec';

/** 单段法向（单位），指向线段左侧 */
function normal(a: Vec2, b: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return vec(-dy / len, dx / len);
}

/**
 * 把走廊中心线按 halfWidth 偏移为封闭多边形带（miter 接合、端头封口）。
 * 纯 TS 实现，便于在 node 单测；返回顺时针/逆时针封闭的多边形顶点。
 */
export function corridorToPolygon(c: Corridor): Vec2[] {
  const pts = c.centerline.points;
  if (pts.length < 2) return pts.slice();
  const hw = c.halfWidth as number;
  const left: Vec2[] = [];
  const right: Vec2[] = [];

  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    // 用相邻段平均方向求法向（miter）
    const n = normal(prev, next);
    left.push(vec(pts[i].x + n.x * hw, pts[i].y + n.y * hw));
    right.push(vec(pts[i].x - n.x * hw, pts[i].y - n.y * hw));
  }
  // 左链正向 + 右链反向，端头首尾相连封口
  return left.concat(right.reverse());
}

/** 走廊多边形的轴对齐包围盒 */
export function corridorBox(c: Corridor) {
  const hw = c.halfWidth as number;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of c.centerline.points) {
    minX = Math.min(minX, p.x - hw);
    maxX = Math.max(maxX, p.x + hw);
    minY = Math.min(minY, p.y - hw);
    maxY = Math.max(maxY, p.y + hw);
  }
  return { min: vec(minX, minY), max: vec(maxX, maxY) };
}
