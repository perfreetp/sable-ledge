import type { Mm } from '../units/mm';
import type { Vec2 } from './geometry';
import type { LineStyleName } from '../geometry/line-styles';

export type EquipmentKind = 'squatRack' | 'bench' | 'rack' | (string & {});
export type TubeSection = 'square' | 'round';

/** 框架管材规格 */
export interface TubeSpec {
  /** 外径（方管为边长），mm */
  outer: Mm;
  /** 壁厚 mm */
  wall: Mm;
  section: TubeSection;
}

/** 立柱孔位排布 */
export interface HolePattern {
  /** 孔中心间距 mm */
  spacing: Mm;
  /** 孔径 mm */
  diameter: Mm;
  /** 最下方第一个孔的离地高度 mm */
  firstHoleHeight: Mm;
  /** 立柱有效高度 mm */
  columnHeight: Mm;
}

/** 身高适用段（mm） */
export interface HeightBand {
  from: Mm;
  to: Mm;
}

/** 一个调节档位（如深蹲架挂钩档位） */
export interface AdjustLevel {
  id: string;
  /** 档位序号，深蹲架挂钩重点关注 3..7 */
  index: number;
  /** 对应立柱孔位序号（从 0 起） */
  holeIndex: number;
  /** 挂钩极限高度（离地）mm */
  hookHeight: Mm;
  /** 该档承重（kg，来自厂商目录） */
  loadCapacity: number;
  lineStyle: LineStyleName;
  applicableHeightBand: HeightBand;
  label?: string;
}

/** 安全区外扩距离（mm） */
export interface SafetyZone {
  front: Mm;
  rear: Mm;
  left: Mm;
  right: Mm;
}

/** 占地尺寸（俯视，mm） */
export interface Footprint {
  width: Mm;
  depth: Mm;
  safetyZone?: SafetyZone;
}

/** 单台器械。origin 为俯视占地左下角在场地中的毫米坐标 */
export interface Equipment {
  id: string;
  kind: EquipmentKind;
  manufacturer?: string;
  model?: string;
  tube: TubeSpec;
  holes: HolePattern;
  levels: AdjustLevel[];
  footprint: Footprint;
  /** 底座离地高度 mm */
  baseHeight: Mm;
  origin: Vec2;
  rotationDeg: number;
}

/** 场地房间尺寸（mm） */
export interface Room {
  width: Mm;
  depth: Mm;
}

/** 整份文档（equipments 为数组，为多器械预留；本期单器械） */
export interface EquipmentDocument {
  schemaVersion: 1;
  units: 'mm';
  equipments: Equipment[];
  room?: Room;
}
