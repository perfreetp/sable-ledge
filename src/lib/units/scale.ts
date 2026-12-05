import type { Vec2 } from '../types/geometry';
import type { Mm } from './mm';
import { vec } from '../geometry/vec';

/**
 * 真实毫米 ↔ 画布像素 的单一变换层。
 * 领域模型与纯几何永远用毫米；渲染器只通过本类换算，缩放只改 scale/offset，
 * 绝不 scale Paper 场景 Item，从而保证线宽、虚线、箭头不随 zoom 变形。
 */
export interface Transform2D {
  /** 每毫米对应的画布像素（含当前 zoom） */
  scale: number;
  /** 毫米原点在画布中的像素偏移 */
  offsetX: number;
  offsetY: number;
}

export const makeTransform = (scale: number, offsetX = 0, offsetY = 0): Transform2D => ({
  scale,
  offsetX,
  offsetY,
});

/** 毫米点 → 画布像素点 */
export function toPaper(t: Transform2D, p: Vec2): { x: number; y: number } {
  return { x: p.x * t.scale + t.offsetX, y: p.y * t.scale + t.offsetY };
}

/** 画布像素点 → 毫米点 */
export function toMm(t: Transform2D, px: { x: number; y: number }): Vec2 {
  return vec((px.x - t.offsetX) / t.scale, (px.y - t.offsetY) / t.scale) as Vec2;
}

/** 毫米长度 → 像素长度 */
export const mmToPx = (t: Transform2D, mmLen: number): number => mmLen * t.scale;
/** 像素长度 → 毫米长度 */
export const pxToMm = (t: Transform2D, pxLen: number): Mm => (pxLen / t.scale) as Mm;

/**
 * 以光标像素点为锚缩放：缩放前后锚点对应的毫米位置保持不动。
 * 返回新的 Transform2D。
 */
export function zoomAt(
  t: Transform2D,
  factor: number,
  anchorPx: { x: number; y: number },
): Transform2D {
  const newScale = t.scale * factor;
  // 锚点毫米位置（旧变换）
  const anchorMm = toMm(t, anchorPx);
  return {
    scale: newScale,
    offsetX: anchorPx.x - anchorMm.x * newScale,
    offsetY: anchorPx.y - anchorMm.y * newScale,
  };
}

/** 计算能让毫米域矩形 contain 进给定像素视口的初始 scale（留 8% 边距） */
export function fitScale(
  mmWidth: number,
  mmHeight: number,
  pxWidth: number,
  pxHeight: number,
  padding = 0.92,
): number {
  if (mmWidth <= 0 || mmHeight <= 0) return 1;
  return Math.min((pxWidth * padding) / mmWidth, (pxHeight * padding) / mmHeight);
}

/** 让毫米域矩形居中于像素视口所需的 offset */
export function centeredOffset(
  t: Transform2D,
  mmBox: { minX: number; minY: number; maxX: number; maxY: number },
  pxWidth: number,
  pxHeight: number,
): { offsetX: number; offsetY: number } {
  const cxMm = (mmBox.minX + mmBox.maxX) / 2;
  const cyMm = (mmBox.minY + mmBox.maxY) / 2;
  return {
    offsetX: pxWidth / 2 - cxMm * t.scale,
    offsetY: pxHeight / 2 - cyMm * t.scale,
  };
}
