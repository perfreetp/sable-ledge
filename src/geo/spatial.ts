import type { P2 } from '../types';

/** 射线法点在多边形内 */
export function pointInPolygon(x: number, z: number, poly: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, zi = poly[i].z, xj = poly[j].x, zj = poly[j].z;
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function polygonArea(poly: P2[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += poly[j].x * poly[i].z - poly[i].x * poly[j].z;
  }
  return Math.abs(a / 2);
}

export function polygonBounds(poly: P2[]): { x0: number; z0: number; x1: number; z1: number } {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of poly) {
    if (p.x < x0) x0 = p.x;
    if (p.z < z0) z0 = p.z;
    if (p.x > x1) x1 = p.x;
    if (p.z > z1) z1 = p.z;
  }
  return { x0, z0, x1, z1 };
}

/** 均匀网格空间哈希,用于最近邻 / 半径查询 */
export class SpatialHash<T extends P2> {
  private map = new Map<string, T[]>();
  constructor(public readonly cell: number) {}

  private key(ix: number, iz: number): string { return ix + ',' + iz; }

  add(p: T): void {
    const k = this.key(Math.floor(p.x / this.cell), Math.floor(p.z / this.cell));
    let arr = this.map.get(k);
    if (!arr) { arr = []; this.map.set(k, arr); }
    arr.push(p);
  }

  addAll(ps: T[]): void { for (const p of ps) this.add(p); }

  /** 查询矩形范围内所有点(含边界) */
  queryRect(x0: number, z0: number, x1: number, z1: number): T[] {
    const out: T[] = [];
    const ix0 = Math.floor(x0 / this.cell), ix1 = Math.floor(x1 / this.cell);
    const iz0 = Math.floor(z0 / this.cell), iz1 = Math.floor(z1 / this.cell);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const arr = this.map.get(this.key(ix, iz));
      if (arr) for (const p of arr) if (p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1) out.push(p);
    }
    return out;
  }

  countRect(x0: number, z0: number, x1: number, z1: number): number {
    let n = 0;
    const ix0 = Math.floor(x0 / this.cell), ix1 = Math.floor(x1 / this.cell);
    const iz0 = Math.floor(z0 / this.cell), iz1 = Math.floor(z1 / this.cell);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const arr = this.map.get(this.key(ix, iz));
      if (arr) for (const p of arr) if (p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1) n++;
    }
    return n;
  }

  queryRadius(x: number, z: number, r: number): T[] {
    const all = this.queryRect(x - r, z - r, x + r, z + r);
    const r2 = r * r;
    return all.filter(p => (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) <= r2);
  }

  /** 最近点,逐圈扩大搜索;maxR 内找不到返回 null */
  nearest(x: number, z: number, maxR: number): T | null {
    let best: T | null = null;
    let bestD2 = Infinity;
    let r = this.cell;
    while (r <= maxR) {
      const cand = this.queryRect(x - r, z - r, x + r, z + r);
      for (const p of cand) {
        const d2 = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (d2 < bestD2) { bestD2 = d2; best = p; }
      }
      // 当前圈已找到且不可能被外圈更近点击败时提前结束
      if (best && bestD2 <= (r - this.cell) * (r - this.cell)) return best;
      r += this.cell;
    }
    return best;
  }
}
