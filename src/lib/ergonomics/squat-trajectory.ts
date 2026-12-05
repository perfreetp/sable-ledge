import type { BodyModel } from '../types/anthropometry';
import type { Vec2 } from '../types/geometry';
import type { Mm } from '../units/mm';
import { mm } from '../units/mm';
import { vec, add, polar, deg2rad, clamp } from '../geometry/vec';
import { forwardKinematics, lowerLimbSegments, upperLimbSegments, type Pose } from './kinematics';

/** 下蹲采样帧数（含直立起点与深蹲终点） */
export interface SquatOptions {
  frames?: number;
  /** 最大髋屈角（度），控制下蹲深度 */
  maxHipFlexion?: number;
  /** 最大膝屈角（度） */
  maxKneeFlexion?: number;
  /** 踝关节（足底）落地位置，毫米 */
  ankle?: Vec2;
}

/**
 * 矢状面下蹲轨迹。约定：x 水平向前、y 竖直向上，踝固定在地面（足底贴地）。
 * 以进度 t∈[0,1] 驱动髋屈/膝屈联动，下肢用两段正运动学求膝、髋，
 * 躯干由髋屈角确定肩位置，上肢取前架位（上臂近水平）求肘、手。
 */
export function squatTrajectory(model: BodyModel, opts: SquatOptions = {}): Pose[] {
  const frames = opts.frames ?? 24;
  const maxHip = opts.maxHipFlexion ?? 100;
  const maxKnee = opts.maxKneeFlexion ?? 125;
  const ankle = opts.ankle ?? vec(0, 0);

  const lower = lowerLimbSegments(model.shank, model.thigh);
  const upper = upperLimbSegments(model.upperarm, model.forearm);
  const torsoLen = (model.shoulderHeight - model.hipHeight) as number;

  const poses: Pose[] = [];
  for (let f = 0; f < frames; f++) {
    const t = frames === 1 ? 0 : f / (frames - 1);
    // 平滑加减速
    const k = (1 - Math.cos(t * Math.PI)) / 2;

    // 下肢绝对朝向（从 +x 逆时针）。直立时小腿、大腿均接近竖直 90°。
    // 下蹲：小腿前倾（角度减小），大腿由 90° 向水平（0°）回落。
    const shankAngle = 90 - 22 * k; // 踝背屈带动小腿前倾至多约 22°
    const kneeFlex = maxKnee * k;
    const thighAngle = 90 - kneeFlex; // 膝屈越多，大腿越接近水平
    const legJoints = forwardKinematics(ankle, lower, [shankAngle, thighAngle]);
    const knee = legJoints[1];
    const hip = legJoints[2];

    // 躯干：髋屈使上身前倾。直立躯干竖直(90°)，深蹲时前倾。
    const hipFlex = maxHip * k;
    const torsoAngle = 90 - hipFlex * 0.55;
    const shoulder = add(hip, polar(torsoLen, torsoAngle));

    // 上肢前架位：上臂大致水平略上抬，前臂竖直托举。
    const upperarmAngle = clamp(80 - hipFlex * 0.3, 55, 90);
    const forearmAngle = upperarmAngle - 95;
    const armJoints = forwardKinematics(shoulder, upper, [upperarmAngle, forearmAngle]);
    const elbow = armJoints[1];
    const hand = armJoints[2];

    poses.push({ ankle, knee, hip, shoulder, elbow, hand });
  }
  return poses;
}

/** 从一组姿态中提取某关节的轨迹折线 */
export function jointTrace(poses: Pose[], joint: keyof Pose): Vec2[] {
  return poses.map((p) => p[joint]);
}

/** 足长（用于在俯视图/侧立面画足底与贴地约束） */
export function footGround(model: BodyModel, ankle: Vec2): { heel: Vec2; toe: Vec2 } {
  const fl = model.footLength as number;
  return {
    heel: add(ankle, vec(-fl * 0.28, 0)),
    toe: add(ankle, vec(fl * 0.72, 0)),
  };
}

/** 把毫米轨迹按固定角度步长重采样的辅助（保证各身高帧数一致，便于包络对齐） */
export function ensureFrames(traces: Vec2[][], frames: number): Vec2[][] {
  return traces.map((tr) => {
    if (tr.length === frames) return tr;
    const out: Vec2[] = [];
    for (let i = 0; i < frames; i++) {
      const f = (i / (frames - 1)) * (tr.length - 1);
      const i0 = Math.floor(f);
      const i1 = Math.min(tr.length - 1, i0 + 1);
      const tt = f - i0;
      out.push(
        vec(
          tr[i0].x + (tr[i1].x - tr[i0].x) * tt,
          tr[i0].y + (tr[i1].y - tr[i0].y) * tt,
        ),
      );
    }
    return out;
  });
}

/** 弧度辅助（保留 mm 品牌类型） */
export function asMm(v: number): Mm {
  return mm(v);
}

export { deg2rad };
