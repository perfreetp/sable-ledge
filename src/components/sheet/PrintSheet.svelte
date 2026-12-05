<script lang="ts">
  import { docState } from '../../lib/state/index.svelte';
  import { buildLegendItems, buildTitleBlockData } from '../../lib/sheet/layout';
  import type { ViewEngine } from '../../lib/paper/view-engine';

  interface Props {
    engines: { plan: ViewEngine | null; elevation: ViewEngine | null };
  }
  let { engines }: Props = $props();

  const svg = (which: 'plan' | 'elevation') =>
    engines[which]?.scope.project?.exportSVG({ asString: true, precision: 3, matchShapes: true }) ?? '';
  const tb = $derived(buildTitleBlockData({
    drawingName: `${docState.equipment.model ?? '器械'} 尺寸与调节范围说明图`,
    manufacturer: docState.equipment.manufacturer,
    model: docState.equipment.model,
    standard: 'GB/T 10000-1988',
  }));
  const legend = buildLegendItems();
</script>

<div class="print-sheet">
  <div class="print-frame">
    <div style="display:flex;justify-content:space-between;align-items:baseline">
      <h2 style="margin:0;font-size:6mm">{tb.drawingName}</h2>
      <span style="font-size:3.5mm">比例 {tb.scaleText} · 单位 {tb.unit}</span>
    </div>
    <div class="print-views">
      <div class="print-view">
        <h3>俯视平面图（占地 · 安全区 · 动线）</h3>
        <div class="svg-wrap">{@html svg('plan')}</div>
      </div>
      <div class="print-view">
        <h3>侧立面图（孔位 · 第3–7档挂钩高度 · 人因包络）</h3>
        <div class="svg-wrap">{@html svg('elevation')}</div>
      </div>
    </div>
    <div>
      <div class="print-legend">
        {#each legend as item (item.label)}
          <span>{item.label}</span>
        {/each}
      </div>
      <table class="title-block">
        <tbody>
        <tr>
          <td>图名</td><td>{tb.drawingName}</td>
          <td>型号</td><td>{tb.model}</td>
          <td>比例</td><td>{tb.scaleText}</td>
        </tr>
        <tr>
          <td>厂商</td><td>{tb.manufacturer}</td>
          <td>日期</td><td>{tb.date}</td>
          <td>单位</td><td>{tb.unit}</td>
        </tr>
        <tr>
          <td>设计</td><td>{tb.designer || '—'}</td>
          <td>审核</td><td>{tb.reviewer || '—'}</td>
          <td>标准</td><td>{tb.standard}（ROM 为工程参考，示意不作认证）</td>
        </tr>
        </tbody>
      </table>
    </div>
  </div>
</div>
