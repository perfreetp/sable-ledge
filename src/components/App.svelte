<script lang="ts">
  import { docState, viewState } from '../lib/state/index.svelte';
  import { conflictStore } from '../lib/state/conflicts.store.svelte';
  import { deriveViews } from '../lib/state/derived/geometry-model';
  import ViewportFrame from './canvas/ViewportFrame.svelte';
  import Toolbar from './toolbar/Toolbar.svelte';
  import PrintSheet from './sheet/PrintSheet.svelte';
  import EquipmentPanel from './panels/EquipmentPanel.svelte';
  import AnthropometryPanel from './panels/AnthropometryPanel.svelte';
  import LevelsPanel from './panels/LevelsPanel.svelte';
  import SheetPanel from './panels/SheetPanel.svelte';
  import ConflictPanel from './panels/ConflictPanel.svelte';
  import type { ViewEngine } from '../lib/paper/view-engine';

  // 派生两视口视图模型（纯函数，随 runes 状态自动重算）
  const views = $derived(
    deriveViews(docState.equipment, docState.anthropometry, docState.corridors, {
      showEnvelope: docState.showEnvelope,
      showCorridors: docState.showCorridors,
      pxPerMm: 0.5,
      forcedSide: viewState.forcedSide.ids.length ? viewState.forcedSide : undefined,
    }),
  );

  // 同步冲突到 store 供面板/高亮
  $effect(() => {
    conflictStore.set(views.conflicts);
  });

  let engines = $state<{ plan: ViewEngine | null; elevation: ViewEngine | null }>({ plan: null, elevation: null });
  let fitKey = $state(0);
  let importIssues = $state<{ ok: boolean; messages: string[] }>({ ok: true, messages: [] });

  const tabs = [
    { id: 'levels', label: '档位' },
    { id: 'equipment', label: '器械' },
    { id: 'anthropometry', label: '人因' },
    { id: 'conflict', label: '冲突' },
    { id: 'sheet', label: '图幅' },
  ] as const;

  const conflictCount = $derived(views.conflicts.length);
</script>

<div class="app-shell">
  <header class="topbar">
    <h1>器械尺寸与调节范围说明图</h1>
    <span class="spacer"></span>
    <Toolbar
      engines={engines}
      onFit={() => (fitKey += 1)}
      issues={importIssues}
    />
  </header>

  <nav class="rail">
    <button title="适应视图" onclick={() => (fitKey += 1)}>⛶</button>
    <button title="重置重排" onclick={() => (viewState.forcedSide = { ids: [], side: 'right' })}>↺</button>
  </nav>

  <main class="canvas-area">
    <ViewportFrame
      title="俯视平面图 · 占地 / 安全区 / 动线"
      model={views.plan}
      conflictCount={0}
      fitKey={fitKey}
      engineRef={(e) => (engines.plan = e)}
    />
    <ViewportFrame
      title="侧立面图 · 孔位 / 第3–7档挂钩高度 / 人因包络"
      model={views.elevation}
      {conflictCount}
      fitKey={fitKey}
      engineRef={(e) => (engines.elevation = e)}
    />
  </main>

  <aside class="panel">
    <div class="tabs">
      {#each tabs as t (t.id)}
        <button
          class={viewState.activeTab === t.id ? 'active' : ''}
          onclick={() => (viewState.activeTab = t.id)}
        >
          {t.label}
          {#if t.id === 'conflict' && conflictCount > 0}
            <span style="color:var(--danger)"> ({conflictCount})</span>
          {/if}
        </button>
      {/each}
    </div>

    {#if !importIssues.ok}
      <div class="issues" style="margin:10px">
        {#each importIssues.messages as m (m)}<div>{m}</div>{/each}
      </div>
    {/if}

    {#if viewState.activeTab === 'equipment'}
      <EquipmentPanel />
    {:else if viewState.activeTab === 'anthropometry'}
      <AnthropometryPanel />
    {:else if viewState.activeTab === 'levels'}
      <LevelsPanel />
    {:else if viewState.activeTab === 'conflict'}
      <ConflictPanel />
    {:else}
      <SheetPanel />
    {/if}
  </aside>
</div>

<PrintSheet engines={engines} />
