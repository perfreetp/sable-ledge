<script lang="ts">
  import { untrack } from 'svelte';
  import { state as app } from '../lib/state.svelte';
  import { evaluateCurve, evaluateZone, productById, ENERGY_META, type SectionReport } from '../lib/catalog';
  import { stationLabel } from '../lib/domain';

  // 列表状态点只在版本提交（套用/拖柱结束/切换）时重算，避免拖拽帧重算全部弯道
  let statuses = $state<Map<string, boolean>>(new Map());

  $effect(() => {
    const v = app.version;
    statuses = untrack(() => {
      const m = new Map<string, boolean>();
      for (const c of app.track.curves) {
        m.set(`curve:${c.id}`, evaluateCurve(app.track, app.layout, c).failCount === 0);
      }
      for (const z of app.track.zones) {
        m.set(`zone:${z.id}`, evaluateZone(app.track, app.layout, z).failCount === 0);
      }
      return m;
    });
    void v;
  });

  function isActiveCurve(id: string): boolean {
    return app.selection?.type === 'curve' && app.selection.id === id;
  }
  function isActiveZone(id: string): boolean {
    return app.selection?.type === 'zone' && app.selection.id === id;
  }

  let report: SectionReport | null = $derived(app.report);
  let seg = $derived(app.selectedSegment);

  function segSectionName(s: { curveId: string | null; s0: number }): string {
    if (s.curveId) return app.track.curves.find((c) => c.id === s.curveId)?.name ?? '弯道';
    return app.track.zones.find((z) => s.s0 >= z.s0 && s.s0 <= z.s1)?.name ?? '直道';
  }
  function segReason(constraintId: string | null): string {
    if (!constraintId) return '—';
    return app.track.constraints.find((c) => c.id === constraintId)?.reason ?? '—';
  }
</script>

<aside class="panel right">
  <section class="card" style="flex: none">
    <h2>弯道与区段 <span class="hint">点选 → 图上定位 + 逐项比对</span></h2>
    <div class="section-list">
      <div class="section-group-label">特殊区段 · 独立排布规则（功能8）</div>
      {#each app.track.zones as z (z.id)}
        <button class="section-row" class:active={isActiveZone(z.id)} onclick={() => app.selectZone(z.id)}>
          <span class="status-dot {statuses.get(`zone:${z.id}`) ? 'pass' : 'fail'}"></span>
          <span class="s-name">{z.name}</span>
          <span class="s-sub">{z.s0.toFixed(0)}–{z.s1.toFixed(0)}m</span>
        </button>
      {/each}

      <div class="section-group-label">弯道 · 外侧自动加密（{app.track.curves.length} 处）</div>
      {#each app.track.curves as c (c.id)}
        <button class="section-row" class:active={isActiveCurve(c.id)} onclick={() => app.selectCurve(c.id)}>
          <span class="status-dot {statuses.get(`curve:${c.id}`) ? 'pass' : 'fail'}"></span>
          <span class="s-name">{c.name}</span>
          <span class="s-sub">R{c.radius} · {c.angleDeg}°</span>
        </button>
      {/each}
    </div>
  </section>

  <section class="card" style="flex: 1 1 auto; min-height: 120px">
    {#if report}
      <div class="report-head">
        <div style="min-width:0">
          <div class="r-title">{report.title}</div>
          <div class="r-range">{report.rangeLabel}</div>
        </div>
        <span class="verdict {report.failCount === 0 ? 'all-pass' : 'has-fail'}">
          {report.passCount}/{report.items.length} 项合格
        </span>
      </div>

      <div class="metric-grid">
        <div class="metric">
          <div class="m-v">{report.heightMin.toFixed(1)}–{report.heightMax.toFixed(1)}</div>
          <div class="m-l">网高范围 (m)</div>
        </div>
        <div class="metric">
          <div class="m-v">{report.postCount}</div>
          <div class="m-l">立柱数（根）</div>
        </div>
        <div class="metric">
          <div class="m-v" style="color: var(--warn)">{report.energyMax}</div>
          <div class="m-l">最高吸能等级</div>
        </div>
        <div class="metric">
          <div class="m-v">{report.spacingMax.toFixed(2)}</div>
          <div class="m-l">最大柱距 (m)</div>
        </div>
        <div class="metric">
          <div class="m-v" style="color: {report.clearanceMin >= 1 ? 'var(--ok)' : 'var(--danger)'}">
            {report.clearanceMin.toFixed(2)}
          </div>
          <div class="m-l">最小净空 (m)</div>
        </div>
        <div class="metric">
          <div class="m-v">{report.segCount}</div>
          <div class="m-l">网段数（段）</div>
        </div>
      </div>

      <div class="spec-table">
        {#each report.items as item (item.key)}
          <div class="spec-row {item.pass ? '' : 'fail'}">
            <span class="spec-icon {item.pass ? 'ok' : 'no'}">{item.pass ? '✓' : '✕'}</span>
            <span class="spec-label">{item.label}</span>
            <span style="font-size:11px;color:{item.pass ? 'var(--ok)' : 'var(--danger)'};font-weight:700">
              {item.pass ? '符合' : '不符'}
            </span>
            <div class="spec-values">
              实际 <span class="{item.pass ? 'actual-ok' : 'actual-bad'}">{item.actual}</span>
              ｜规范 {item.required}
              {#if item.detail}<div style="color:var(--danger);margin-top:2px">↳ {item.detail}</div>{/if}
            </div>
          </div>
        {/each}
      </div>

      <div style="margin-top:10px;display:flex;gap:8px">
        <button
          class="ghost"
          style="flex:1"
          onclick={() => {
            const r = app.sectionRange();
            if (r) app.focusSection(r.s0, r.s1, 1.5);
          }}
        >
          ⊕ 图上定位该区段
        </button>
      </div>
    {:else if seg}
      <div class="seg-detail">
        <div class="report-head">
          <div style="min-width:0">
            <div class="r-title">网段 {seg.id}</div>
            <div class="r-range">{stationLabel(seg.s0)} ~ {stationLabel(seg.s1)} · {seg.side === 'L' ? '左侧' : '右侧'} · {segSectionName(seg)}</div>
          </div>
          <span class="verdict {seg.violation ? 'has-fail' : 'all-pass'}">{seg.violation ? '净空不足' : '合格'}</span>
        </div>

        <div class="metric-grid">
          <div class="metric">
            <div class="m-v">{productById(seg.productId).height.toFixed(1)} m</div>
            <div class="m-l">网高（{productById(seg.productId).name}）</div>
          </div>
          <div class="metric">
            <div class="m-v" style="color:{ENERGY_META[productById(seg.productId).energy].color}">{productById(seg.productId).energy}</div>
            <div class="m-l">吸能等级</div>
          </div>
          <div class="metric">
            <div class="m-v">{seg.spacing.toFixed(2)} m</div>
            <div class="m-l">实际柱距（{seg.density === 4 ? '常规档' : seg.density === 2 ? '加密档' : '落地区档'}）</div>
          </div>
          <div class="metric">
            <div class="m-v" style="color: {seg.clearance >= 1 ? 'var(--ok)' : 'var(--danger)'}">{seg.clearance.toFixed(2)} m</div>
            <div class="m-l">侧向净空（规范 ≥1.00m）</div>
          </div>
          <div class="metric">
            <div class="m-v">{seg.baseElev.toFixed(2)}</div>
            <div class="m-l">网底标高 (m)</div>
          </div>
          <div class="metric">
            <div class="m-v">{seg.topElev.toFixed(2)}</div>
            <div class="m-l">网顶标高 (m)</div>
          </div>
        </div>

        <div class="spec-table">
          <div class="spec-row {seg.clearance >= 1 ? '' : 'fail'}">
            <span class="spec-icon {seg.clearance >= 1 ? 'ok' : 'no'}">{seg.clearance >= 1 ? '✓' : '✕'}</span>
            <span class="spec-label">侧向净空</span>
            <span style="font-size:11px;color:{seg.clearance >= 1 ? 'var(--ok)' : 'var(--danger)'};font-weight:700">
              {seg.clearance >= 1 ? '符合' : '不符'}
            </span>
            <div class="spec-values">
              实际 <span class="{seg.clearance >= 1 ? 'actual-ok' : 'actual-bad'}">{seg.clearance.toFixed(2)} m</span>
              ｜规范 ≥ 1.00 m
              {#if seg.constraintId}<div style="color:var(--danger);margin-top:2px">↳ {segReason(seg.constraintId)}</div>{/if}
            </div>
          </div>
        </div>

        <div style="margin-top:10px;display:flex;gap:8px">
          <button class="ghost" style="flex:1" onclick={() => app.focusSegment(seg)}>⊕ 图上定位该网段</button>
        </div>
      </div>
    {:else}
      <div class="empty-hint">
        点击图上的<b style="color:#fde68a">弯道标记</b>或左侧列表中的弯道 / 区段，<br />
        这里会逐项列出网高、立柱数、吸能等级、柱距、净空与规范值的比对结果。<br /><br />
        也可以直接点击图上的任意网段，或点击下方净空告警表的任意一行。
      </div>
    {/if}
  </section>
</aside>
