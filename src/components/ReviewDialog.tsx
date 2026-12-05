import { createSignal, createEffect, onCleanup, For, Show } from 'solid-js';
import { reviewOpen, closeReview } from '../state/ui';
import { actions, state } from '../state/store';
import { copyReviewLink, exportStateJson, exportMapPng, exportReviewReport } from '../review/report';
import type { CityData, LayerKey } from '../data/types';
import { IconClose, IconCopy, IconDownload, IconImage, IconReport, IconShare } from './icons';

const LAYER_META: { key: LayerKey; name: string }[] = [
  { key: 'bus', name: '公交线网' },
  { key: 'metro', name: '地铁线网' },
  { key: 'catchment', name: '步行接驳圈' },
  { key: 'population', name: '人口底图' },
  { key: 'roads', name: '道路底图' },
  { key: 'labels', name: '地图标注' },
];

const PNG_TARGETS: { variant: 'overview' | 'detail' | 'settings' | 'compareA' | 'compareB'; label: string }[] = [
  { variant: 'overview', label: '总览图' },
  { variant: 'detail', label: '片区细看图' },
  { variant: 'settings', label: '口径预览图' },
  { variant: 'compareA', label: '对比图 A' },
  { variant: 'compareB', label: '对比图 B' },
];

export default function ReviewDialog(props: { data: CityData }) {
  const [link, setLink] = createSignal('');

  createEffect(() => {
    if (reviewOpen()) setLink(actions.reviewLink());
  });

  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeReview(); };
  createEffect(() => {
    if (reviewOpen()) {
      window.addEventListener('keydown', onKey);
      onCleanup(() => window.removeEventListener('keydown', onKey));
    }
  });

  const line = () => state.selection.lineId ? props.data.routeById.get(state.selection.lineId) ?? null : null;

  return (
    <Show when={reviewOpen()}>
      <div class="modal-backdrop" onClick={closeReview}>
        <div class="modal review-modal" role="dialog" aria-modal="true" aria-label="评审交付" onClick={(e) => e.stopPropagation()}>
          <header class="modal-head">
            <div>
              <h2><IconShare /> 评审交付 · 方案比选</h2>
              <p>把当前视图、图层开关与口径状态打包给评审方，链接打开即复现。</p>
            </div>
            <button class="icon-btn" onClick={closeReview} aria-label="关闭"><IconClose /></button>
          </header>

          <div class="modal-body">
            <section class="rv-section">
              <h3>当前状态摘要</h3>
              <div class="rv-chips">
                <For each={LAYER_META}>
                  {(m) => (
                    <span class={`rv-chip ${state.layers[m.key] ? 'on' : 'off'}`}>
                      <i class="rv-dot" />{m.name} · {state.layers[m.key] ? '开' : '关'}
                    </span>
                  )}
                </For>
              </div>
              <div class="rv-kv">
                <span>步行接驳半径</span><b>{state.settings.walkRadiusM} m</b>
                <span>标注密度</span><b>{{ auto: '按层级自动抽稀', sparse: '稀疏', dense: '密集' }[state.settings.labelDensity]}</b>
                <span>线网口径</span><b>{{ auto: '随缩放展开', backbone: '仅骨干', all: '全部线路' }[state.settings.networkScope]}</b>
                <span>选中线路</span><b>{line() ? line()!.name : '未选择'}</b>
                <span>对比片区</span>
                <b>{props.data.districts.find((d) => d.id === state.compare.a)?.label} ↔ {props.data.districts.find((d) => d.id === state.compare.b)?.label}</b>
              </div>
            </section>

            <section class="rv-section">
              <h3>交付方式</h3>
              <div class="rv-actions">
                <button class="btn btn-primary" onClick={copyReviewLink}><IconCopy /> 复制评审链接</button>
                <button class="btn" onClick={() => exportReviewReport(props.data)}><IconReport /> 导出评审报告 HTML</button>
                <button class="btn" onClick={exportStateJson}><IconDownload /> 导出状态 JSON</button>
              </div>
              <textarea class="rv-link" readonly value={link()} rows={2} onFocus={(e) => e.currentTarget.select()} />
              <p class="rv-note">链接包含完整状态（含当前相机位置），评审方在同一应用中打开 <code>#/apply?r=…</code> 即自动恢复，并可继续交互比选。</p>
            </section>

            <section class="rv-section">
              <h3>导出当前地图图片（PNG）</h3>
              <div class="rv-pngs">
                <For each={PNG_TARGETS}>
                  {(t) => (
                    <button class="btn btn-sm" onClick={() => exportMapPng(t.variant, t.label)}>
                      <IconImage /> {t.label}
                    </button>
                  )}
                </For>
              </div>
              <p class="rv-note">仅可导出当前已打开页面中的地图；在对比页可同时导出 A / B 两张图。</p>
            </section>
          </div>
        </div>
      </div>
    </Show>
  );
}
