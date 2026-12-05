import type { JointROM } from '../types/anthropometry';

/**
 * 关节活动度（ROM，度）默认值。
 *
 * 重要：GB/T 10000-1988 只提供静态人体尺寸，不含关节活动度。
 * 下列数值取自人因工程/生物力学常用矢状面活动范围的保守区间，
 * 仅用于生成示意性活动包络，允许专家在界面覆写，不作安全认证依据。
 * 参考：通用人因工程教材与 GB/T 13547《工作空间人体尺寸》的活动空间思路。
 *
 * 角度约定：0° 为解剖直立/中立位，屈为正向。
 */
export const DEFAULT_ROM: JointROM = {
  // 肩屈：从中立到充分前屈
  shoulderFlexion: [-20, 160],
  // 肘屈：0=伸直，约 145 为充分屈曲
  elbowFlexion: [0, 145],
  // 髋屈：直立 0 到充分屈
  hipFlexion: [-15, 120],
  // 膝屈：0=伸直，深蹲约 130–140
  kneeFlexion: [0, 135],
  // 踝背屈：中立到背屈
  ankleDorsiflexion: [-10, 25],
};

/** 合并用户覆写 */
export function resolveRom(overrides?: Partial<JointROM>): JointROM {
  return { ...DEFAULT_ROM, ...(overrides ?? {}) };
}
