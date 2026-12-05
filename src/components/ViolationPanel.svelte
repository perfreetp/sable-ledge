<script lang="ts">
  import { state } from '../lib/state.svelte';
  import { stationLabel } from '../lib/domain';

  // 告警列表按桩号排序（state.violations 已排序）
  let list = $derived(state.violations);

  function sectionName(segId: string, curveId: string | null, s0: number): string {
    if (curveId) {
      return state.track.curves.find((c) => c.id === curveId)?.name ?? '弯道';
    }
    return state.track.zones.find((z) => s0 >= z.s0 && s0 <= z.s1)?.name ?? '直道';
  }

  function reasonOf(constraintId: string | null): string {
    if (!constraintId) return '—';
    return state.track.constraints.find((c) => c.id === constraintId)?.reason ?? '—';
  }
</script>

<section class="bottom-panel">
  <div class="bottom-head">
    <h2>
      <span style="color:var(--danger)">⚠</span>
      净空不足网段 · 按桩号排序
      <span class="count-badge">{list.length}</span>
    </h2>
    <span class="spacer"></span>
    <span class="note">点击任意行 → 图上定位并高亮（琥珀色脉冲）｜规范最小侧向净空 1.00m</span>
  </div>
  <div class="table-scroll">
    {#if list.length === 0}
      <table class="alert-table">
        <tbody>
          <tr>
            <td class="empty-row">✓ 全部网段侧向净空满足规范要求，无告警</td>
          </tr>
        </tbody>
      </table>
    {:else}
      <table class="alert-table">
        <thead>
          <tr>
            <th style="width:52px">序号</th>
            <th>桩号区间</th>
            <th style="width:64px">侧别</th>
            <th>所属区段</th>
            <th style="width:96px">实测净空</th>
            <th style="width:90px">规范值</th>
            <th>受限原因</th>
            <th style="width:92px">操作</th>
          </tr>
        </thead>
        <tbody>
          {#each list as g, i (g.id)}
            <tr
              class:active={state.highlightSegId === g.id}
              onclick={() => state.locateViolation(g)}
              title="点击在图上定位"
            >
              <td class="mono">{i + 1}</td>
              <td class="mono">{stationLabel(g.s0)} – {stationLabel(g.s1)}</td>
              <td>{g.side === 'L' ? '左侧' : '右侧'}</td>
              <td>{sectionName(g.id, g.curveId, g.s0)}</td>
              <td class="cl-bad">{g.clearance.toFixed(2)} m</td>
              <td class="mono">≥ 1.00 m</td>
              <td style="white-space:normal;min-width:220px">{reasonOf(g.constraintId)}</td>
              <td>
                <button class="locate-btn" onclick={(e) => { e.stopPropagation(); state.locateViolation(g); }}>
                  ⊕ 定位
                </button>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>
</section>
