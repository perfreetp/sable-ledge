import type { CityData } from '../data/types';
import { useCityData } from '../data/context';
import { state, actions } from '../state/store';
import { showToast } from '../state/ui';
import MapView from '../map/MapView';
import { Toggle, Segmented, Panel } from '../components/controls';
import {
  IconBus, IconMetro, IconWalk, IconPopulation, IconRoad, IconLabel,
  IconReset, IconCopy,
} from '../components/icons';
import { copyReviewLink } from '../review/report';

export default function LayersPage() {
  const data = useCityData();
  return (
    <div class="page page-layers">
      <div class="layers-controls">
        <Panel title="图层开关" subtitle="切换即时反映到右侧预览与各页面地图">
          <div class="toggle-list">
            <Toggle
              label="公交线网" hint="1200+ 条公交线与全部公交站点"
              accent="#2563eb" icon={<IconBus />}
              checked={state.layers.bus}
              onChange={(v) => actions.setLayer('bus', v)}
            />
            <Toggle
              label="地铁线网" hint="10 条运营地铁、车站与换乘枢纽"
              accent="#e4393c" icon={<IconMetro />}
              checked={state.layers.metro}
              onChange={(v) => actions.setLayer('metro', v)}
            />
            <Toggle
              label="步行接驳圈" hint="选中线路各站的步行接驳范围"
              accent="#0d9488" icon={<IconWalk />}
              checked={state.layers.catchment}
              onChange={(v) => actions.setLayer('catchment', v)}
            />
            <Toggle
              label="人口底图" hint="人口密度格网，支撑覆盖口径判断"
              accent="#7c3aed" icon={<IconPopulation />}
              checked={state.layers.population}
              onChange={(v) => actions.setLayer('population', v)}
            />
            <Toggle
              label="道路底图" hint="快速路 / 主干 / 次干 / 支路等级配色"
              accent="#b45309" icon={<IconRoad />}
              checked={state.layers.roads}
              onChange={(v) => actions.setLayer('roads', v)}
            />
            <Toggle
              label="地图标注" hint="站点名 / 线路名 / 片区名，层级抽稀 + 碰撞避让"
              accent="#334155" icon={<IconLabel />}
              checked={state.layers.labels}
              onChange={(v) => actions.setLayer('labels', v)}
            />
          </div>
        </Panel>

        <Panel title="口径设置" subtitle="影响抽稀阈值、接驳统计与对比覆盖计算">
          <div class="setting-block">
            <div class="setting-label">步行接驳半径</div>
            <Segmented
              options={[
                { value: 300 as const, label: '300m' },
                { value: 500 as const, label: '500m' },
                { value: 800 as const, label: '800m' },
                { value: 1000 as const, label: '1000m' },
              ]}
              value={state.settings.walkRadiusM}
              onChange={(v) => actions.setSetting('walkRadiusM', v)}
            />
          </div>

          <div class="setting-block">
            <div class="setting-label">站点标注密度</div>
            <Segmented
              options={[
                { value: 'auto' as const, label: '自动抽稀', title: '按缩放层级三级露出 + 碰撞避让' },
                { value: 'sparse' as const, label: '稀疏' },
                { value: 'dense' as const, label: '密集' },
              ]}
              value={state.settings.labelDensity}
              onChange={(v) => actions.setSetting('labelDensity', v)}
            />
            <p class="setting-hint">密集处标注自动让位；旋转 / 缩放时由 MapLibre 碰撞索引统一避让，不会错位。</p>
          </div>

          <div class="setting-block">
            <div class="setting-label">线网显示口径</div>
            <Segmented
              options={[
                { value: 'auto' as const, label: '随缩放展开' },
                { value: 'backbone' as const, label: '仅骨干' },
                { value: 'all' as const, label: '全部线路' },
              ]}
              value={state.settings.networkScope}
              onChange={(v) => actions.setSetting('networkScope', v)}
            />
            <p class="setting-hint">“随缩放展开”：全市只留骨干线路与换乘枢纽，放大到片区逐步露出干线、支线与普通站。</p>
          </div>

          <div class="toggle-list">
            <Toggle
              label="显示规划地铁" hint="11 / 12 号线（虚线，默认隐藏）"
              accent="#94a3b8" icon={<IconMetro />}
              checked={state.settings.showPlannedMetro}
              onChange={(v) => actions.setSetting('showPlannedMetro', v)}
            />
            <Toggle
              label="对比页点选联动" hint="左图点站点，右图同步定位"
              accent="#d97706" icon={<IconCompare2 />}
              checked={state.settings.compareLink}
              onChange={(v) => actions.setSetting('compareLink', v)}
            />
          </div>
        </Panel>

        <Panel title="状态与交付">
          <p class="setting-hint storage-note">
            所有开关、口径、选中线路与对比片区自动保存在本机浏览器；
            切换到其他页面再回来，状态保持不变。也可生成评审链接交给评审方复现。
          </p>
          <div class="btn-row">
            <button class="btn" onClick={() => { actions.resetAll(); showToast('已恢复默认图层与口径'); }}>
              <IconReset /> 恢复默认
            </button>
            <button class="btn btn-primary" onClick={copyReviewLink}>
              <IconCopy /> 复制评审链接
            </button>
          </div>
        </Panel>
      </div>

      <div class="layers-preview">
        <MapView variant="settings" data={data} />
        <div class="preview-badge">实时预览 · 与四个页面共享同一套状态</div>
      </div>
    </div>
  );
}

function IconCompare2() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="4" width="7" height="16" rx="1.5" /><rect x="14" y="4" width="7" height="16" rx="1.5" /><path d="M10 12h4" />
    </svg>
  );
}
