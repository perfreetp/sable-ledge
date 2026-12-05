import { describe, it, expect } from 'vitest';
import { vec } from '../lib/geometry/vec';
import { box } from '../lib/geometry/box';
import { routeLeader } from '../lib/annotation/router';
import { buildAnnotations } from '../lib/annotation/leader';
import { packSideChannel } from '../lib/annotation/label-packing';
import type { Obstacle } from '../lib/annotation/obstacles';
import type { PathDto } from '../lib/types/view-model';

const viewport = box(0, 0, 1000, 800);

describe('正交引线路由', () => {
  it('无障碍时给出正交折线路径', () => {
    const leader = routeLeader({
      anchor: vec(100, 400),
      labelWidth: 80,
      labelHeight: 20,
      viewport,
      obstacles: [],
    });
    expect(['ok', 'rerouted']).toContain(leader.status);
    expect(leader.elbowPoints.length).toBeGreaterThanOrEqual(2);
    // 起点是锚点
    expect(leader.elbowPoints[0]).toEqual(vec(100, 400));
  });

  it('候选路径被障碍盒封死时仍能绕行或退化（不抛异常）', () => {
    // 在锚点右侧立一道贯穿墙，迫使走其他方向
    const wall: Obstacle = {
      id: 'wall',
      box: box(150, 0, 170, 800),
    };
    const leader = routeLeader({
      anchor: vec(100, 400),
      labelWidth: 60,
      labelHeight: 18,
      viewport,
      obstacles: [wall],
      preferredSide: 'right',
    });
    expect(leader).toBeDefined();
    expect(leader.elbowPoints.length).toBeGreaterThan(0);
  });
});

describe('标注装配与侧面通道', () => {
  it('多个标注落位且标签盒互不重叠（无 DOM 回退测量）', () => {
    const scenePaths: PathDto[] = [];
    const result = buildAnnotations({
      items: [
        { id: 'a', anchor: vec(200, 300), text: '第3档 165-172cm', priority: 1 },
        { id: 'b', anchor: vec(200, 450), text: '第4档 170-178cm', priority: 2 },
        { id: 'c', anchor: vec(200, 600), text: '第5档 175-183cm', priority: 3 },
      ],
      scenePaths,
      viewport,
      pxPerMm: 0, // 触发无 DOM 估算
    });
    expect(result.leaders.length).toBe(3);
    // 标签盒两两不重叠
    for (let i = 0; i < result.labels.length; i++) {
      for (let j = i + 1; j < result.labels.length; j++) {
        const a = result.labels[i].box;
        const b = result.labels[j].box;
        const overlap =
          a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.y <= b.max.y && a.max.y >= b.min.y;
        expect(overlap).toBe(false);
      }
    }
  });

  it('强制侧面通道时状态为 movedToSide 且标签均布', () => {
    const layout = packSideChannel(
      [
        { id: 'a', anchor: vec(100, 200), labelWidth: 70, labelHeight: 18, text: 'A' },
        { id: 'b', anchor: vec(100, 400), labelWidth: 70, labelHeight: 18, text: 'B' },
        { id: 'c', anchor: vec(100, 600), labelWidth: 70, labelHeight: 18, text: 'C' },
      ],
      viewport,
      'right',
    );
    expect(layout.leaders.every((l) => l.status === 'movedToSide')).toBe(true);
    expect(layout.labelBoxes.length).toBe(3);
    const ys = layout.labelBoxes.map((l) => l.box.min.y);
    // 均布：相邻间距相等
    const d1 = ys[1] - ys[0];
    const d2 = ys[2] - ys[1];
    expect(d1).toBeCloseTo(d2, 5);
  });
});
