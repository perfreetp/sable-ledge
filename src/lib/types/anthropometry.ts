import type { Mm } from '../units/mm';

export type Percentile = 1 | 5 | 50 | 95 | 99;
export type Sex = 'male' | 'female';

/** GB/T 10000-1988 单行人体静态尺寸（mm） */
export interface GBT10000Row {
  sex: Sex;
  percentile: Percentile;
  /** 身高 */
  stature: Mm;
  /** 立姿肩高 */
  shoulderHeight: Mm;
  /** 立姿肘高 */
  elbowHeight: Mm;
  /** 坐姿膝高 */
  kneeHeight: Mm;
  /** 会阴高（近似髋枢轴高度） */
  hipHeight: Mm;
  /** 上臂长 */
  upperarmLength: Mm;
  /** 前臂长 */
  forearmLength: Mm;
  /** 大腿长 */
  thighLength: Mm;
  /** 小腿长 */
  legLength: Mm;
}

/** 国标缺项时按身高比例回退的系数（标注来源，非 10000 直接给出） */
export interface SegmentRatios {
  upperarm: number;
  forearm: number;
  thigh: number;
  shank: number;
  shoulderToHip: number;
  /** 以下横向/末端尺寸国标页未直接收录，按比例回退 */
  foot: number;
  shoulderBreadth: number;
  chestDepth: number;
}

/** 关节活动度区间（度）。注意：ROM 不属于 GB/T 10000，来源见 joint-rom.ts */
export interface JointROM {
  /** 肩关节屈 */
  shoulderFlexion: [number, number];
  /** 肘关节屈 */
  elbowFlexion: [number, number];
  /** 髋关节屈 */
  hipFlexion: [number, number];
  /** 膝关节屈（0=直立伸直） */
  kneeFlexion: [number, number];
  /** 踝关节背屈 */
  ankleDorsiflexion: [number, number];
}

/** 人因分析设置 */
export interface AnthropometrySettings {
  /** 目标身高范围 mm，如 1650–1900 */
  heightRange: { from: Mm; to: Mm };
  /** 身高分段步长 mm，如 50 */
  heightSteps: Mm;
  percentiles: Percentile[];
  sex: Sex | 'mixed';
  romOverrides?: Partial<JointROM>;
}

/** 由身高推导出的单个人体模型（矢状面肢段长度，mm） */
export interface BodyModel {
  /** 对应身高 mm */
  stature: Mm;
  sex: Sex;
  upperarm: Mm;
  forearm: Mm;
  thigh: Mm;
  shank: Mm;
  /** 站立时肩枢轴离地高度 */
  shoulderHeight: Mm;
  /** 站立时髋枢轴离地高度 */
  hipHeight: Mm;
  /** 足长 */
  footLength: Mm;
  shoulderBreadth: Mm;
  chestDepth: Mm;
}
