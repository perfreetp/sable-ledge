<script lang="ts">
  import { conflictStore } from '../../lib/state/conflicts.store.svelte';
  import { docState } from '../../lib/state/index.svelte';
  import { reroutePlan } from '../../lib/conflicts/reroute-policy';
  import { viewState } from '../../lib/state/index.svelte';

  const conflicts = $derived(conflictStore.conflicts);
  const focusIds = $derived(docState.equipment.levels.filter((l) => l.index >= 3 && l.index <= 7).map((l) => l.id));
  const plan = $derived(reroutePlan(conflicts, focusIds));

  function applyReroute() {
    // 把冲突档位标注强制引到侧面通道，重新派生即触发重排
    viewState.forcedSide = { ids: plan.forceSideIds, side: plan.side };
  }

  function clearReroute() {
    viewState.forcedSide = { ids: [], side: 'right' };
  }

  const sevLabel: Record<string, string> = { blocker: '阻断', warning: '警告', info: '提示' };
</script>

<div class="tab-body">
  <div class="section-title">冲突检测（{conflicts.length}）</div>
  {#if conflicts.length === 0}
    <p class="muted">未检测到包络/档位与动线重叠，器械包络未压到动线。</p>
  {/if}
  {#each conflicts as c (c.id)}
    <div class="conflict-item {c.severity}">
      <div><span class="sev">{sevLabel[c.severity]}</span> · 净距 {c.clearance}mm</div>
      <div style="margin-top:4px">{c.message}</div>
    </div>
  {/each}

  {#if plan.forceSideIds.length > 0}
    <div class="section-title">避让重排</div>
    <p class="muted">检测到侵入，相关档位标注将引到{plan.side === 'right' ? '右' : '左'}侧通道，避免与动线虚线和包络弧线交叉。</p>
    <button class="btn primary" onclick={applyReroute}>把标注引到侧面重排</button>
    <button class="btn" style="margin-left:8px" onclick={clearReroute}>恢复默认</button>
  {/if}

  <div class="section-title">场地动线</div>
  {#each docState.corridors as c (c.id)}
    <div class="field">
      <label>{c.id}（半宽 {c.halfWidth}mm）</label>
      <input type="range" min="100" max="500" step="10" value={c.halfWidth}
        oninput={(e) => (c.halfWidth = Number(e.currentTarget.value))} />
    </div>
  {/each}
</div>
