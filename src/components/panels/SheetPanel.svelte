<script lang="ts">
  import { docState } from '../../lib/state/index.svelte';
  import { buildLegendItems, buildSheetSpec } from '../../lib/sheet/layout';
  import LineStyleSwatch from '../common/LineStyleSwatch.svelte';
  import type { LineStyleName } from '../../lib/geometry/line-styles';

  const sheet = $derived(docState.sheet);
  const legend = buildLegendItems();

  function buildSheet(format: 'A3' | 'A4', orientation: 'landscape' | 'portrait') {
    return buildSheetSpec(format, orientation);
  }
</script>

<div class="tab-body">
  <div class="section-title">图幅</div>
  <div class="row2">
    <div class="field">
      <label>纸张</label>
      <select value={sheet.format} onchange={(e) => (docState.sheet = buildSheet(e.currentTarget.value as 'A3' | 'A4', sheet.orientation))}>
        <option value="A3">A3</option>
        <option value="A4">A4</option>
      </select>
    </div>
    <div class="field">
      <label>方向</label>
      <select value={sheet.orientation} onchange={(e) => (docState.sheet = buildSheet(sheet.format, e.currentTarget.value as 'landscape' | 'portrait'))}>
        <option value="landscape">横版</option>
        <option value="portrait">竖版</option>
      </select>
    </div>
  </div>
  <p class="muted">物理尺寸 {sheet.paperSize.width}×{sheet.paperSize.height}mm，页边距 {sheet.margin}mm。打印请选择「实际大小/100%」以保证比例。</p>

  <div class="section-title">图例</div>
  {#each legend as item (item.label)}
    <div class="legend-row">
      {#if item.kind === 'line'}
        <LineStyleSwatch style={item.styleKey as LineStyleName} />
      {:else if item.kind === 'arc'}
        <span class="dot" style={`background:${item.styleKey}`}></span>
      {:else}
        <span class="corr-icon"></span>
      {/if}
      <span>{item.label}</span>
    </div>
  {/each}
</div>

<style>
  .dot {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    margin-right: 14px;
    margin-left: 6px;
  }
  .corr-icon {
    display: inline-block;
    width: 34px;
    height: 8px;
    border: 2px dashed #0d9488;
    margin-right: 8px;
  }
</style>
