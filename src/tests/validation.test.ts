import { describe, it, expect } from 'vitest';
import { importEquipmentJson } from '../lib/validation/import-json';
import sample from '../lib/data/sample-squat-rack.json';

describe('JSON 导入校验', () => {
  it('内置深蹲架样例通过校验', () => {
    const result = importEquipmentJson(JSON.stringify(sample));
    expect(result.ok).toBe(true);
    expect(result.document?.equipments).toHaveLength(1);
    const eq = result.document!.equipments[0];
    expect(eq.levels).toHaveLength(8);
    // 第 3–7 档存在
    const chain = eq.levels.filter((l) => l.index >= 3 && l.index <= 7);
    expect(chain.map((l) => l.index)).toEqual([3, 4, 5, 6, 7]);
  });

  it('挂钩高度与孔位不符时报错并给出档位', () => {
    const bad = JSON.parse(JSON.stringify(sample));
    bad.equipments[0].levels[2].hookHeight = 9999;
    const result = importEquipmentJson(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    expect(result.issues.some((s) => s.includes('档位 3'))).toBe(true);
  });

  it('非法 JSON 给出解析错误', () => {
    const result = importEquipmentJson('{ not json');
    expect(result.ok).toBe(false);
    expect(result.issues[0]).toContain('JSON 解析失败');
  });

  it('身高段反向被拒', () => {
    const bad = JSON.parse(JSON.stringify(sample));
    bad.equipments[0].levels[0].applicableHeightBand = { from: 1900, to: 1600 };
    const result = importEquipmentJson(JSON.stringify(bad));
    expect(result.ok).toBe(false);
    expect(result.issues.some((s) => s.includes('身高段'))).toBe(true);
  });
});
