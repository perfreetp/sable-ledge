<script lang="ts">
  import ChartView from './components/ChartView.svelte';
  import LeftPanel from './components/LeftPanel.svelte';
  import RightPanel from './components/RightPanel.svelte';
  import ViolationPanel from './components/ViolationPanel.svelte';
  import { state } from './lib/state.svelte';

  // 首屏全景
  $effect(() => {
    state.focusAll();
  });
</script>

<div class="app-shell">
  <header class="topbar">
    <div class="brand">
      <span class="brand-mark">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 20c4-1 5-6 8-9s5-4 10-5" />
          <path d="M3 20l3-1" />
          <path d="M21 6l-1 3" />
          <path d="M7 14l3 3" />
          <path d="M12 9l3 3" />
        </svg>
      </span>
      <div>
        <h1>赛道防护网分段排布系统</h1>
        <div class="sub">Track Safety Net Layout · Svelte 5 + ECharts</div>
      </div>
    </div>

    <div class="top-stats">
      <span class="chip"><span class="dot"></span>网段 <b>{state.segmentCount.toLocaleString()}</b></span>
      <span class="chip optional">立柱 <b>{state.postCount.toLocaleString()}</b></span>
      <span class="chip alert optional">净空告警 <b>{state.violationCount}</b></span>
    </div>

    <div class="top-actions">
      <button class="ghost" onclick={() => state.resetLayout()} title="按规则重新生成">
        ↻ 重置排布
      </button>
      <button class="ghost" onclick={() => state.exportJSON()}>导出 JSON</button>
      <button class="primary" onclick={() => state.exportCSV()}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px;margin-right:5px">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        导出施工放样 CSV
      </button>
    </div>
  </header>

  <LeftPanel />
  <ChartView />
  <RightPanel />
  <ViolationPanel />

  {#if state.toast}
    <div class="toast {state.toast.kind}" role="status">
      <span class="t-icon">{state.toast.kind === 'ok' ? '✓' : '!'}</span>
      <span>{state.toast.text}</span>
    </div>
  {/if}
</div>
