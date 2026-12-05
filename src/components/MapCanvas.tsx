// 地图画布容器：挂载 Pixi 控制器，并把 Solid store 变化桥接为控制器命令

import { onMount, onCleanup, createEffect, createSignal } from 'solid-js';
import { controller } from '../map/controller';
import { ui } from '../store';
import DetailPopover from './DetailPopover';
import StoryCard from './StoryCard';
import ScaleBar from './ScaleBar';

export default function MapCanvas() {
  let hostRef: HTMLDivElement | undefined;
  let labelsRef: HTMLDivElement | undefined;
  const [popupPos, setPopupPos] = createSignal<{ x: number; y: number } | null>(null);

  onMount(async () => {
    controller.popupCb = (p) => setPopupPos(p);
    if (hostRef && labelsRef) await controller.init(hostRef, labelsRef);
    const demo = new URLSearchParams(window.location.search).get('demo');
    if (demo) controller.runDemo(demo);
  });

  onCleanup(() => {
    controller.popupCb = null;
    controller.destroy();
  });

  // 断点变化 -> rAF 合并重算分级与叠加
  createEffect(() => {
    const ready = ui.ready;
    const b = ui.breaks;
    if (ready) controller.scheduleRecompute();
    void b;
  });

  // 水位情景变化 -> 重算水深 / 淹没范围 / 等级边界
  createEffect(() => {
    const ready = ui.ready;
    const s = ui.scenario;
    if (ready) controller.applyScenarioAndRecompute(s);
  });

  // 图层开关 -> 可见性
  createEffect(() => {
    const ready = ui.ready;
    const L = ui.layers;
    void L.terrain;
    void L.depth;
    void L.velocity;
    void L.substrate;
    void L.suitability;
    void L.patches;
    void L.grid;
    if (ready) controller.applyLayers();
  });

  return (
    <main class="map-shell">
      <div class="map-host" ref={hostRef} />
      <div class="map-labels" ref={labelsRef} />
      <ScaleBar />
      <DetailPopover pos={popupPos()} />
      <StoryCard />
      <div class="map-tip">
        <span class="tip-key">左键拖拽</span>平移 · <span class="tip-key">滚轮</span>缩放 · <span class="tip-key">点击网格</span>查看明细
      </div>
      {!ui.ready && (
        <div class="map-loading">
          <span class="spinner" />
          正在插值多波束测点（KD 树 IDW）并构建 22,400 网格…
        </div>
      )}
      {ui.loadError && <div class="map-error">{ui.loadError}</div>}
    </main>
  );
}
