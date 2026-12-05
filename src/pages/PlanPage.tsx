// 平面铺斑页：Paper.js 矢量地图 + 图层/图例/避让留空/斑块编辑面板
import { createMemo } from 'solid-js';
import { For, Show } from 'solid-js';
import PlanCanvas from '../components/PlanCanvas';
import {
  state, setView, regenerate, selectPatch, selectVacancy, toggleLayer,
  resetPatchEdits, updateSpecies,
} from '../state';
import { reachTotals } from '../geo/engine';

export interface PlanSceneApi {
  fit: () => void;
  zoomBy: (f: number) => void;
  focusVacancy: (id: string) => void;
  focusPatch: (id: string) => void;
}

export default function PlanPage() {
  let api: PlanSceneApi | null = null;

  const totals = createMemo(() => reachTotals(state.species, state.patches));
  const selectedPatch = createMemo(() => state.patches.find((p) => p.id === state.selectedPatchId) ?? null);
  const selectedSp = createMemo(() => state.species.find((s) => s.id === selectedPatch()?.speciesId));
  const editedCount = createMemo(() => state.patches.filter((p) => p.edited).length);
  const spStats = createMemo(() => {
    const map = new Map(totals().bySpecies.map((b) => [b.sp.id, b]));
    return map;
  });

  const locatePatchOfSpecies = (speciesId: string) => {
    const p = state.patches.find((x) => x.speciesId === speciesId);
    if (p) {
      selectPatch(p.id);
      api?.focusPatch(p.id);
    }
  };

  return (
    <div class="plan-page" style={{ display: state.view === 'plan' ? 'flex' : 'none' }}>
      <div class="plan-toolbar">
        <div class="stat-chip">
          <span class="k">斑块</span>
          <span class="v">{state.patches.length}</span>
          <span class="v unit-sm">个</span>
        </div>
        <div class="stat-chip">
          <span class="k">铺植面积</span>
          <span class="v">{totals().totalArea.toFixed(0)}</span>
          <span class="v unit-sm">m²</span>
        </div>
        <div class="stat-chip">
          <span class="k">设计种植量</span>
          <span class="v">{Math.round(totals().totalPlants).toLocaleString()}</span>
          <span class="v unit-sm">株</span>
        </div>
        <div class="stat-chip">
          <span class="k">避让留空</span>
          <span class="v">{state.vacancies.length}</span>
          <span class="v unit-sm">处</span>
        </div>
        <Show when={editedCount() > 0}>
          <div class="stat-chip" style={{ borderColor: '#f3d28a', background: '#fffbeb' }}>
            <span class="k" style={{ color: '#92400e' }}>手工边界</span>
            <span class="v" style={{ color: '#b45309' }}>{editedCount()}</span>
            <span class="v unit-sm" style={{ color: '#92400e' }}>个 · 已同步断面核算</span>
          </div>
        </Show>
        <div class="spacer" />
        <button class="btn" onClick={() => api?.fit()}>⛶ 适应全河段</button>
        <button class="btn primary" onClick={() => regenerate('已按断面页最新水位与适生区间重新自动铺斑')}>
          ↻ 重新自动铺斑
        </button>
        <button class="btn river" onClick={() => setView('section')}>← 回断面页核对密度</button>
      </div>

      <div class="plan-body">
        <section class="card map-card">
          <div class="card-hd">
            <h2>平面铺斑图</h2>
            <span class="hd-tag">适生带沿河段展开 · 斑块沿等深线走</span>
            <div class="spacer" />
            <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>
              航道边界 / 取水口 R=15m 保护范围已自动避让
            </span>
          </div>
          <div class="map-canvas-host">
            <PlanCanvas onReady={(a) => {
              api = a;
              (window as any).__app = {
                state,
                selectPatch,
                updateSpecies,
                focusPatch: (id: string) => api?.focusPatch(id),
              };
            }} />
            <div class="map-scale">平面布置图 · 工程坐标 · 单位 m</div>
            <div class="map-controls">
              <button class="map-ctrl-btn" title="放大" onClick={() => api?.zoomBy(1.35)}>＋</button>
              <button class="map-ctrl-btn" title="缩小" onClick={() => api?.zoomBy(1 / 1.35)}>－</button>
              <button class="map-ctrl-btn" title="适应视图" onClick={() => api?.fit()}>⛶</button>
            </div>
            <div class="map-hint">
              <span>🖱</span>
              <span>滚轮缩放 · 空白处拖动平移 · 点选斑块后拖拽白色顶点改边界（实时回写断面核算）· 点击 CS 断面线返回断面页</span>
            </div>
          </div>
        </section>

        <aside class="plan-side">
          <section class="card">
            <div class="card-hd"><h2>图层控制</h2></div>
            <div class="card-bd tight" style={{ padding: '6px 14px' }}>
              <label class="layer-row">
                <input type="checkbox" checked={state.showContours} onChange={() => toggleLayer('showContours')} />
                等深线（斑块边界依据）
                <span class="layer-note">0.5–2.5m</span>
              </label>
              <label class="layer-row">
                <input type="checkbox" checked={state.showAvoid} onChange={() => toggleLayer('showAvoid')} />
                航道 / 取水口避让范围
              </label>
              <label class="layer-row">
                <input type="checkbox" checked={state.showPatchLabels} onChange={() => toggleLayer('showPatchLabels')} />
                斑块品种标注
              </label>
              <label class="layer-row">
                <input type="checkbox" checked={state.showLabels} onChange={() => toggleLayer('showLabels')} />
                图面文字与原因标签
              </label>
            </div>
          </section>

          <section class="card">
            <div class="card-hd"><h2>品种图例与铺斑统计</h2></div>
            <div class="card-bd tight" style={{ padding: '6px 8px' }}>
              <For each={state.species}>
                {(sp) => {
                  const st = spStats().get(sp.id);
                  return (
                    <div
                      class={`legend-row${state.selectedPatchId?.startsWith(`P-${sp.id}`) ? ' selected' : ''}`}
                      onClick={() => locatePatchOfSpecies(sp.id)}
                      title="点击定位该品种第一个斑块"
                    >
                      <span class="sp-dot" style={{ background: sp.color, opacity: sp.visible ? 1 : 0.3 }} />
                      <div class="legend-info">
                        <div class="ln-name">
                          {sp.name}
                          <button
                            class={`icon-btn sm${sp.visible ? '' : ' off'}`}
                            title={sp.visible ? '隐藏图层' : '显示图层'}
                            onClick={(e) => { e.stopPropagation(); updateSpecies(sp.id, { visible: !sp.visible }); }}
                          >
                            {sp.visible ? (
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                            ) : (
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18"/><path d="M10.6 5.1A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.2 6.2A16.6 16.6 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.6-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
                            )}
                          </button>
                        </div>
                        <div class="ln-meta">水深 {sp.depthMin}~{sp.depthMax}m · 密度 {sp.density} 株/m²</div>
                      </div>
                      <div class="legend-count">
                        <b>{st?.patchCount ?? 0} 斑</b>
                        {(st?.area ?? 0).toFixed(0)} m²
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </section>

          <section class="card">
            <div class="card-hd"><h2>避让与留空原因</h2><span class="hd-tag">{state.vacancies.length} 处</span></div>
            <div class="card-bd">
              <div class="vac-list">
                <For each={state.vacancies}>
                  {(v) => (
                    <div
                      class={`vac-item ${v.kind}${state.selectedVacancyId === v.id ? ' selected' : ''}`}
                      onClick={() => { selectVacancy(v.id); api?.focusVacancy(v.id); }}
                    >
                      <div class="vac-top">
                        <span class={`vac-tag ${v.kind}`}>{v.kind === 'intake' ? '取水口避让' : '航道避让'}</span>
                        <span>{v.kind === 'intake' ? (v.featureId === 'IN-01' ? '东岸取水口' : '下游泵站取水口') : '航道边界退让带'}</span>
                      </div>
                      <div class="vac-reason">{v.reason}</div>
                      <div class="vac-actions">
                        <button class="btn sm" onClick={(e) => { e.stopPropagation(); selectVacancy(v.id); api?.focusVacancy(v.id); }}>
                          📍 图上定位
                        </button>
                        <span style={{ marginLeft: 'auto', alignSelf: 'center', fontSize: 11.5, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>
                          {v.kind === 'intake' ? `断开约 ${v.gapLength}m` : `退让 ${v.gapLength.toFixed(1)}m`}
                        </span>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="card-hd"><h2>选中斑块 / 边界编辑</h2></div>
            <div class="card-bd">
              <Show keyed when={selectedPatch()} fallback={<div class="empty-sel">在地图上点选任一斑块，<br />即可拖动其白色顶点修改边界。</div>}>
                {(p) => (
                  <div class="patch-info">
                    <div class="pi-row">
                      <span>品种</span>
                      <b style={{ color: selectedSp()!.color }}>{selectedSp()!.name}</b>
                    </div>
                    <div class="pi-row"><span>斑块编号</span><b>{p.id}</b></div>
                    <div class="pi-row"><span>沿程桩号</span><b>K0+{String(Math.round(p.stationStart)).padStart(3, '0')} ~ K0+{String(Math.round(p.stationEnd)).padStart(3, '0')}</b></div>
                    <div class="pi-row"><span>面积</span><b>{p.area.toFixed(1)} m²</b></div>
                    <div class="pi-row"><span>边界状态</span><b style={{ color: p.edited ? 'var(--warn)' : 'var(--ok)' }}>{p.edited ? '已手工修改' : '自动生成（沿等深线）'}</b></div>
                    <div class="pi-actions">
                      <button class="btn sm" onClick={() => api?.focusPatch(p.id)}>🎯 定位</button>
                      <button class="btn sm danger-ghost" onClick={() => resetPatchEdits(p.id)}>↺ 恢复自动边界</button>
                      <button class="btn sm" onClick={() => selectPatch(null)}>取消选择</button>
                    </div>
                  </div>
                )}
              </Show>
            </div>
          </section>

          <section class="card flow-hint" style={{ background: 'linear-gradient(135deg,#f0f9ff,#e0f2fe)', borderColor: '#bae6fd' }}>
            <h3 style={{ color: '#075985' }}>◆ 核对闭环</h3>
            <div style={{ fontSize: 12.5, color: '#0c4a6e', lineHeight: 1.7 }}>
              拖动斑块边界后，切回<b>断面页</b>，对应典型断面的「实铺覆盖宽 / 覆盖率 / 株每米」会立即重算；
              若窄带断面覆盖率不足，可回到本页加宽斑块或在断面页调整适生区间与密度。
            </div>
            <button class="btn river" style={{ 'margin-top': '10px', width: '100%' } as any} onClick={() => setView('section')}>
              回断面页核对密度 →
            </button>
          </section>
        </aside>
      </div>
    </div>
  );
}
