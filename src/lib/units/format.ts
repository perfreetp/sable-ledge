import type { Mm } from './mm';

/** 尺寸性质：hard=制造/结构尺寸恒以 mm 标注；soft=场地/软尺寸可随缩放换单位 */
export type DimensionKind = 'hard' | 'soft';
export type LengthUnit = 'mm' | 'cm' | 'm';

/** 去掉小数末尾多余的 0 */
function trimZeros(s: string): string {
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/** 单位切换阈值（mm） */
const CM_THRESHOLD = 1000; // ≥1m 起用 cm
const M_THRESHOLD = 2500; // ≥2.5m 的房间级尺寸用 m 更直观

/** 按毫米长度选择最易读的单位（soft 尺寸规则） */
export function pickUnit(v: Mm): LengthUnit {
  const a = Math.abs(v);
  if (a < CM_THRESHOLD) return 'mm';
  if (a < M_THRESHOLD) return 'cm';
  return 'm';
}

/** 把毫米值换算到指定单位并格式化为不带单位的数字字符串 */
export function formatValue(v: Mm, unit: LengthUnit): string {
  switch (unit) {
    case 'mm':
      return String(Math.round(v));
    case 'cm':
      return trimZeros((v / 10).toFixed(1));
    case 'm':
      return trimZeros((v / 1000).toFixed(2));
  }
}

/** 完整尺寸文本（含单位）。hard 恒 mm；soft 按阈值 mm/cm/m 切换 */
export function formatDimension(v: Mm, kind: DimensionKind = 'soft'): string {
  const unit: LengthUnit = kind === 'hard' ? 'mm' : pickUnit(v);
  return `${formatValue(v, unit)} ${unit}`;
}
