import { createSignal } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { useCityData } from '../data/context';
import { state, actions } from '../state/store';
import MapView from '../map/MapView';
import LineList from '../components/LineList';
import Legend from '../components/Legend';
import { getMapApi } from '../map/registry';
import { IconRoute, IconCompare } from '../components/icons';

function zoomHint(z: number): string {
  if (z < 10.8) return '全市视图 · 仅骨干线路与换乘枢纽';
  if (z < 12) return '骨干网 + 换乘枢纽，干线开始露出';
  if (z < 13.6) return '干线与主要站点逐步展开';
  if (z < 14.6) return '普通站点与支线进入视野';
  return '片区尺度 · 全部站点与层级标注';
}

export default function OverviewPage() {
  const data = useCityData();
  const nav = useNavigate();
  const [zoom, setZoom] = createSignal(10.2);
  const selected = () => (state.selection.lineId ? data.routeById.get(state.selection.lineId) ?? null : null);

  return (
    <div class="page page-map">
      <MapView variant="overview" data={data} onZoomChange={setZoom} />

      {/* 左上：总览面板 */}
      <aside class="float-panel float-left overview-panel">
        <header class="float-head">
          <div>
            <h2>全市线网总览</h2>
            <p>几万站点 · 上千线路 · 按道路等级与走向铺开</p>
          </div>
        </header>
        <div class="float-body">
          <Legend />
          <div class="panel-divider" />
          <LineList data={data} />
        </div>
        <footer class="float-foot">
          <button
            class="btn btn-primary block"
            disabled={!selected()}
            onClick={() => nav('/district')}
          >
            <IconRoute />
            {selected() ? `带「${selected()!.name}」进入片区细看` : '先选择一条线路'}
          </button>
          <button class="btn btn-ghost block" onClick={() => nav('/compare')}>
            <IconCompare /> 进入双片区对比
          </button>
        </footer>
      </aside>

      {/* 顶部缩放/层级提示 */}
      <div class="zoom-pill">
        <span class="zoom-num">z{zoom().toFixed(1)}</span>
        <span class="zoom-hint">{zoomHint(zoom())}</span>
      </div>

      {/* 底部中：选中线路卡片 */}
      {selected() && (
        <div class="line-card">
          <span class="line-card-bar" style={{ background: selected()!.color }} />
          <div class="line-card-main">
            <div class="line-card-title">
              <b>{selected()!.name}</b>
              <span class="tag">{selected()!.kind === 'metro' ? '地铁' : selected()!.tier === 1 ? '骨干公交' : selected()!.tier === 2 ? '干线公交' : '支线'}</span>
              {selected()!.planned && <span class="tag tag-plan">规划</span>}
            </div>
            <div class="line-card-meta">
              {selected()!.stationIds.length} 站 · {(selected()!.lengthM / 1000).toFixed(1)} km · 途经 {selected()!.districtIds.length} 个片区
            </div>
          </div>
          <div class="line-card-actions">
            <button class="btn btn-sm" onClick={() => getMapApi('overview')?.focusLine(selected()!, 90)}>定位</button>
            <button class="btn btn-sm btn-primary" onClick={() => nav('/district')}>片区细看 →</button>
          </div>
        </div>
      )}
    </div>
  );
}
