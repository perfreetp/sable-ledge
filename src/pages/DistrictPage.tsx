import { createSignal, createMemo, createEffect, For, Show } from 'solid-js';
import type { Station } from '../data/types';
import { useCityData } from '../data/context';
import { state, actions } from '../state/store';
import MapView from '../map/MapView';
import LineList from '../components/LineList';
import { Segmented } from '../components/controls';
import type { MapApi } from '../map/registry';
import { IconWalk, IconMetro, IconBus, IconSearch } from '../components/icons';

const RADII = [
  { value: 300 as const, label: '300m' },
  { value: 500 as const, label: '500m' },
  { value: 800 as const, label: '800m' },
  { value: 1000 as const, label: '1000m' },
];

export default function DistrictPage() {
  const data = useCityData();
  const [api, setApi] = createSignal<MapApi | null>(null);
  const [districtId, setDistrictId] = createSignal('yuncheng');
  const [stationKw, setStationKw] = createSignal('');

  const line = createMemo(() => (state.selection.lineId ? data.routeById.get(state.selection.lineId) ?? null : null));
  const lineStations = createMemo<Station[]>(() => {
    const r = line();
    if (!r) return [];
    return r.stationIds.map((id) => data.stationById.get(id)).filter((s): s is Station => !!s);
  });
  const filteredStations = createMemo(() => {
    const k = stationKw().trim();
    const arr = lineStations();
    return k ? arr.filter((s) => s.name.includes(k) || s.id.toLowerCase().includes(k.toLowerCase())) : arr;
  });

  // 线路变化 / 地图就绪 → 取景到线路
  createEffect(() => {
    const a = api();
    const r = line();
    if (a && r) a.focusLine(r, 360);
  });

  const pickDistrict = (id: string) => {
    setDistrictId(id);
    api()?.fitDistrict(id, 60);
  };

  const focusStation = (s: Station) => api()?.focusStation(s);

  return (
    <div class="page page-map">
      <MapView
        variant="detail"
        data={data}
        onReady={setApi}
        onStationClick={(s) => { /* 选中态已由 MapView 写入 store，列表高亮 */ void s; }}
      />

      {/* 左侧：片区 + 线路 */}
      <aside class="float-panel float-left district-left">
        <header class="float-head">
          <div>
            <h2>片区放大细看</h2>
            <p>选择片区与线路，总览页选中的线路已带入</p>
          </div>
        </header>
        <div class="float-body">
          <div class="block-label">片区定位</div>
          <div class="district-chips">
            <For each={data.districts}>
              {(d) => (
                <button
                  type="button"
                  class={`district-chip ${districtId() === d.id ? 'active' : ''}`}
                  onClick={() => pickDistrict(d.id)}
                >
                  {d.name}
                </button>
              )}
            </For>
          </div>
          <div class="panel-divider" />
          <div class="block-label">线路（点击高亮走向与站点）</div>
          <LineList data={data} />
        </div>
      </aside>

      {/* 右侧：线路详情 + 接驳圈 + 站点 */}
      <aside class="float-panel float-right district-right">
        <Show when={line()} fallback={
          <div class="empty-line">
            <IconRouteBig />
            <p>尚未选择线路</p>
            <span>从左侧列表或地图上点击一条线路，<br />总览页的选择会自动带到这里。</span>
          </div>
        }>
          {(r) => (
            <>
              <header class="line-detail-head" style={{ '--lc': r().color } as never}>
                <span class="ld-color" style={{ background: r().color }} />
                <div class="ld-titles">
                  <h2>{r().name}</h2>
                  <p>
                    {r().kind === 'metro' ? <IconMetro /> : <IconBus />}
                    {r().kind === 'metro' ? '轨道交通' : r().tier === 1 ? '骨干公交线' : r().tier === 2 ? '干线公交线' : '支线微循环'}
                    {r().planned && <em class="plan-tag">规划线路</em>}
                  </p>
                </div>
              </header>

              <div class="stat-grid">
                <div class="stat"><b>{r().stationIds.length}</b><span>沿线站点</span></div>
                <div class="stat"><b>{(r().lengthM / 1000).toFixed(1)}</b><span>里程 km</span></div>
                <div class="stat"><b>{r().districtIds.length}</b><span>途经片区</span></div>
                <div class="stat"><b>{lineStations().filter((s) => s.transfer).length}</b><span>换乘站</span></div>
              </div>

              <div class="catch-control">
                <div class="block-label"><IconWalk /> 站点步行接驳圈（按口径半径显示）</div>
                <Segmented
                  options={RADII}
                  value={state.settings.walkRadiusM}
                  onChange={(v) => { actions.setSetting('walkRadiusM', v); actions.setLayer('catchment', true); }}
                  size="sm"
                />
                <p class="catch-note">蓝色虚线圆为各站 {state.settings.walkRadiusM}m 步行接驳范围，可在「图层口径」页统一设置。</p>
              </div>

              <div class="station-list-head">
                <div class="block-label">沿线站点（{filteredStations().length}）</div>
                <label class="station-search">
                  <IconSearch />
                  <input value={stationKw()} onInput={(e) => setStationKw(e.currentTarget.value)} placeholder="筛选站名" />
                </label>
              </div>
              <ul class="station-list">
                <For each={filteredStations()}>
                  {(s, i) => (
                    <li>
                      <button
                        type="button"
                        class={`station-row ${state.selection.stationId === s.id ? 'active' : ''}`}
                        onClick={() => focusStation(s)}
                      >
                        <span class="st-index">{i() + 1}</span>
                        <span class={`st-kind ${s.kind}`}>{s.kind === 'metro' ? <IconMetro /> : <IconBus />}</span>
                        <span class="st-name">
                          {s.name}
                          {s.transfer && <em class="transfer-tag">换乘</em>}
                          {s.planned && <em class="plan-tag">规划</em>}
                        </span>
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </>
          )}
        </Show>
      </aside>
    </div>
  );
}

function IconRouteBig() {
  return (
    <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="#94a3b8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="6" cy="6" r="2.4" /><circle cx="18" cy="18" r="2.4" />
      <path d="M8.4 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.6" />
    </svg>
  );
}
