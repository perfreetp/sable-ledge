// 重算流水线：水位情景 -> 水深；三栅格 -> 得分 -> 等级

import type { Breaks } from './suitability';
import { compositeScore, gradeOf } from './suitability';
import type { ScenarioId, SceneData } from './types';
import { wseAt, SCENARIOS, X0, Y0, CELL, COLS } from './field';

export function scenarioById(id: ScenarioId) {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[1];
}

/** 按当前水位情景重算每格水深（水位线沿程比降 - 插值床面） */
export function applyScenario(scene: SceneData, scenarioId: ScenarioId): void {
  const scn = scenarioById(scenarioId);
  const { cols, rows, cell, x0, y0 } = scene.spec;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const cx = x0 + (i + 0.5) * cell;
      // y 不影响水面高程（水位站沿 x 剖面）
      void y0;
      const wse = wseAt(cx, scn);
      scene.depth[k] = wse - scene.bed[k];
    }
  }
}

/** 用给定断点重算综合得分与等级（非淹没格记 -1） */
export function recomputeGrades(scene: SceneData, breaks: Breaks): void {
  for (let k = 0; k < scene.score.length; k++) {
    const d = scene.depth[k];
    if (!Number.isFinite(d) || d <= 0.05) {
      scene.score[k] = -1;
      scene.grade[k] = -1;
    } else {
      const s = compositeScore(d, scene.velocity[k], scene.substrate[k]);
      scene.score[k] = s;
      scene.grade[k] = gradeOf(s, breaks);
    }
  }
}

export function recomputeAll(scene: SceneData, scenarioId: ScenarioId, breaks: Breaks): void {
  applyScenario(scene, scenarioId);
  recomputeGrades(scene, breaks);
}

/** 网格线性索引 -> 单元中心世界坐标 */
export function cellCenter(scene: SceneData, cell: number): { x: number; y: number; i: number; j: number } {
  const { cols, cell: c, x0, y0 } = scene.spec;
  const i = cell % cols;
  const j = Math.floor(cell / cols);
  return { x: x0 + (i + 0.5) * c, y: y0 + (j + 0.5) * c, i, j };
}

export { COLS, CELL, X0, Y0 };
