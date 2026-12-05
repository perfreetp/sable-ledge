import type { Box2, Vec2 } from '../types/geometry';
import { box } from '../geometry/box';
import { mm } from '../units/mm';

/**
 * 文字测量：统一用离屏 Canvas 2D measureText，按物理毫米反推字号，
 * 加 padding 得到毫米域标签盒。带缓存，并在 document.fonts.ready 后重测。
 * 不依赖 Paper PointText.bounds，规避字体加载时机导致的测量偏差。
 */
let ctx: CanvasRenderingContext2D | null = null;
const cache = new Map<string, { width: number; height: number }>();

function getCtx(): CanvasRenderingContext2D | null {
  if (ctx) return ctx;
  if (typeof document === 'undefined') return null; // node 单测环境回退
  const canvas = document.createElement('canvas');
  ctx = canvas.getContext('2d');
  return ctx;
}

const PAD_MM = 1.2; // 文字四周安全余量

/**
 * 估算文字在给定字号（毫米）下的毫米宽高。
 * pxPerMm 由当前视口 Transform2D.scale 提供；无 DOM（单测）时按经验字宽回退。
 */
export function measureText(
  text: string,
  fontSizeMm: number,
  pxPerMm: number,
): { width: number; height: number } {
  const key = `${text}|${fontSizeMm.toFixed(2)}|${pxPerMm.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit) return { width: hit.width, height: hit.height };

  let widthMm: number;
  const heightMm = fontSizeMm * 1.35; // 行高经验系数
  const c = getCtx();
  if (c && pxPerMm > 0) {
    c.font = `${(fontSizeMm * pxPerMm).toFixed(2)}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    widthMm = c.measureText(text).width / pxPerMm;
  } else {
    // 无 DOM 回退：中文按字宽≈字号、西文按 0.55 字号估算
    let units = 0;
    for (const ch of text) units += /[一-龥]/.test(ch) ? 1 : 0.55;
    widthMm = units * fontSizeMm;
  }
  const result = { width: widthMm + PAD_MM * 2, height: heightMm + PAD_MM * 2 };
  cache.set(key, result);
  return result;
}

/** 以锚点为参考、按对齐方式构造标签盒（毫米） */
export function makeLabelBox(
  id: string,
  text: string,
  anchor: Vec2,
  fontSizeMm: number,
  pxPerMm: number,
  justify: 'left' | 'right' | 'center' = 'left',
): { id: string; box: Box2; text: string } {
  const { width, height } = measureText(text, fontSizeMm, pxPerMm);
  let minX: number;
  switch (justify) {
    case 'right':
      minX = anchor.x - width;
      break;
    case 'center':
      minX = anchor.x - width / 2;
      break;
    default:
      minX = anchor.x;
  }
  const minY = anchor.y - height / 2;
  return { id, box: box(minX, minY, minX + width, minY + height), text };
}

/** 清除测量缓存（字体加载完成后调用） */
export function clearTextCache(): void {
  cache.clear();
}

export { mm };
