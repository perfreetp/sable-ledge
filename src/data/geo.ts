// 地理计算与确定性随机工具
import type { LngLat } from './types';

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const EARTH_R = 6371008.8;
const TO_RAD = Math.PI / 180;

/** 两点球面距离（米） */
export function haversineM(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * TO_RAD;
  const dLng = (b[0] - a[0]) * TO_RAD;
  const la1 = a[1] * TO_RAD;
  const la2 = b[1] * TO_RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 折线长度（米） */
export function pathLengthM(path: LngLat[]): number {
  let s = 0;
  for (let i = 1; i < path.length; i++) s += haversineM(path[i - 1], path[i]);
  return s;
}

/** 球面多边形面积（km²） */
export function polygonAreaKm2(poly: LngLat[]): number {
  if (poly.length < 3) return 0;
  let total = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const [lng1, lat1] = poly[i];
    const [lng2, lat2] = poly[(i + 1) % n];
    total += (lng2 - lng1) * TO_RAD * (2 + Math.sin(lat1 * TO_RAD) + Math.sin(lat2 * TO_RAD));
  }
  return Math.abs((total * EARTH_R * EARTH_R) / 2) / 1e6;
}

/** 点是否在多边形内（射线法） */
export function pointInPolygon(p: LngLat, poly: LngLat[]): boolean {
  const [x, y] = p;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** 生成以 center 为圆心、radiusM 为半径的近似圆多边形（40 段） */
export function circlePolygon(center: LngLat, radiusM: number, steps = 40): LngLat[] {
  const [lng, lat] = center;
  const dLat = radiusM / EARTH_R / TO_RAD; // 纬度方向度
  const dLng = radiusM / (EARTH_R * Math.cos(lat * TO_RAD)) / TO_RAD;
  const ring: LngLat[] = [];
  for (let k = 0; k < steps; k++) {
    const a = (k / steps) * Math.PI * 2;
    ring.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  ring.push(ring[0]);
  return ring;
}

/** 沿折线按弧长取点：返回距起点距离 distM 处的坐标与所在段索引 */
export function pointAlongPath(path: LngLat[], distM: number): { coord: LngLat; seg: number } {
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const segLen = haversineM(path[i - 1], path[i]);
    if (acc + segLen >= distM || i === path.length - 1) {
      const t = segLen > 0 ? Math.min(1, Math.max(0, (distM - acc) / segLen)) : 0;
      const a = path[i - 1], b = path[i];
      return { coord: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], seg: i - 1 };
    }
    acc += segLen;
  }
  return { coord: path[path.length - 1], seg: path.length - 2 };
}

/** 折线在某段区间（按弧长）上的子路径 */
export function subPathByDistance(path: LngLat[], startM: number, endM: number): LngLat[] {
  const out: LngLat[] = [];
  let acc = 0;
  let started = false;
  for (let i = 1; i < path.length; i++) {
    const segLen = haversineM(path[i - 1], path[i]);
    const segStart = acc;
    const segEnd = acc + segLen;
    if (segEnd > startM && segStart < endM) {
      const t0 = Math.max(0, (startM - segStart) / segLen);
      const t1 = Math.min(1, (endM - segStart) / segLen);
      const a = path[i - 1], b = path[i];
      const p0: LngLat = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
      const p1: LngLat = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
      if (!started) { out.push(p0); started = true; }
      out.push(p1);
    }
    acc = segEnd;
  }
  return out;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 把度数差近似换算为米（城市尺度足够） */
export function degToMeters(dLng: number, dLat: number, atLat: number): number {
  return Math.hypot(dLng * 111320 * Math.cos(atLat * TO_RAD), dLat * 111320);
}
