import type { Box2, Vec2 } from '../types/geometry';
import type { Mm } from '../units/mm';
import { vec } from './vec';

export const box = (minX: number, minY: number, maxX: number, maxY: number): Box2 => ({
  min: vec(minX, minY),
  max: vec(maxX, maxY),
});

/** 由任意两点（不要求顺序）构造包围盒 */
export const boxFromPoints = (a: Vec2, b: Vec2): Box2 =>
  box(
    Math.min(a.x, b.x),
    Math.min(a.y, b.y),
    Math.max(a.x, b.x),
    Math.max(a.y, b.y),
  );

export const boxWidth = (b: Box2): Mm => (b.max.x - b.min.x) as Mm;
export const boxHeight = (b: Box2): Mm => (b.max.y - b.min.y) as Mm;
export const boxCenter = (b: Box2): Vec2 =>
  vec((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2);

/** 四边各外扩 d（负值内缩） */
export const expand = (b: Box2, d: number): Box2 =>
  box(b.min.x - d, b.min.y - d, b.max.x + d, b.max.y + d);

/** 两个 AABB 是否相交（含边界接触） */
export const boxIntersect = (a: Box2, b: Box2): boolean =>
  a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.y <= b.max.y && a.max.y >= b.min.y;

/** 点是否在盒内（含边界） */
export const boxContains = (b: Box2, p: Vec2): boolean =>
  p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y;

/** 点到 AABB 的最近点（盒内返回该点） */
export const clampToBox = (b: Box2, p: Vec2): Vec2 =>
  vec(
    Math.min(b.max.x, Math.max(b.min.x, p.x)),
    Math.min(b.max.y, Math.max(b.min.y, p.y)),
  );

/** 点到盒的距离（盒内为 0） */
export const distanceToBox = (b: Box2, p: Vec2): number => {
  const c = clampToBox(b, p);
  return Math.hypot(p.x - c.x, p.y - c.y);
};

/** 一组点的最小外接 AABB；空数组返回 null */
export const boundingBox = (points: Vec2[]): Box2 | null => {
  if (points.length === 0) return null;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return box(minX, minY, maxX, maxY);
};

/** 多个盒的并集；空数组返回 null */
export const unionBoxes = (boxes: Box2[]): Box2 | null => {
  if (boxes.length === 0) return null;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.min.x);
    minY = Math.min(minY, b.min.y);
    maxX = Math.max(maxX, b.max.x);
    maxY = Math.max(maxY, b.max.y);
  }
  return box(minX, minY, maxX, maxY);
};
