import { describe, it, expect } from 'vitest';
import { vec, add } from '../lib/geometry/vec';
import { forwardKinematics, lowerLimbSegments } from '../lib/ergonomics/kinematics';
import { buildBodyModel, buildBodyModels } from '../lib/ergonomics/body-model';
import { squatTrajectory } from '../lib/ergonomics/squat-trajectory';
import { convexHull, buildEnvelopes } from '../lib/ergonomics/envelope';
import { resolveRom } from '../lib/data/joint-rom';
import type { AnthropometrySettings } from '../lib/types/anthropometry';
import { mm } from '../lib/units/mm';

describe('正运动学', () => {
  it('竖直两段链到达正确高度', () => {
    // 踝在原点，小腿 400、大腿 450，均竖直(90°)
    const joints = forwardKinematics(vec(0, 0), lowerLimbSegments(400, 450), [90, 90]);
    expect(joints[0]).toEqual({ x: 0, y: 0 });
    expect(joints[1].x).toBeCloseTo(0);
    expect(joints[1].y).toBeCloseTo(400);
    expect(joints[2].x).toBeCloseTo(0);
    expect(joints[2].y).toBeCloseTo(850);
  });

  it('水平链沿 +x 展开', () => {
    const joints = forwardKinematics(vec(0, 0), lowerLimbSegments(100, 200), [0, 0]);
    expect(joints[2]).toEqual({ x: 300, y: 0 });
  });
});

describe('人体模型', () => {
  it('按身高插值，肢段随身高增长', () => {
    const a = buildBodyModel(mm(1650), 'male');
    const b = buildBodyModel(mm(1900), 'male');
    expect(b.thigh).toBeGreaterThan(a.thigh);
    expect(b.shoulderHeight).toBeGreaterThan(a.shoulderHeight);
    // 身高被夹取到国标表范围内不报错
    expect(buildBodyModel(mm(2000), 'male').stature).toBe(mm(2000));
  });

  it('生成覆盖身高范围的模型组且含末端', () => {
    const settings: AnthropometrySettings = {
      heightRange: { from: mm(1650), to: mm(1900) },
      heightSteps: mm(50),
      percentiles: [5, 50, 95],
      sex: 'male',
    };
    const models = buildBodyModels(settings);
    expect(models[0].stature).toBe(mm(1650));
    expect(models[models.length - 1].stature).toBe(mm(1900));
    expect(models.length).toBeGreaterThanOrEqual(5);
  });
});

describe('下蹲轨迹与包络', () => {
  const model = buildBodyModel(mm(1750), 'male');

  it('足底（踝）始终固定在地面', () => {
    const poses = squatTrajectory(model, { frames: 20 });
    for (const p of poses) {
      expect(p.ankle.x).toBe(0);
      expect(p.ankle.y).toBe(0);
    }
  });

  it('深蹲最低点髋低于直立髋', () => {
    const poses = squatTrajectory(model, { frames: 20 });
    const standHipY = poses[0].hip.y;
    const deepHipY = poses[poses.length - 1].hip.y;
    expect(deepHipY).toBeLessThan(standHipY);
  });

  it('凸包包含全部采样点', () => {
    const pts = [vec(0, 0), vec(10, 0), vec(10, 10), vec(0, 10), vec(5, 5), vec(2, 8)];
    const hull = convexHull(pts);
    expect(hull.length).toBe(4);
  });

  it('为每个关节生成内/外边界与凸包包络', () => {
    const settings: AnthropometrySettings = {
      heightRange: { from: mm(1650), to: mm(1900) },
      heightSteps: mm(50),
      percentiles: [50],
      sex: 'male',
    };
    const models = buildBodyModels(settings);
    const bands = buildEnvelopes(models, resolveRom(), vec(0, 0));
    const joints = bands.map((b) => b.joint);
    expect(joints).toContain('knee');
    expect(joints).toContain('shoulder');
    for (const band of bands) {
      expect(band.inner.points.length).toBeGreaterThan(1);
      expect(band.outer.points.length).toBe(band.inner.points.length);
      expect(band.convexHull.points.length).toBeGreaterThan(2);
    }
  });

  it('add 工具不被误删（引用检查）', () => {
    expect(add(vec(1, 1), vec(2, 2))).toEqual({ x: 3, y: 3 });
  });
});
