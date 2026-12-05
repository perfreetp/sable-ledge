<script lang="ts">
  import { docState } from '../../lib/state/index.svelte';
  import { conflictStore } from '../../lib/state/conflicts.store.svelte';
  import LineStyleSwatch from '../common/LineStyleSwatch.svelte';
  import type { Conflict } from '../../lib/types/conflicts';

  const eq = $derived(docState.equipment);
  const conflicts = $derived(conflictStore.conflicts);
  const conflictLevelIds = $derived(new Set((conflicts as Conflict[]).map((c) => c.levelId).filter(Boolean)));
</script>

<div class="tab-body">
  <p class="muted">每档标注极限挂钩高度、承重与适用身高段；第 3–7 档在侧立面生成右侧垂直尺寸链。</p>
  <table class="levels">
    <thead>
      <tr><th>档</th><th>线型</th><th>挂钩高</th><th>承重</th><th>适用身高段</th></tr>
    </thead>
    <tbody>
      {#each eq.levels as lv (lv.id)}
        <tr class={conflictLevelIds.has(lv.id) ? 'conflict' : ''}>
          <td>第{lv.index}档</td>
          <td><LineStyleSwatch style={lv.lineStyle} length={28} /></td>
          <td>{lv.hookHeight}mm</td>
          <td>{lv.loadCapacity}kg</td>
          <td>{Math.round(lv.applicableHeightBand.from / 10)}–{Math.round(lv.applicableHeightBand.to / 10)}cm</td>
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="section-title">重点档位（深蹲挂钩）</div>
  <p class="muted">第 3 档至第 7 档挂钩高度：{eq.levels.filter((l) => l.index >= 3 && l.index <= 7).map((l) => `${l.hookHeight}mm`).join('、')}</p>
</div>
