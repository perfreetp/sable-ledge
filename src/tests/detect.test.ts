import { describe, it, expect } from 'vitest';
import { vec } from '../lib/geometry/vec';
import { corridorToPolygon, corridorBox } from '../lib/conflicts/corridor';
import { detectConflicts } from '../lib/conflicts/detect';
import type { Corridor } from '../lib/types/geometry';
import type { EnvelopeBandDto } from '../lib/types/view-model';
import type { Equipment } from '../lib/types/equipment';
import { mm } from '../lib/units/mm';

const corridor: Corridor = {
  id: '后方动线',
  halfWidth: mm(300),
  centerline: {
    // 水平动线，中心线 y=1400，半宽 300 → 覆盖 y 1100..1700
    points: [vec(0, 1400), vec(2000, 1400)],
  },
};

const kneeEnvelope: EnvelopeBandDto = {
  id: 'env-knee',
  joint: 'knee',
  // 膝轨迹落入动线带内（y 1200..1500，x 在走廊范围内）→ 侵入
  inner: { points: [vec(500, 1200), vec(600, 1300)] },
  outer: { points: [vec(500, 1450), vec(600, 1500)] },
  convexHull: { points: [vec(500, 1200), vec(600, 1200), vec(600, 1500), vec(500, 1500)] },
  color: '#dc2626',
};

const equipment = {
  footprint: { width: mm(1200), depth: mm(1400) },
  levels: [
    {
      id: 'lv-5',
      index: 5,
      hookHeight: mm(1300),
      lineStyle: 'dashDot',
      loadCapacity: 300,
      holeIndex: 17,
      applicableHeightBand: { from: mm(1750), to: mm(1830) },
    },
  ],
} as unknown as Equipment;

describe('走廊几何', () => {
  it('中心线偏移为封闭带，盒范围含半宽', () => {
    const poly = corridorToPolygon(corridor);
    expect(poly.length).toBeGreaterThanOrEqual(4);
    const b = corridorBox(corridor);
    expect(b.min.y).toBeCloseTo(1100);
    expect(b.max.y).toBeCloseTo(1700);
  });
});

describe('冲突检测', () => {
  it('检测到膝部包络侵入后方动线并标记 blocker', () => {
    const conflicts = detectConflicts({
      envelopes: [kneeEnvelope],
      corridors: [corridor],
      equipment,
    });
    const envelopeHits = conflicts.filter((c) => c.kind === 'envelope-corridor');
    expect(envelopeHits.length).toBeGreaterThan(0);
    const blocker = envelopeHits.find((c) => c.severity === 'blocker');
    expect(blocker).toBeDefined();
    expect(blocker!.clearance).toBeLessThan(0);
    expect(blocker!.message).toContain('后方动线');
  });

  it('无重叠时不报冲突', () => {
    const far: EnvelopeBandDto = {
      ...kneeEnvelope,
      id: 'env-far',
      inner: { points: [vec(500, 100), vec(600, 120)] },
      outer: { points: [vec(500, 150), vec(600, 180)] },
      convexHull: { points: [vec(500, 100), vec(600, 100), vec(600, 180), vec(500, 180)] },
    };
    const conflicts = detectConflicts({
      envelopes: [far],
      corridors: [corridor],
      equipment,
    });
    expect(conflicts.filter((c) => c.kind === 'envelope-corridor')).toHaveLength(0);
  });
});
