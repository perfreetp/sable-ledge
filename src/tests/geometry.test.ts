import { describe, it, expect } from 'vitest';
import { vec, add, sub, rotate, polar, lerp, clamp } from '../lib/geometry/vec';
import { box, boxIntersect, expand, distanceToBox, boundingBox, unionBoxes } from '../lib/geometry/box';
import { segmentsIntersect, pointToSegment, pointInPolygon } from '../lib/geometry/segments';

describe('向量运算', () => {
  it('加减与旋转', () => {
    expect(add(vec(1, 2), vec(3, 4))).toEqual({ x: 4, y: 6 });
    expect(sub(vec(5, 5), vec(1, 2))).toEqual({ x: 4, y: 3 });
    const r = rotate(vec(1, 0), 90);
    expect(r.x).toBeCloseTo(0);
    expect(r.y).toBeCloseTo(1);
  });

  it('极坐标', () => {
    const p = polar(10, 0);
    expect(p.x).toBeCloseTo(10);
    expect(p.y).toBeCloseTo(0);
  });

  it('lerp/clamp', () => {
    expect(lerp(0, 10, 0.5)).toBe(5);
    expect(clamp(15, 0, 10)).toBe(10);
  });
});

describe('包围盒', () => {
  it('相交判断', () => {
    expect(boxIntersect(box(0, 0, 10, 10), box(5, 5, 15, 15))).toBe(true);
    expect(boxIntersect(box(0, 0, 10, 10), box(11, 11, 20, 20))).toBe(false);
  });

  it('膨胀与点距', () => {
    const b = expand(box(0, 0, 10, 10), 2);
    expect(b.min).toEqual({ x: -2, y: -2 });
    expect(b.max).toEqual({ x: 12, y: 12 });
    expect(distanceToBox(box(0, 0, 10, 10), vec(15, 5))).toBeCloseTo(5);
    expect(distanceToBox(box(0, 0, 10, 10), vec(5, 5))).toBe(0);
  });

  it('外接与并集', () => {
    expect(boundingBox([vec(1, 1), vec(-2, 8)])).toEqual(box(-2, 1, 1, 8));
    expect(unionBoxes([box(0, 0, 5, 5), box(3, 3, 8, 8)])).toEqual(box(0, 0, 8, 8));
  });
});

describe('线段与多边形', () => {
  it('线段相交', () => {
    expect(segmentsIntersect(vec(0, 0), vec(10, 10), vec(0, 10), vec(10, 0))).toBe(true);
    expect(segmentsIntersect(vec(0, 0), vec(1, 1), vec(5, 5), vec(6, 6))).toBe(false);
  });

  it('点到线段最近点', () => {
    const r = pointToSegment(vec(0, 5), vec(0, 0), vec(10, 0));
    expect(r.distance).toBeCloseTo(5);
    expect(r.nearest).toEqual({ x: 0, y: 0 });
  });

  it('射线法点在多边形内', () => {
    const square = [vec(0, 0), vec(10, 0), vec(10, 10), vec(0, 10)];
    expect(pointInPolygon(vec(5, 5), square)).toBe(true);
    expect(pointInPolygon(vec(15, 5), square)).toBe(false);
  });
});
