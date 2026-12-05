import type { Vec2 } from '../types/geometry';
import type { Mm } from '../units/mm';

export const vec = (x: number, y: number): Vec2 => ({ x: x as Mm, y: y as Mm });
export const add = (a: Vec2, b: Vec2): Vec2 => vec(a.x + b.x, a.y + b.y);
export const sub = (a: Vec2, b: Vec2): Vec2 => vec(a.x - b.x, a.y - b.y);
export const scale = (a: Vec2, k: number): Vec2 => vec(a.x * k, a.y * k);
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const length = (a: Vec2): number => Math.hypot(a.x, a.y);
export const distance = (a: Vec2, b: Vec2): number => length(sub(a, b));

export const normalize = (a: Vec2): Vec2 => {
  const l = length(a);
  return l === 0 ? vec(0, 0) : scale(a, 1 / l);
};

/** 极坐标 → 直角坐标，angleDeg 为数学角（0°=+x，逆时针为正） */
export const polar = (r: number, angleDeg: number): Vec2 => {
  const t = (angleDeg * Math.PI) / 180;
  return vec(r * Math.cos(t), r * Math.sin(t));
};

export const deg2rad = (d: number): number => (d * Math.PI) / 180;
export const rad2deg = (r: number): number => (r * 180) / Math.PI;

/** 绕原点旋转（度，逆时针为正） */
export const rotate = (a: Vec2, angleDeg: number): Vec2 => {
  const t = deg2rad(angleDeg);
  const c = Math.cos(t);
  const s = Math.sin(t);
  return vec(a.x * c - a.y * s, a.x * s + a.y * c);
};

/** 绕 center 旋转 */
export const rotateAround = (a: Vec2, center: Vec2, angleDeg: number): Vec2 =>
  add(center, rotate(sub(a, center), angleDeg));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const lerpVec = (a: Vec2, b: Vec2, t: number): Vec2 =>
  vec(lerp(a.x, b.x, t), lerp(a.y, b.y, t));

/** 值夹取到 [lo, hi] */
export const clamp = (v: number, lo: number, hi: number): number =>
  Math.min(hi, Math.max(lo, v));
