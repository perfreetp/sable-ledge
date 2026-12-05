// 二维多边形几何：面积、矩形裁剪（Sutherland–Hodgman）、点在多边形内

export type Pt = [number, number];

/** 鞋带公式有向面积 */
export function signedArea(ring: Pt[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return a / 2;
}

export function polygonArea(ring: Pt[]): number {
  return Math.abs(signedArea(ring));
}

export function ringBBox(ring: Pt[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/** 点是否在多边形内（射线法，边界视为在内） */
export function pointInPolygon(x: number, y: number, ring: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function clipEdge(poly: Pt[], inside: (p: Pt) => boolean, intersect: (a: Pt, b: Pt) => Pt): Pt[] {
  if (poly.length === 0) return [];
  const out: Pt[] = [];
  let prev = poly[poly.length - 1];
  let prevIn = inside(prev);
  for (const cur of poly) {
    const curIn = inside(cur);
    if (curIn) {
      if (!prevIn) out.push(intersect(prev, cur));
      out.push(cur);
    } else if (prevIn) {
      out.push(intersect(prev, cur));
    }
    prev = cur;
    prevIn = curIn;
  }
  return out;
}

/** 用轴对齐矩形 [x0,x1]×[y0,y1] 裁剪多边形，返回裁剪后的多边形（可能为空） */
export function clipPolygonToRect(ring: Pt[], x0: number, y0: number, x1: number, y1: number): Pt[] {
  let poly = ring.slice();
  // 左 x >= x0
  poly = clipEdge(
    poly,
    (p) => p[0] >= x0 - 1e-9,
    (a, b) => [x0, a[1] + ((b[1] - a[1]) * (x0 - a[0])) / (b[0] - a[0] || 1e-12)],
  );
  // 右 x <= x1
  poly = clipEdge(
    poly,
    (p) => p[0] <= x1 + 1e-9,
    (a, b) => [x1, a[1] + ((b[1] - a[1]) * (x1 - a[0])) / (b[0] - a[0] || 1e-12)],
  );
  // 上 y >= y0
  poly = clipEdge(
    poly,
    (p) => p[1] >= y0 - 1e-9,
    (a, b) => [a[0] + ((b[0] - a[0]) * (y0 - a[1])) / (b[1] - a[1] || 1e-12), y0],
  );
  // 下 y <= y1
  poly = clipEdge(
    poly,
    (p) => p[1] <= y1 + 1e-9,
    (a, b) => [a[0] + ((b[0] - a[0]) * (y1 - a[1])) / (b[1] - a[1] || 1e-12), y1],
  );
  // 去除连续重复点
  const cleaned: Pt[] = [];
  for (const p of poly) {
    const last = cleaned[cleaned.length - 1];
    if (!last || Math.abs(last[0] - p[0]) > 1e-7 || Math.abs(last[1] - p[1]) > 1e-7) cleaned.push(p);
  }
  if (cleaned.length >= 3 && polygonArea(cleaned) < 1e-6) return [];
  return cleaned;
}

/** 计算线段与矩形是否相交（用于快速跳过无关单元） */
export function ringIntersectsRect(ring: Pt[], x0: number, y0: number, x1: number, y1: number): boolean {
  const bb = ringBBox(ring);
  if (bb.maxX < x0 || bb.minX > x1 || bb.maxY < y0 || bb.minY > y1) return false;
  // 任一顶点在矩形内
  for (const [x, y] of ring) {
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) return true;
  }
  // 矩形角点在环内
  if (
    pointInPolygon(x0, y0, ring) ||
    pointInPolygon(x1, y0, ring) ||
    pointInPolygon(x0, y1, ring) ||
    pointInPolygon(x1, y1, ring)
  ) {
    return true;
  }
  // 边与矩形边相交（裁剪本身会处理，这里保守返回 true 交给裁剪）
  return true;
}
