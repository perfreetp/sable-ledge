// 全局应用状态（Solid store）：视图切换、断面/水位/品种参数、平面方案、编辑联动
import { createStore } from 'solid-js/store';
import type { ContourLine, Patch, Species, Vacancy, ViewKey } from './types';
import { generatePlan } from './geo/engine';

export const DEFAULT_SPECIES: Species[] = [
  {
    id: 'SP-VN', name: '苦草', latin: 'Vallisneria natans', color: '#16a34a',
    depthMin: 0.6, depthMax: 1.4, density: 40, visible: true,
  },
  {
    id: 'SP-HV', name: '黑藻', latin: 'Hydrilla verticillata', color: '#0d9488',
    depthMin: 0.8, depthMax: 2.0, density: 26, visible: true,
  },
  {
    id: 'SP-MS', name: '穗花狐尾藻', latin: 'Myriophyllum spicatum', color: '#ca8a04',
    depthMin: 0.5, depthMax: 1.7, density: 32, visible: true,
  },
  {
    id: 'SP-PM', name: '马来眼子菜', latin: 'Potamogeton malaianus', color: '#7c3aed',
    depthMin: 1.2, depthMax: 2.6, density: 18, visible: true,
  },
];

const EXTRA_COLORS = ['#e11d48', '#2563eb', '#ea580c', '#059669', '#9333ea'];

interface AppState {
  view: ViewKey;
  sectionId: string;
  designLevel: number;
  normalLevel: number;
  species: Species[];
  patches: Patch[];
  vacancies: Vacancy[];
  contours: ContourLine[];
  selectedPatchId: string | null;
  selectedVacancyId: string | null;
  showContours: boolean;
  showAvoid: boolean;
  showLabels: boolean;
  showPatchLabels: boolean;
  planVersion: number;
  toast: string | null;
  planEverVisited: boolean;
}

const initialPlan = generatePlan(DEFAULT_SPECIES, 2.6);

function readHashView(): ViewKey {
  if (typeof window !== 'undefined' && window.location?.hash.includes('plan')) return 'plan';
  return 'section';
}
const initialView = readHashView();

const [state, setState] = createStore<AppState>({
  view: initialView,
  sectionId: 'CS-03', // 先进断面页并默认选中典型横断面
  designLevel: 2.6,
  normalLevel: 2.2,
  species: DEFAULT_SPECIES,
  patches: initialPlan.patches,
  vacancies: initialPlan.vacancies,
  contours: initialPlan.contours,
  selectedPatchId: null,
  selectedVacancyId: null,
  showContours: true,
  showAvoid: true,
  showLabels: true,
  showPatchLabels: true,
  planVersion: 0,
  toast: null,
  planEverVisited: initialView === 'plan',
});

let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function showToast(msg: string): void {
  setState('toast', msg);
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => setState('toast', null), 2800);
}

let regenTimer: ReturnType<typeof setTimeout> | null = null;
/** 断面几何参数（水位/适生水深）变化后防抖重新铺斑 */
export function scheduleRegenerate(reason = '断面参数已更新，平面斑块按新适生区间重新生成'): void {
  if (regenTimer) clearTimeout(regenTimer);
  regenTimer = setTimeout(() => {
    regenerate(reason);
  }, 320);
}

export function regenerate(reason?: string): void {
  const plan = generatePlan(state.species, state.designLevel);
  setState({
    patches: plan.patches,
    vacancies: plan.vacancies,
    contours: plan.contours,
    selectedPatchId: null,
    selectedVacancyId: null,
    planVersion: state.planVersion + 1,
  });
  if (reason) showToast(reason);
}

export function setView(view: ViewKey): void {
  setState('view', view);
  if (view === 'plan') setState('planEverVisited', true);
  if (typeof window !== 'undefined') {
    const target = view === 'plan' ? '#plan' : '#section';
    if (window.location.hash !== target) window.location.hash = target;
  }
}

export function selectSection(id: string): void {
  setState('sectionId', id);
  // 从平面页点断面跳转时回到断面页
  setState('view', 'section');
  if (typeof window !== 'undefined' && window.location.hash !== '#section') {
    window.location.hash = '#section';
  }
}

export function setLevels(patch: { designLevel?: number; normalLevel?: number }): void {
  setState(patch);
  if (patch.designLevel !== undefined) scheduleRegenerate();
}

export function updateSpecies(id: string, patch: Partial<Species>): void {
  const idx = state.species.findIndex((s) => s.id === id);
  if (idx < 0) return;
  setState('species', idx, (s) => ({ ...s, ...patch }));
  if (patch.depthMin !== undefined || patch.depthMax !== undefined) scheduleRegenerate();
}

export function addSpecies(): void {
  const id = `SP-USR-${Date.now().toString(36)}`;
  const color = EXTRA_COLORS[state.species.length % EXTRA_COLORS.length];
  const sp: Species = {
    id,
    name: `新品种 ${state.species.length + 1}`,
    latin: 'Custom species',
    color,
    depthMin: 0.5,
    depthMax: 1.6,
    density: 30,
    visible: true,
  };
  setState('species', (arr) => [...arr, sp]);
  scheduleRegenerate(`已添加「${sp.name}」并按默认适生区间铺斑`);
}

export function removeSpecies(id: string): void {
  const sp = state.species.find((s) => s.id === id);
  setState('species', (arr) => arr.filter((s) => s.id !== id));
  setState('patches', (arr) => arr.filter((p) => p.speciesId !== id));
  if (state.selectedPatchId && state.selectedPatchId.startsWith(`P-${id}`)) {
    setState('selectedPatchId', null);
  }
  scheduleRegenerate(`已删除品种「${sp?.name ?? id}」并重新铺斑`);
}

export function selectPatch(id: string | null): void {
  setState('selectedPatchId', id);
}

export function selectVacancy(id: string | null): void {
  setState('selectedVacancyId', id);
}

export function toggleLayer(key: 'showContours' | 'showAvoid' | 'showLabels' | 'showPatchLabels'): void {
  setState(key, (v) => !v);
}

/** Paper 中拖动斑块顶点后回写边界（驱动断面页核算） */
export function commitPatchPoints(id: string, points: Patch['points']): void {
  const idx = state.patches.findIndex((p) => p.id === id);
  if (idx < 0) return;
  setState('patches', idx, 'points', points);
  setState('patches', idx, 'edited', true);
}

/** 恢复某斑块（或全部）为自动生成边界 */
export function resetPatchEdits(patchId?: string): void {
  const plan = generatePlan(state.species, state.designLevel);
  if (patchId) {
    const fresh = plan.patches.find((p) => p.id === patchId);
    const idx = state.patches.findIndex((p) => p.id === patchId);
    if (fresh && idx >= 0) setState('patches', idx, { ...fresh });
  } else {
    setState('patches', plan.patches);
    showToast('全部斑块边界已恢复为自动生成结果');
  }
}

export { state };

// 调试 / 自动化验证桥
if (typeof window !== 'undefined') {
  (window as any).__state = state;
}
