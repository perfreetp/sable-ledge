<script lang="ts">
  import { docState } from '../../lib/state/index.svelte';
  import { importEquipmentJson } from '../../lib/validation/import-json';
  import type { ViewEngine } from '../../lib/paper/view-engine';

  interface Props {
    engines: { plan: ViewEngine | null; elevation: ViewEngine | null };
    onFit: () => void;
    issues: { ok: boolean; messages: string[] };
  }
  let { engines, onFit, issues }: Props = $props();
  let fileInput: HTMLInputElement;

  function pickFile() {
    fileInput.click();
  }

  function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = importEquipmentJson(String(reader.result));
      if (result.ok && result.document) docState.replaceDocument(result.document);
      else issues.messages = result.issues;
      issues.ok = result.ok;
    };
    reader.readAsText(file);
    input.value = '';
  }

  function download(filename: string, content: string, type: string) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportSVG(which: 'plan' | 'elevation') {
    const engine = engines[which];
    if (!engine) return;
    const svg = engine.scope.project!.exportSVG({ asString: true, precision: 3, matchShapes: true }) as unknown as string;
    download(`深蹲架-${which === 'plan' ? '俯视平面' : '侧立面'}.svg`, svg, 'image/svg+xml');
  }

  function zoom(factor: number) {
    engines.plan?.zoomAt(factor, { x: 100, y: 100 });
    engines.elevation?.zoomAt(factor, { x: 100, y: 100 });
  }
</script>

<div class="tools">
  <button class="btn" onclick={pickFile}>导入 JSON</button>
  <input bind:this={fileInput} type="file" accept="application/json,.json" hidden onchange={onFile} />
  <button class="btn" onclick={() => exportSVG('plan')}>导出俯视 SVG</button>
  <button class="btn" onclick={() => exportSVG('elevation')}>导出侧立面 SVG</button>
  <button class="btn primary" onclick={() => window.print()}>打印 / PDF</button>
  <span class="sep"></span>
  <button class="btn" onclick={() => zoom(1 / 1.2)}>－</button>
  <button class="btn" onclick={() => zoom(1.2)}>＋</button>
  <button class="btn" onclick={onFit}>适应</button>
</div>

<style>
  .tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .sep {
    width: 1px;
    height: 22px;
    background: #334155;
    margin: 0 4px;
  }
</style>
