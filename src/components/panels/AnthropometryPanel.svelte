<script lang="ts">
  import { docState } from '../../lib/state/index.svelte';
  import NumberField from '../common/NumberField.svelte';
  import type { Percentile } from '../../lib/types/anthropometry';

  const a = $derived(docState.anthropometry);

  function toggle(p: Percentile) {
    const cur = docState.anthropometry.percentiles as number[];
    docState.anthropometry.percentiles = (
      cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p].sort()
    ) as Percentile[];
  }
</script>

<div class="tab-body">
  <div class="section-title">目标用户身高范围</div>
  <div class="row2">
    <div class="field">
      <label>下限 (mm)</label>
      <NumberField value={a.heightRange.from} oninput={(v) => docState.setHeightRange(v, a.heightRange.to)} />
    </div>
    <div class="field">
      <label>上限 (mm)</label>
      <NumberField value={a.heightRange.to} oninput={(v) => docState.setHeightRange(a.heightRange.from, v)} />
    </div>
  </div>
  <div class="field">
    <label>分段步长 (mm)</label>
    <NumberField value={a.heightSteps} oninput={(v) => (a.heightSteps = v)} />
  </div>

  <div class="field">
    <label>性别分组（GB/T 10000-1988）</label>
    <select value={a.sex} oninput={(e) => (a.sex = e.currentTarget.value as 'male' | 'female' | 'mixed')}>
      <option value="male">男性</option>
      <option value="female">女性</option>
      <option value="mixed">混合（按男性保守包络）</option>
    </select>
  </div>

  <div class="field">
    <label>百分位</label>
    <div class="row2" style="gap:4px">
      {#each ([1, 5, 50, 95, 99] as Percentile[]) as p (p)}
        <label class="check"><input type="checkbox" checked={a.percentiles.includes(p)} onchange={() => toggle(p)} />P{p}</label>
      {/each}
    </div>
  </div>

  <div class="section-title">图层开关</div>
  <label class="check"><input type="checkbox" checked={docState.showEnvelope} onchange={(e) => (docState.showEnvelope = e.currentTarget.checked)} /> 显示人体工学包络弧线</label>
  <label class="check" style="margin-top:6px"><input type="checkbox" checked={docState.showCorridors} onchange={(e) => (docState.showCorridors = e.currentTarget.checked)} /> 显示场地动线虚线带</label>

  <p class="muted" style="margin-top:14px">
    静态肢段来源 GB/T 10000-1988；关节活动度（ROM）为工程参考值，可在数据层覆写，结果供示意不作安全认证。
  </p>
</div>

<style>
  .check {
    font-size: 13px;
    display: flex;
    align-items: center;
    gap: 6px;
  }
</style>
