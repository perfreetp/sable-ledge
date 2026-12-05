import { createSignal, createMemo, createEffect, For } from 'solid-js';
import type { Station } from '../data/types';
import { useCityData } from '../data/context';
import { state, actions } from '../state/store';
import MapView from '../map/MapView';
import { Select, Segmented } from '../components/controls';
import { getMapApi, type MapApi } from '../map/registry';
import { computeDistrictMetrics, fmtNum, fmtPct } from '../data/metrics';
import { IconSwap, IconCompare } from '../components/icons';

const RADII = [
  { value: 300 as const, label: '300m' },
  { value: 500 as const, label: '500m' },
  { value: 800 as const, label: '800m' },
  { value: 1000 as const, label: '1000m' },
];

export default function ComparePage() {
  const data = useCityData();
  const [apiA, setApiA] = createSignal<MapApi | null>(null);
  const [apiB, setApiB] = createSignal<MapApi | null>(null);
  let initA = true, initB = true;

  const districtOptions = () => data.districts.map((d) => ({ value: d.id, label: d.label }));
  const distA = createMemo(() => data.districts.find((d) => d.id === state.compare.a)!);
  const distB = createMemo(() => data.districts.find((d) => d.id === state.compare.b)!);
  const mA = createMemo(() => computeDistrictMetrics(data, state.compare.a, state.settings.walkRadiusM));
  const mB = createMemo(() => computeDistrictMetrics(data, state.compare.b, state.settings.walkRadiusM));

  // 切换片区时重新取景（首次由 MapView 自行取景）
  createEffect(() => {
    const a = apiA(); const id = state.compare.a;
    if (!a) return;
    if (initA) { initA = false; return; }
    a.fitDistrict(id, 46);
  });
  createEffect(() => {
    const b = apiB(); const id = state.compare.b;
    if (!b) return;
    if (initB) { initB = false; return; }
    b.fitDistrict(id, 46);
  });

  const syncStation = (source: 'compareA' | 'compareB') => (s: Station) => {
    if (!state.settings.compareLink) return;
    const target = source === 'compareA' ? 'compareB' : 'compareA';
    const api = getMapApi(target);
    api?.focusStation(s, { fly: true, popup: true });
    api?.setCrossStation(s);
  };

  const maxDensity = createMemo(() => Math.max(mA().densityKmPerKm2, mB().densityKmPerKm2, 1));

  const rows = createMemo(() => [
    { label: '线网密度 (km/km²)', a: mA().densityKmPerKm2.toFixed(2), b: mB().densityKmPerKm2.toFixed(2),
      ba: mA().densityKmPerKm2 / maxDensity(), bb: mB().densityKmPerKm2 / maxDensity(), colorA: '#2563eb', colorB: '#d97706' },
    { label: '线网里程 (km)', a: mA().networkLengthKm.toFixed(1), b: mB().networkLengthKm.toFixed(1),
      ba: mA().networkLengthKm / Math.max(mA().networkLengthKm, mB().networkLengthKm, 1), bb: mB().networkLengthKm / Math.max(mA().networkLengthKm, mB().networkLengthKm, 1), colorA: '#2563eb', colorB: '#d97706' },
    { label: '站点总数', a: fmtNum(mA().stationCount), b: fmtNum(mB().stationCount),
      ba: mA().stationCount / Math.max(mA().stationCount, mB().stationCount, 1), bb: mB().stationCount / Math.max(mA().stationCount, mB().stationCount, 1), colorA: '#2563eb', colorB: '#d97706' },
    { label: '换乘枢纽', a: String(mA().hubCount), b: String(mB().hubCount),
      ba: mA().hubCount / Math.max(mA().hubCount, mB().hubCount, 1), bb: mB().hubCount / Math.max(mA().hubCount, mB().hubCount, 1), colorA: '#2563eb', colorB: '#d97706' },
    { label: `人口覆盖 (${state.settings.walkRadiusM}m)`, a: fmtPct(mA().popCoverageRatio), b: fmtPct(mB().popCoverageRatio),
      ba: mA().popCoverageRatio, bb: mB().popCoverageRatio, colorA: '#2563eb', colorB: '#d97706' },
    { label: `面积覆盖 (${state.settings.walkRadiusM}m)`, a: fmtPct(mA().areaCoverageRatio), b: fmtPct(mB().areaCoverageRatio),
      ba: mA().areaCoverageRatio, bb: mB().areaCoverageRatio, colorA: '#2563eb', colorB: '#d97706' },
  ]);

  return (
    <div class="page page-compare">
      <div class="compare-toolbar">
        <div class="compare-title"><IconCompare /> <b>双片区线网比选</b></div>
        <Select
          class="compare-select"
          value={state.compare.a}
          onChange={(v) => actions.setCompare(v, state.compare.b)}
          options={districtOptions()}
          label="片区 A"
        />
        <button
          class="btn icon-btn-only"
          title="交换 A / B"
          onClick={() => actions.setCompare(state.compare.b, state.compare.a)}
        ><IconSwap /></button>
        <Select
          class="compare-select"
          value={state.compare.b}
          onChange={(v) => actions.setCompare(state.compare.a, v)}
          options={districtOptions()}
          label="片区 B"
        />
        <div class="compare-radius">
          <span class="cr-label">接驳口径</span>
          <Segmented
            options={RADII}
            value={state.settings.walkRadiusM}
            onChange={(v) => actions.setSetting('walkRadiusM', v)}
            size="sm"
          />
        </div>
        <button
          type="button"
          class={`link-toggle ${state.settings.compareLink ? 'on' : ''}`}
          onClick={() => actions.setSetting('compareLink', !state.settings.compareLink)}
          title="开启后，在左图点击站点，右图同步定位"
        >
          <span class={`switch ${state.settings.compareLink ? 'on' : ''}`}><span class="switch-knob" /></span>
          点选跨图联动
        </button>
        <span class="compare-hint">在任一地图点击站点，另一张图同步飞行定位并标注</span>
      </div>

      <div class="compare-maps">
        <section class="compare-card">
          <header class="compare-card-head head-a">
            <span class="cc-badge">A</span>
            <div class="cc-titles">
              <h3>{distA().label}</h3>
              <p>密度 {mA().densityKmPerKm2.toFixed(2)} km/km² · {fmtNum(mA().stationCount)} 站 · {fmtPct(mA().popCoverageRatio)} 人口覆盖</p>
            </div>
          </header>
          <div class="compare-map-body">
            <MapView variant="compareA" data={data} onReady={setApiA} onStationClick={syncStation('compareA')} />
          </div>
        </section>

        <section class="compare-card">
          <header class="compare-card-head head-b">
            <span class="cc-badge">B</span>
            <div class="cc-titles">
              <h3>{distB().label}</h3>
              <p>密度 {mB().densityKmPerKm2.toFixed(2)} km/km² · {fmtNum(mB().stationCount)} 站 · {fmtPct(mB().popCoverageRatio)} 人口覆盖</p>
            </div>
          </header>
          <div class="compare-map-body">
            <MapView variant="compareB" data={data} onReady={setApiB} onStationClick={syncStation('compareB')} />
          </div>
        </section>
      </div>

      <section class="compare-summary">
        <div class="cs-bars">
          <For each={rows()}>
            {(r) => (
              <div class="cs-bar-row">
                <span class="cs-bar-label">{r.label}</span>
                <span class="cs-bar-pair">
                  <span class="cs-bar-line"><i style={{ width: `${r.ba * 100}%`, background: r.colorA }} /><em>{r.a}</em></span>
                  <span class="cs-bar-line"><i style={{ width: `${r.bb * 100}%`, background: r.colorB }} /><em>{r.b}</em></span>
                </span>
              </div>
            )}
          </For>
        </div>
        <div class="cs-table-wrap">
          <table class="cs-table">
            <thead>
              <tr><th>指标</th><th class="col-a">A · {distA().name}</th><th class="col-b">B · {distB().name}</th><th>领先</th></tr>
            </thead>
            <tbody>
              <For each={rows()}>
                {(r) => {
                  const va = parseFloat(r.a.replace(/[,%]/g, ''));
                  const vb = parseFloat(r.b.replace(/[,%]/g, ''));
                  const winner = Number.isNaN(va) || Number.isNaN(vb) ? '—' : va > vb ? 'A' : vb > va ? 'B' : '持平';
                  return (
                    <tr>
                      <td>{r.label}</td>
                      <td class="col-a">{r.a}</td>
                      <td class="col-b">{r.b}</td>
                      <td><span class={`winner ${winner === 'A' ? 'wa' : winner === 'B' ? 'wb' : ''}`}>{winner}</span></td>
                    </tr>
                  );
                }}
              </For>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
