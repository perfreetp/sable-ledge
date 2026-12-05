<script lang="ts">
  import PaperCanvas from '../../lib/paper/PaperCanvas.svelte';
  import type { ViewModel } from '../../lib/types/view-model';
  import type { ViewEngine } from '../../lib/paper/view-engine';

  interface Props {
    title: string;
    model: ViewModel;
    conflictCount: number;
    fitKey?: unknown;
    engineRef?: (e: ViewEngine | null) => void;
  }
  let { title, model, conflictCount, fitKey, engineRef }: Props = $props();
</script>

<div class="viewport">
  <div class="viewport-head">
    <span>{title}</span>
    <span style="display:flex;gap:10px;align-items:center">
      {#if conflictCount > 0}
        <span class="badge">{conflictCount} 处冲突</span>
      {/if}
      <span class="scale-tag">滚轮缩放 · 拖拽平移</span>
    </span>
  </div>
  <div class="viewport-body">
    <PaperCanvas {model} {fitKey} {engineRef} />
  </div>
</div>
