import type { BodyModel, JointROM } from '../types/anthropometry';
import type { EnvelopeBandDto as BandDto } from '../types/view-model';
import type { Vec2 } from '../types/geometry';
import { vec } from '../geometry/vec';
import { squatTrajectory, jointTrace, ensureFrames } from './squat-trajectory';
import type { Pose } from './kinematics';

const FRAMES = 24;

/** Andrew 单调链凸包（毫米点） */
export function convexHull(points: Vec2[]): Vec2[] {
  if (points.length <= 1) return points.slice();
  const pts = points
    .slice()
    .sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x));
  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Vec2[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Vec2[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

type JointKey = keyof Pose;

const JOINT_COLORS: Record<string, string> = {
  shoulder: '#2563eb',
  elbow: '#16a34a',
  knee: '#dc2626',
  hip: '#7c3aed',
  hand: '#d97706',
};

/**
 * 对一组身高模型，分别求下蹲轨迹，再在同一帧参数 t 上取各样本坐标的
 * 内/外包络（这里用对齐帧的 min/max 折线近似弧带边界），并求整体凸包。
 */
export function buildEnvelopes(
  models: BodyModel[],
  _rom: JointROM,
  ankle: Vec2 = vec(0, 0),
): BandDto[] {
  const joints: JointKey[] = ['hip', 'shoulder', 'elbow', 'knee', 'hand'];
  const tracesByJoint = new Map<JointKey, Vec2[][]>();

  for (const model of models) {
    const poses = squatTrajectory(model, { frames: FRAMES, ankle });
    for (const j of joints) {
      const arr = tracesByJoint.get(j) ?? [];
      arr.push(jointTrace(poses, j));
      tracesByJoint.set(j, arr);
    }
  }

  const bands: BandDto[] = [];
  for (const joint of joints) {
    const rawTraces = ensureFrames(tracesByJoint.get(joint) ?? [], FRAMES);
    const inner: Vec2[] = [];
    const outer: Vec2[] = [];
    const all: Vec2[] = [];
    for (let f = 0; f < FRAMES; f++) {
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const tr of rawTraces) {
        const p = tr[f];
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
        all.push(p);
      }
      inner.push(vec(minX, minY));
      outer.push(vec(maxX, maxY));
    }
    bands.push({
      id: `env-${joint}`,
      joint: joint as BandDto['joint'],
      inner: { points: inner },
      outer: { points: outer },
      convexHull: { points: convexHull(all) },
      color: JOINT_COLORS[joint] ?? '#555',
    });
  }
  return bands;
}

/** 取某个中间身高模型的完整下蹲姿态序列（用于画人体参考线） */
export function referencePoses(models: BodyModel[], ankle: Vec2 = vec(0, 0)): Pose[] {
  const mid = models[Math.floor(models.length / 2)] ?? models[0];
  return squatTrajectory(mid, { frames: FRAMES, ankle });
}
