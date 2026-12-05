import { createStore } from 'solid-js/store';
import type { AppState, CameraState, LayerKey, PageId } from '../data/types';

const STORAGE_KEY = 'yunzhou-transit-atlas:v1';

export const DEFAULT_STATE: AppState = {
  version: 1,
  page: 'overview',
  layers: {
    bus: true,
    metro: true,
    catchment: true,
    population: true,
    roads: true,
    labels: true,
  },
  settings: {
    walkRadiusM: 500,
    labelDensity: 'auto',
    networkScope: 'auto',
    showPlannedMetro: false,
    compareLink: true,
  },
  selection: { lineId: 'METRO-M1', stationId: null },
  compare: { a: 'yuncheng', b: 'yunling' },
  cameras: {},
};

/** base64url 编码（支持中文） */
export function encodePayload(obj: unknown): string {
  const json = JSON.stringify(obj);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodePayload<T>(token: string): T | null {
  try {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
    const json = decodeURIComponent(escape(atob(b64 + pad)));
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

/** 从 URL hash 中读取评审令牌 #/apply?r=xxxx */
function readReviewTokenFromHash(): string | null {
  const h = window.location.hash || '';
  const q = h.includes('?') ? h.slice(h.indexOf('?') + 1) : '';
  const params = new URLSearchParams(q);
  return params.get('r');
}

function loadInitial(): AppState {
  let base: AppState = structuredClone(DEFAULT_STATE);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const persisted = JSON.parse(raw) as Partial<AppState>;
      base = mergeState(base, persisted);
    }
  } catch {
    /* 忽略损坏的本地状态 */
  }
  // 评审链接优先级最高（评审方打开时恢复交付时的视图与图层）
  const token = readReviewTokenFromHash();
  if (token) {
    const payload = decodePayload<Partial<AppState>>(token);
    if (payload) base = mergeState(base, payload);
  }
  return base;
}

function mergeState(base: AppState, patch: Partial<AppState>): AppState {
  return {
    ...base,
    ...patch,
    version: 1,
    layers: { ...base.layers, ...(patch.layers ?? {}) },
    settings: { ...base.settings, ...(patch.settings ?? {}) },
    selection: { ...base.selection, ...(patch.selection ?? {}) },
    compare: { ...base.compare, ...(patch.compare ?? {}) },
    cameras: { ...base.cameras, ...(patch.cameras ?? {}) },
  };
}

export const [state, setState] = createStore<AppState>(loadInitial());

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function persist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      const { ...snapshot } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      /* 存储满或被禁用时静默 */
    }
  }, 120);
}

export const actions = {
  setPage(page: PageId) {
    setState('page', page);
    persist();
  },
  toggleLayer(key: LayerKey) {
    setState('layers', key, (v) => !v);
    persist();
  },
  setLayer(key: LayerKey, value: boolean) {
    setState('layers', key, value);
    persist();
  },
  setSetting<K extends keyof AppState['settings']>(key: K, value: AppState['settings'][K]) {
    setState('settings', key, value);
    persist();
  },
  selectLine(lineId: string | null) {
    setState('selection', 'lineId', lineId);
    persist();
  },
  selectStation(stationId: string | null) {
    setState('selection', 'stationId', stationId);
    persist();
  },
  setCompare(a: string, b: string) {
    setState('compare', { a, b });
    persist();
  },
  saveCamera(variant: keyof AppState['cameras'], cam: CameraState) {
    setState('cameras', variant, cam);
    persist();
  },
  resetAll() {
    setState(structuredClone(DEFAULT_STATE));
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* noop */ }
  },
  applyPayload(patch: Partial<AppState>) {
    setState(mergeState(state, patch) as AppState);
    persist();
  },
  /** 生成评审链接（含当前全部状态与当前已保存相机） */
  reviewLink(): string {
    const payload: AppState = JSON.parse(JSON.stringify(state));
    const token = encodePayload(payload);
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}#/apply?r=${token}`;
  },
  reviewPayload(): AppState {
    return JSON.parse(JSON.stringify(state));
  },
};
