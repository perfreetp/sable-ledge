<script lang="ts">
  import { onDestroy } from 'svelte';
  import { ChartController } from '../lib/chart';
  import { state } from '../lib/state.svelte';
  import { ENERGY_META, ENERGY_ORDER } from '../lib/catalog';

  let wrap: HTMLDivElement | null = null;
  let overlay: HTMLCanvasElement | null = null;
  let controller: ChartController | null = null;

  // 任一影响图表内容的状态变化 → 合并到下一帧重绘
  $effect(() => {
    if (!controller && wrap && overlay) {
      controller = new ChartController(wrap, overlay);
      // 调试 / 自动化验证句柄
      (window as unknown as { __chart?: ChartController }).__chart = controller;
      (window as unknown as { __state?: typeof state }).__state = state;
    }
    // 显式依赖
    void state.version;
    void state.preset;
    void state.selection;
    void state.highlightSegId;
    void state.showBuffer;
    void state.bufferWidth;
    void state.showPosts;
    void state.showLabels;
    void state.showCenterline;
    controller?.scheduleRender();
  });

  // 定位飞行请求
  $effect(() => {
    const f = state.focus;
    if (f && controller) controller.focusOn(f);
  });

  onDestroy(() => {
    controller?.destroy();
    controller = null;
    delete (window as unknown as { __chart?: ChartController }).__chart;
  });

  const legendItems = ENERGY_ORDER.map((e) => ({ id: e, ...ENERGY_META[e] }));
</script>

<div class="chart-area">
  <div class="chart-wrap">
    <div class="chart-host" bind:this={wrap}></div>
    <canvas class="drag-overlay" bind:this={overlay}></canvas>
  </div>

  <!-- 图例 -->
  <div class="chart-overlay legend-card">
    <div class="lg-title">防护网网段图例</div>
    <div class="legend-grid">
      {#each legendItems as item (item.id)}
        <span class="legend-line" style="border-color: {item.color}; color: {item.color}"></span>
        <span>{item.label}</span>
      {/each}
      <span class="legend-line thick" style="border-color: #cbd8ee"></span>
      <span>加密立柱段（4m→2m / 落地区1m，加粗）</span>
      <span class="legend-line thick" style="border-color: #ff4048"></span>
      <span>净空不足告警网段</span>
      <span class="legend-swatch" style="background: rgba(56,189,248,0.25); border: 1px dashed rgba(56,189,248,0.7)"></span>
      <span>落地区缓冲带（半透明）</span>
      <span class="legend-swatch" style="background: #fbbf24; border-radius: 50%"></span>
      <span>弯道标记（点击查看规范比对）</span>
    </div>
  </div>

  {#if state.draggingPostId}
    <div class="drag-badge">正在拖动立柱 {state.draggingPostId} —— 相邻网段实时重排</div>
  {/if}

  <!-- 缩放控制 -->
  <div class="chart-overlay chart-controls">
    <button title="放大" onclick={() => controller?.zoomButton(1.35)}>＋</button>
    <button title="缩小" onclick={() => controller?.zoomButton(1 / 1.35)}>－</button>
    <button title="全景复位" onclick={() => controller?.fitAll()}>
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M3 9V5a2 2 0 0 1 2-2h4" />
        <path d="M21 9V5a2 2 0 0 0-2-2h-4" />
        <path d="M3 15v4a2 2 0 0 0 2 2h4" />
        <path d="M21 15v4a2 2 0 0 1-2 2h-4" />
      </svg>
    </button>
  </div>

  <!-- 操作提示 -->
  <div class="chart-overlay hint-bar">
    <span><b>滚轮</b> 缩放</span>
    <span><b>空白拖拽</b> 平移</span>
    <span><b>拖动白色立柱</b> 改间距</span>
    <span><b>点弯道/网段</b> 看比对</span>
    {#if state.dragInfo}
      <span style="color:#fde68a">{state.dragInfo}</span>
    {/if}
  </div>
</div>
