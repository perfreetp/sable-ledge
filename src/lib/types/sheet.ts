import type { Box2 } from './geometry';
import type { Mm } from '../units/mm';

export type SheetFormat = 'A3' | 'A4';
export type SheetOrientation = 'landscape' | 'portrait';

/** 图幅规格（物理毫米） */
export interface SheetSpec {
  format: SheetFormat;
  orientation: SheetOrientation;
  paperSize: { width: Mm; height: Mm };
  margin: Mm;
  /** 打印比例分母，如 20 表示 1:20；0 表示自动 */
  scaleDenominator: number;
  zones: SheetZones;
}

/** A3/A3 图面分区（物理毫米，相对图框左下角） */
export interface SheetZones {
  planViewport: Box2;
  elevationViewport: Box2;
  titleBlock: Box2;
  legend: Box2;
  notes: Box2;
}

/** 标题栏字段 */
export interface TitleBlockData {
  drawingName: string;
  manufacturer: string;
  model: string;
  scaleText: string;
  unit: string;
  date: string;
  designer: string;
  reviewer: string;
  standard: string;
  drawingNo: string;
}

/** 图例项 */
export interface LegendItem {
  kind: 'line' | 'arc' | 'corridor';
  /** 线型名（line 类）或颜色键 */
  styleKey: string;
  label: string;
}
