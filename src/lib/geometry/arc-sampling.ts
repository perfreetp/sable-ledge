import type { ArcSpec, Polyline, Vec2 } from '../types/geometry';
import { polar, add } from './vec';

/**
 * 把圆弧采样为折线。近零半径或起止角重合时 Path.Arc 会退化，
 * 统一在此兜底，渲染器只处理折线/显式弧两种输入。
 */
export function sampleArc(arc: ArcSpec, stepDeg = 2): Polyline {
  const { center, radius, startDeg, endDeg } = arc;
  const span = endDeg - startDeg;
  if (radius <= 0 || Math.abs(span) < 1e-9) {
    return { points: [center] };
  }
  const steps = Math.max(2, Math.ceil(Math.abs(span) / stepDeg));
  const points: Vec2[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = startDeg + (span * i) / steps;
    points.push(add(center, polar(radius, a)));
  }
  return { points };
}

/** 折线采样点的等步长重采样（用于把密集轨迹降到固定点数） */
export function resampleByCount(poly: Polyline, count: number): Polyline {
  if (poly.points.length < 2 || count < 2) return poly;
  // 累计弧长
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i < poly.points.length; i++) {
    total += Math.hypot(
      poly.points[i].x - poly.points[i - 1].x,
      poly.points[i].y - poly.points[i - 1].y,
    );
    cum.push(total);
  }
  const out: Vec2[] = [poly.points[0]];
  let seg = 0;
  for (let i = 1; i < count - 1; i++) {
    const target = (total * i) / (count - 1);
    while (seg < cum.length - 2 && cum[seg + 1] < target) seg++;
    const segLen = cum[seg + 1] - cum[seg] || 1;
    const t = (target - cum[seg]) / segLen;
    const a = poly.points[seg];
    const b = poly.points[seg + 1];
    out.push({
      x: (a.x + (b.x - a.x) * t) as Vec2['x'],
      y: (a.y + (b.y - a.y) * t) as Vec2['y'],
    });
  }
  out.push(poly.points[poly.points.length - 1]);
  return { points: out };
}
