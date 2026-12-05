// 左侧面板：图层开关 + 适宜阈值色带编辑 + 图例 + 数据口径

import { For, Show } from 'solid-js';
import { ui, toggleLayer, type LayerKey } from '../store';
import RampEditor from './RampEditor';
import { GRADE_META, DEPTH_RAMP, VELOCITY_RAMP, TERRAIN_RAMP, rampCss } from '../core/suitability';
import { SUBSTRATE_CLASSES } from '../core/types';

const LAYER_META: Array<{ key: LayerKey; name: string; desc: string; swatch: string }> = [
  { key: 'terrain', name: '地形底图', desc: '多波束插值 · 深槽浅滩', swatch: 'linear-gradient(90deg,#08264a,#1e7aaa,#60b8cd,#e2d6a8,#688a52)' },
  { key: 'depth', name: '水深判读', desc: '当前水位情景', swatch: rampCss(DEPTH_RAMP) },
  { key: 'velocity', name: '流速判读', desc: 'm/s  hydrodynamic', swatch: rampCss(VELOCITY_RAMP) },
  { key: 'substrate', name: '底质判读', desc: '6 类沉积物', swatch: 'conic-gradient(#54483e 0 33%,#b09878 33% 66%,#e2d09a 66% 100%)' },
  { key: 'suitability', name: '适宜分级', desc: '色带合成 4 等级', swatch: `linear-gradient(90deg,${GRADE_META.map((g) => g.color).join(',')})` },
  { key: 'patches', name: '斑块叠加校核', desc: '范围 + 不适宜红框', swatch: 'linear-gradient(90deg,#ffd166,#e04436)' },
  { key: 'grid', name: '网格线', desc: '320×70 单元', swatch: 'repeating-linear-gradient(0deg,#9fd8ff 0 1px,transparent 1px 6px)' },
];

function LayerSwitch(props: { meta: (typeof LAYER_META)[number] }) {
  const on = () => ui.layers[props.meta.key];
  return (
    <button
      type="button"
      class={`layer-row ${on() ? 'on' : ''}`}
      onClick={() => toggleLayer(props.meta.key)}
      aria-pressed={on()}
    >
      <span class="layer-swatch" style={{ background: props.meta.swatch }} />
      <span class="layer-text">
        <span class="layer-name">{props.meta.name}</span>
        <span class="layer-desc">{props.meta.desc}</span>
      </span>
      <span class={`switch ${on() ? 'on' : ''}`}>
        <span class="switch-knob" />
      </span>
    </button>
  );
}

function RampLegend(props: { css: string; labels: Array<[string, string]>; title: string }) {
  return (
    <div class="legend-block">
      <div class="legend-title">{props.title}</div>
      <div class="legend-bar" style={{ background: props.css }} />
      <div class="legend-ticks">
        <For each={props.labels}>{([text, pos]) => <span style={{ left: pos }}>{text}</span>}</For>
      </div>
    </div>
  );
}

export default function LeftPanel() {
  return (
    <aside class="panel panel-left">
      <section class="panel-section">
        <h2 class="section-title">
          <span class="title-bar" />
          图层控制
        </h2>
        <div class="layer-list">
          <For each={LAYER_META}>{(m) => <LayerSwitch meta={m} />}</For>
        </div>
      </section>

      <section class="panel-section">
        <h2 class="section-title">
          <span class="title-bar accent" />
          适宜等级阈值
          <span class="title-tag">可拖拽</span>
        </h2>
        <RampEditor />
      </section>

      <section class="panel-section">
        <h2 class="section-title">
          <span class="title-bar" />
          图例
        </h2>
        <Show when={ui.layers.suitability}>
          <div class="legend-block">
            <div class="legend-title">综合适宜性得分（权重 水深0.70 / 流速0.15 / 底质0.15）</div>
            <div class="grade-legend">
              <For each={GRADE_META}>
                {(g) => (
                  <span class="grade-legend-item">
                    <i style={{ background: g.color }} />
                    {g.name}
                  </span>
                )}
              </For>
            </div>
          </div>
        </Show>
        <Show when={ui.layers.terrain}>
          <RampLegend
            title="水下地形 / 床面高程（深槽 → 浅滩 → 岸滩）"
            css={rampCss(TERRAIN_RAMP)}
            labels={[
              ['深槽', '0%'],
              ['浅滩', '72%'],
              ['岸滩', '100%'],
            ]}
          />
        </Show>
        <Show when={ui.layers.depth}>
          <RampLegend title={`水深判读（当前：${ui.scenario === 'low' ? '枯水' : ui.scenario === 'eco' ? '生态' : '高水位'}情景，m）`} css={rampCss(DEPTH_RAMP)} labels={[['0', '0%'], ['2.25', '50%'], ['≥4.5', '100%']]} />
        </Show>
        <Show when={ui.layers.velocity}>
          <RampLegend title="流速判读（m/s）" css={rampCss(VELOCITY_RAMP)} labels={[['0', '0%'], ['0.9', '50%'], ['≥1.8', '100%']]} />
        </Show>
        <Show when={ui.layers.substrate}>
          <div class="legend-block">
            <div class="legend-title">底质判读类别</div>
            <div class="substrate-legend">
              <For each={SUBSTRATE_CLASSES}>
                {(c) => (
                  <span class="grade-legend-item">
                    <i style={{ background: c.color }} />
                    {c.name}
                  </span>
                )}
              </For>
            </div>
          </div>
        </Show>
        <Show when={ui.layers.patches}>
          <div class="legend-block">
            <div class="legend-title">斑块校核符号</div>
            <div class="patch-legend">
              <span><i class="sym-patch" />斑块范围</span>
              <span><i class="sym-redfill" />不适宜区填充</span>
              <span><i class="sym-rededge" />不适宜部分红框</span>
            </div>
          </div>
        </Show>
      </section>

      <section class="panel-section panel-foot">
        <h2 class="section-title">
          <span class="title-bar" />
          数据口径
        </h2>
        <ul class="data-meta">
          <li>河段范围 1280 m × 280 m，网格 320 × 70，单元 4 m（22,400 格）</li>
          <li>多波束测点 4,577 个，KD 树 k=12 反距离加权（IDW，p=2.0）插值</li>
          <li>坐标为本地工程坐标（米）；斑块 GeoJSON 按同一坐标系导入</li>
          <li>水位情景：枯水 11.20 / 生态 12.06 / 高水位 12.85 m（水位站）</li>
        </ul>
      </section>
    </aside>
  );
}
