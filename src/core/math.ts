import type { CurvePoint } from '../core/types';

/** 确定性伪随机数生成器（mulberry32），保证拖动 / 重放结果一致 */
export class Rng {
  private a: number;

  constructor(seed: number) {
    this.a = seed >>> 0;
  }

  /** 返回 [0, 1) */
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** [min, max) 均匀分布 */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** 按权重返回 0..n-1 */
  weighted(weights: number[]): number {
    let total = 0;
    for (const w of weights) total += w;
    let r = this.next() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r < 0) return i;
    }
    return weights.length - 1;
  }

  get state(): number {
    return this.a >>> 0;
  }

  set state(v: number) {
    this.a = v >>> 0;
  }
}

/** 线性求值控制点曲线；帧号越界时取端点值 */
export function evalCurve(points: CurvePoint[], frame: number): number {
  if (points.length === 0) return 0;
  if (frame <= points[0].f) return points[0].v;
  const last = points[points.length - 1];
  if (frame >= last.f) return last.v;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (frame >= a.f && frame <= b.f) {
      const t = b.f === a.f ? 0 : (frame - a.f) / (b.f - a.f);
      return a.v + (b.v - a.v) * t;
    }
  }
  return last.v;
}

/** 深拷贝并按帧排序 */
export function normalizePoints(points: CurvePoint[]): CurvePoint[] {
  return points
    .map((p) => ({ f: Math.round(p.f), v: p.v }))
    .sort((a, b) => a.f - b.f);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 角度制旋转 XZ 平面向量（0°=+x，正向朝 +z） */
export function rotateXZ(x: number, z: number, rad: number): [number, number] {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [x * c - z * s, x * s + z * c];
}

/** 中文文本按像素宽度换行（用于视频字幕 / 报告） */
export function wrapChineseText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}
