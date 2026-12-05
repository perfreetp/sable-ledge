import type { SheetSpec, SheetZones, TitleBlockData, LegendItem } from '../types/sheet';
import { mm } from '../units/mm';
import { box } from '../geometry/box';

/** 标准图幅物理尺寸（mm） */
const PAPER_SIZES = {
  A3: { width: 420, height: 297 },
  A4: { width: 297, height: 210 },
} as const;

/**
 * A3/A4 横版版面分区（物理毫米，原点在图框左下角）。
 * 布局：上方双视口（俯视约 60% 宽、侧立面约 38% 宽），中部 notes+legend，
 * 底部通栏标题栏。
 */
export function buildSheetSpec(
  format: 'A3' | 'A4' = 'A3',
  orientation: 'landscape' | 'portrait' = 'landscape',
): SheetSpec {
  const base = PAPER_SIZES[format];
  const paperSize =
    orientation === 'landscape'
      ? { width: mm(base.width), height: mm(base.height) }
      : { width: mm(base.height), height: mm(base.width) };
  const margin = mm(10);
  const W = paperSize.width as number;
  const H = paperSize.height as number;

  const innerX = margin as number;
  const innerW = W - 2 * (margin as number);
  const topY = H - (margin as number);

  // 标题栏高度 28mm，置于底部
  const titleH = 28;
  const titleBlock = box(innerX, margin, innerX + innerW, margin + titleH);

  // legend 与 notes 位于标题栏上方 20mm 高条带
  const bandY0 = titleBlock.max.y + 4;
  const bandH = 20;
  const legendW = innerW * 0.42;
  const legend = box(innerX + innerW - legendW, bandY0, innerX + innerW, bandY0 + bandH);
  const notes = box(innerX, bandY0, innerX + innerW - legendW - 6, bandY0 + bandH);

  // 视口区：条带以上到顶部
  const viewBottom = bandY0 + bandH + 6;
  const viewTop = topY - 14; // 顶部留图名签/角标
  const viewH = viewTop - viewBottom;
  const gutter = 8;
  const planW = innerW * 0.6 - gutter;
  const elevW = innerW - planW - gutter;

  const zones: SheetZones = {
    planViewport: box(innerX, viewBottom, innerX + planW, viewBottom + viewH),
    elevationViewport: box(
      innerX + planW + gutter,
      viewBottom,
      innerX + planW + gutter + elevW,
      viewBottom + viewH,
    ),
    titleBlock,
    legend,
    notes,
  };

  return {
    format,
    orientation,
    paperSize,
    margin,
    scaleDenominator: 0, // 0=自动，派生时按视口内容计算
    zones,
  };
}

/** 标准比例分母系列（打印比例从中选可容纳的最大者） */
export const SCALE_DENOMINATORS = [10, 20, 25, 50, 100, 200];

/** 依据毫米域内容跨度与视口物理毫米尺寸，选最合适的比例分母 */
export function pickScaleDenominator(
  contentSpanMm: number,
  viewportPhysicalMm: number,
): number {
  const ratio = contentSpanMm / Math.max(viewportPhysicalMm, 1);
  return SCALE_DENOMINATORS.find((d) => 1 / d <= 1 / ratio) ?? SCALE_DENOMINATORS[SCALE_DENOMINATORS.length - 1];
}

export function buildTitleBlockData(partial: Partial<TitleBlockData>): TitleBlockData {
  return {
    drawingName: partial.drawingName ?? '器械尺寸与调节范围说明图',
    manufacturer: partial.manufacturer ?? '',
    model: partial.model ?? '',
    scaleText: partial.scaleText ?? '1:20',
    unit: partial.unit ?? 'mm',
    date: partial.date ?? new Date().toISOString().slice(0, 10),
    designer: partial.designer ?? '',
    reviewer: partial.reviewer ?? '',
    standard: partial.standard ?? 'GB/T 10000-1988',
    drawingNo: partial.drawingNo ?? '',
  };
}

export function buildLegendItems(): LegendItem[] {
  return [
    { kind: 'line', styleKey: 'solid', label: '实线 · 极限位置/轮廓' },
    { kind: 'line', styleKey: 'dashed', label: '虚线 · 安全区/动线' },
    { kind: 'line', styleKey: 'dashDot', label: '点划线 · 调节档位' },
    { kind: 'line', styleKey: 'dotted', label: '点线 · 辅助档位' },
    { kind: 'arc', styleKey: '#2563eb', label: '蓝弧 · 肩部活动包络' },
    { kind: 'arc', styleKey: '#dc2626', label: '红弧 · 膝部活动包络' },
    { kind: 'corridor', styleKey: 'corridor', label: '虚线带 · 场地动线' },
  ];
}
