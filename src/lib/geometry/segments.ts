import type { Box2, Vec2 } from '../types/geometry';
import { boxIntersect } from './box';
import { sub, cross, dot, clamp } from './vec';

/** 线段 [a,b] 与 [c,d] 是否相交（含端点接触） */
export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const r = sub(b, a);
  const s = sub(d, c);
  const rxs = cross(r, s);
  const qp = sub(c, a);
  if (rxs === 0) {
    // 共线：用包围盒判断重叠
    if (cross(qp, r) !== 0) return false;
    return boxIntersect(
      { min: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, max: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) } },
      { min: { x: Math.min(c.x, d.x), y: Math.min(c.y, d.y) }, max: { x: Math.max(c.x, d.x), y: Math.max(c.y, d.y) } },
    );
  }
  const t = cross(qp, s) / rxs;
  const u = cross(qp, r) / rxs;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

/** 点 p 到线段 [a,b] 的距离，以及最近点 */
export function pointToSegment(p: Vec2, a: Vec2, b: Vec2): { distance: number; nearest: Vec2 } {
  const ab = sub(b, a);
  const lenSq = dot(ab, ab);
  if (lenSq === 0) {
    return { distance: Math.hypot(p.x - a.x, p.y - a.y), nearest: a };
  }
  const t = clamp(dot(sub(p, a), ab) / lenSq, 0, 1);
  const nearest = { x: (a.x + ab.x * t) as Vec2['x'], y: (a.y + ab.y * t) as Vec2['y'] };
  return { distance: Math.hypot(p.x - nearest.x, p.y - nearest.y), nearest };
}

/** 点到折线的最短距离与最近点 */
export function pointToPolyline(p: Vec2, poly: Vec2[]): { distance: number; nearest: Vec2 } {
  let best = { distance: Infinity, nearest: p };
  for (let i = 0; i < poly.length - 1; i++) {
    const r = pointToSegment(p, poly[i], poly[i + 1]);
    if (r.distance < best.distance) best = r;
  }
  if (poly.length === 1) return pointToSegment(p, poly[0], poly[0]);
  return best;
}

/** 折线是否与某线段相交（先 AABB 预检） */
export function polylineIntersectsSegment(poly: Vec2[], a: Vec2, b: Vec2, polyBox?: Box2): boolean {
  if (polyBox) {
    const segBox: Box2 = {
      min: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) },
      max: { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) },
    };
    if (!boxIntersect(polyBox, segBox)) return false;
  }
  for (let i = 0; i < poly.length - 1; i++) {
    if (segmentsIntersect(poly[i], poly[i + 1], a, b)) return true;
  }
  return false;
}

/** 射线法判断点是否在多边形内（边界点视为内部） */
export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    const intersect =
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 点到多边形边界的最短距离（内部点返回 0） */
export function pointToPolygonBoundary(p: Vec2, poly: Vec2[]): number {
  if (pointInPolygon(p, poly)) return 0;
  return pointToPolyline(p, poly).distance;
}
