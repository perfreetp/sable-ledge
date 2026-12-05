// 全局 UI 状态（Solid store）。场景数据与 Pixi 控制器为命令式单例，见 map/controller.ts

import { createStore } from 'solid-js/store';
import type { Breaks } from './core/suitability';
import { DEFAULT_BREAKS } from './core/suitability';
import type { ScenarioId, StatsSnapshot, PatchPolygon } from './core/types';

export type LayerKey = 'terrain' | 'depth' | 'velocity' | 'substrate' | 'suitability' | 'patches' | 'grid';

export interface CellDetail {
  cell: number;
  i: number;
  j: number;
  x: number;
  y: number;
  bed: number;
  wse: number;
  depth: number;
  velocity: number;
  substrateCode: number;
  substrateName: string;
  score: number;
  grade: number; // -1 = 非淹没
  scenario: ScenarioId;
}

export interface ToastMsg {
  id: number;
  text: string;
  kind: 'info' | 'ok' | 'warn';
}

export interface UiState {
  ready: boolean;
  loadError: string | null;
  layers: Record<LayerKey, boolean>;
  breaks: Breaks;
  scenario: ScenarioId;
  selected: CellDetail | null;
  stats: StatsSnapshot | null;
  patches: PatchPolygon[];
  patchesSource: 'demo' | 'import';
  importName: string;
  /** 各等级建议种植密度（株/m²），供密度表引用与需苗量计算 */
  density: [number, number, number, number];
  toast: ToastMsg | null;
  storyOpen: boolean;
  storyStep: number; // 0 未开始 1 已定位深槽 2 已收紧阈值 3 已回看上游
  cursor: { x: number; y: number; i: number; j: number } | null;
  zoomPct: number;
  rightTab: 'detail' | 'patches' | 'stats';
}

export const [ui, setUi] = createStore<UiState>({
  ready: false,
  loadError: null,
  layers: {
    terrain: true,
    depth: false,
    velocity: false,
    substrate: false,
    suitability: true,
    patches: true,
    grid: true,
  },
  breaks: [...DEFAULT_BREAKS] as Breaks,
  scenario: 'eco',
  selected: null,
  stats: null,
  patches: [],
  patchesSource: 'demo',
  importName: '',
  density: [0, 3, 8, 12],
  toast: null,
  storyOpen: true,
  storyStep: 0,
  cursor: null,
  zoomPct: 100,
  rightTab: 'stats',
});

let toastSeq = 1;
export function showToast(text: string, kind: ToastMsg['kind'] = 'info'): void {
  setUi('toast', { id: toastSeq++, text, kind });
}

export function toggleLayer(key: LayerKey): void {
  setUi('layers', key, (v) => !v);
}

export function setBreaks(next: Breaks): void {
  setUi('breaks', next);
}

export function setScenario(id: ScenarioId): void {
  setUi('scenario', id);
}

export function setDensity(grade: number, value: number): void {
  const v = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  setUi('density', grade as 0 | 1 | 2 | 3, v);
}
