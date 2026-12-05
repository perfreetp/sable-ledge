import type { Vec2 } from '../types/geometry';
import { add, polar } from '../geometry/vec';

/** 矢状面关节链的一段（mm） */
export interface Segment {
  name: string;
  len: number;
}

/**
 * 通用二维正运动学。
 * @param root 根关节坐标（毫米，矢状面：x 水平向前，y 竖直向上）
 * @param segments 从根向外的肢段
 * @param anglesDeg 每段的绝对朝向角（度，0=水平 +x，逆时针为正）
 * @returns 各关节坐标，长度 = 段数 + 1，索引 0 为 root
 */
export function forwardKinematics(
  root: Vec2,
  segments: Segment[],
  anglesDeg: number[],
): Vec2[] {
  const joints: Vec2[] = [root];
  let p = root;
  for (let i = 0; i < segments.length; i++) {
    p = add(p, polar(segments[i].len, anglesDeg[i]));
    joints.push(p);
  }
  return joints;
}

/** 下肢链段：踝→膝（小腿）、膝→髋（大腿） */
export const lowerLimbSegments = (shank: number, thigh: number): Segment[] => [
  { name: 'shank', len: shank },
  { name: 'thigh', len: thigh },
];

/** 上肢链段：肩→肘（上臂）、肘→手（前臂） */
export const upperLimbSegments = (upperarm: number, forearm: number): Segment[] => [
  { name: 'upperarm', len: upperarm },
  { name: 'forearm', len: forearm },
];

/** 一帧完整的矢状面关节姿态 */
export interface Pose {
  ankle: Vec2;
  knee: Vec2;
  hip: Vec2;
  shoulder: Vec2;
  elbow: Vec2;
  hand: Vec2;
}
