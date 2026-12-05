import { describe, it, expect } from 'vitest';
import { deriveViews } from '../lib/state/derived/geometry-model';
import { buildBodyModels } from '../lib/ergonomics/body-model';
import { resolveRom } from '../lib/data/joint-rom';
import { buildEnvelopes } from '../lib/ergonomics/envelope';
import { vec } from '../lib/geometry/vec';
import { mm } from '../lib/units/mm';
import { toDomain } from '../lib/validation/import-json';
import sampleDoc from '../lib/data/sample-squat-rack.json';
import type { AnthropometrySettings } from '../lib/types/anthropometry';
import type { Corridor } from '../lib/types/geometry';

// 直接构造纯领域数据，避免依赖 Svelte runes（vitest 不编译 $state）
const document = toDomain(sampleDoc as never);
const equipment = document.equipments[0];
const anthropometry: AnthropometrySettings = {
  heightRange: { from: mm(1650), to: mm(1900) },
  heightSteps: mm(50),
  percentiles: [5, 50, 95],
  sex: 'male',
};
const corridors: Corridor[] = [
  { id: '后方动线', halfWidth: mm(220), centerline: { points: [vec(800, 0), vec(800, 2400)] } },
];
const opts = { showEnvelope: true, showCorridors: true, pxPerMm: 0 } as const;

describe('端到端派生管线冒烟', () => {
  it('deriveViews 产出双视口且不抛异常', () => {
    const views = deriveViews(equipment, anthropometry, corridors, opts);
    expect(views.plan.geometry.paths.length).toBeGreaterThan(0);
    expect(views.elevation.geometry.paths.length).toBeGreaterThan(0);
    expect(views.elevation.geometry.envelopes.length).toBeGreaterThan(0);
    expect(views.elevation.annotations.leaders.length).toBeGreaterThan(0);
    expect(views.elevation.annotations.labels.length).toBeGreaterThan(0);
  });

  it('165–190 身高范围生成多身高包络且帧数对齐', () => {
    const models = buildBodyModels(anthropometry);
    expect(models.length).toBeGreaterThanOrEqual(5);
    const bands = buildEnvelopes(models, resolveRom(), vec(0, 0));
    for (const b of bands) {
      expect(b.inner.points.length).toBe(b.outer.points.length);
    }
  });

  it('演示场景检测到动线冲突（第5档附近包络）', () => {
    const views = deriveViews(equipment, anthropometry, corridors, opts);
    expect(views.conflicts.length).toBeGreaterThan(0);
  });

  it('强制侧面重排后相关引线状态为 movedToSide', () => {
    const views = deriveViews(equipment, anthropometry, corridors, {
      ...opts,
      forcedSide: { ids: equipment.levels.map((l) => l.id), side: 'right' as const },
    });
    const moved = views.elevation.annotations.leaders.filter((l) => l.status === 'movedToSide');
    expect(moved.length).toBeGreaterThan(0);
  });

  it('标签盒在自动避让后两两不重叠', () => {
    const views = deriveViews(equipment, anthropometry, corridors, opts);
    const labels = views.elevation.annotations.labels;
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i].box;
        const b = labels[j].box;
        const overlap =
          a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.y <= b.max.y && a.max.y >= b.min.y;
        expect(overlap).toBe(false);
      }
    }
  });
});
