<script lang="ts">
  import { state } from '../lib/state.svelte';
  import { PRODUCTS, ENERGY_META } from '../lib/catalog';
  import type { PresetId } from '../lib/domain';

  const presets: { id: PresetId; name: string; desc: string }[] = [
    { id: 'standard', name: '标准赛道', desc: '约1.4km · 7弯' },
    { id: 'stress', name: '万段压测', desc: '约18km · 72弯' },
  ];

  let rangeError = '';

  function apply(): void {
    rangeError = '';
    state.applyProduct();
  }

  function toggle(key: 'showBuffer' | 'showPosts' | 'showLabels' | 'showCenterline'): void {
    state[key] = !state[key];
  }
</script>

<aside class="panel left">
  <!-- 功能1：载入赛道 -->
  <section class="card">
    <h2>赛道数据载入 <span class="hint">中心线 + 弯道半径</span></h2>
    <div class="seg-control">
      {#each presets as p (p.id)}
        <button
          class:active={state.preset === p.id}
          title={p.desc}
          onclick={() => state.switchPreset(p.id)}
        >
          {p.name}
        </button>
      {/each}
    </div>
    <div style="margin-top:9px;font-size:11.5px;color:var(--fg-dim);line-height:1.7">
      当前：<b style="color:#bae6fd">{state.track.name}</b><br />
      全长 <b style="font-family:var(--mono);color:#e0f2fe">{state.track.totalLength.toFixed(0)}m</b>
      ｜弯道 <b style="font-family:var(--mono);color:#fde68a">{state.track.curves.length}</b> 处
      ｜两侧每 4m 生成网段占位
    </div>
  </section>

  <!-- 功能2：产品目录 + 批量套用 -->
  <section class="card">
    <h2>防护网产品目录 <span class="hint">选网高 + 吸能等级</span></h2>
    <div class="product-list">
      {#each PRODUCTS as p (p.id)}
        <button
          class="product-item"
          class:active={state.productId === p.id}
          onclick={() => (state.productId = p.id)}
        >
          <span class="swatch" style="background:{p.color}; color:{p.color}"></span>
          <span class="product-meta">
            <span class="pname">{p.name}</span>
            <span class="pnote">{p.note} · 配套柱距≤{p.postSpacing}m</span>
          </span>
          <span class="energy-badge" style="color:{ENERGY_META[p.energy].color}">{p.energy}</span>
        </button>
      {/each}
    </div>

    <div style="margin-top:12px">
      <div style="font-size:11.5px;color:var(--fg-dim);margin-bottom:4px;letter-spacing:1px">批量套用范围</div>
      <label class="radio-row">
        <input type="radio" name="scope" checked={state.applyScope === 'all'} onchange={() => (state.applyScope = 'all')} />
        整条赛道两侧全部网段
      </label>
      <label class="radio-row">
        <input type="radio" name="scope" checked={state.applyScope === 'section'} onchange={() => (state.applyScope = 'section')} />
        当前选中弯道 / 区段
        {#if state.sectionRange()}
          <span style="color:#fde68a;font-family:var(--mono);font-size:11px">（{state.sectionRange()?.label}）</span>
        {/if}
      </label>
      <label class="radio-row">
        <input type="radio" name="scope" checked={state.applyScope === 'range'} onchange={() => (state.applyScope = 'range')} />
        自定义桩号区间
      </label>
      {#if state.applyScope === 'range'}
        <div class="range-inputs">
          <input type="text" bind:value={state.rangeFrom} placeholder="K0+000" />
          <span>~</span>
          <input type="text" bind:value={state.rangeTo} placeholder="K0+200" />
        </div>
        {#if rangeError}<div style="color:var(--danger);font-size:11px;margin-top:5px">{rangeError}</div>{/if}
      {/if}
      <button class="primary apply-btn" onclick={apply}>
        批量套用「{state.currentProduct.name}」
      </button>
      <div style="font-size:10.5px;color:var(--fg-faint);margin-top:6px;line-height:1.6">
        套用后网段颜色按吸能等级映射；净空不足网段仍以红色告警覆盖。
      </div>
    </div>
  </section>

  <!-- 功能5/3：图层与加密参数 -->
  <section class="card">
    <h2>图层与排布规则</h2>
    <div class="toggle-row">
      <span>落地区缓冲带（半透明覆盖）</span>
      <button class="switch {state.showBuffer ? 'on' : ''}" aria-label="缓冲带" onclick={() => toggle('showBuffer')}></button>
    </div>
    {#if state.showBuffer}
      <div class="slider-row">
        <div class="slider-label">
          <span>缓冲带宽度（自赛道边缘）</span>
          <b>{state.bufferWidth} m</b>
        </div>
        <input type="range" min="4" max="20" step="1" bind:value={state.bufferWidth} />
      </div>
    {/if}
    <div class="toggle-row">
      <span>立柱点位</span>
      <button class="switch {state.showPosts ? 'on' : ''}" aria-label="立柱" onclick={() => toggle('showPosts')}></button>
    </div>
    <div class="toggle-row">
      <span>桩号标注</span>
      <button class="switch {state.showLabels ? 'on' : ''}" aria-label="桩号" onclick={() => toggle('showLabels')}></button>
    </div>
    <div class="toggle-row">
      <span>赛道中心线</span>
      <button class="switch {state.showCenterline ? 'on' : ''}" aria-label="中心线" onclick={() => toggle('showCenterline')}></button>
    </div>
    <div style="margin-top:8px;padding:9px 10px;border-radius:8px;background:rgba(2,6,23,0.4);border:1px dashed var(--line-strong);font-size:11px;line-height:1.8;color:var(--fg-dim)">
      柱距规则：常规 <b style="color:#e0f2fe">4m</b> → 弯道外侧加密 <b style="color:#fbbf24">2m</b>（图上加粗）→ 落地区再收一档 <b style="color:#ffd54a">1m</b>；出发台 / 助滑道单独 2m 排布。
    </div>
  </section>

  <!-- 统计与数据 -->
  <section class="card">
    <h2>排布统计</h2>
    <div class="stat-grid">
      <div class="stat-box">
        <div class="v">{state.segmentCount.toLocaleString()}</div>
        <div class="l">网段总数（段）</div>
      </div>
      <div class="stat-box">
        <div class="v">{state.postCount.toLocaleString()}</div>
        <div class="l">立柱总数（根）</div>
      </div>
      <div class="stat-box alert">
        <div class="v">{state.violationCount}</div>
        <div class="l">净空不足（段）</div>
      </div>
      <div class="stat-box">
        <div class="v">{state.layout.segments.filter((g) => g.densified).length.toLocaleString()}</div>
        <div class="l">加密网段（段）</div>
      </div>
    </div>
    <div class="mini-actions" style="margin-top:10px">
      <button class="ghost" onclick={() => state.resetLayout()}>↻ 重新生成排布</button>
      <button class="primary" onclick={() => state.exportCSV()}>导出放样 CSV</button>
    </div>
    <button class="ghost" style="width:100%;margin-top:7px" onclick={() => state.exportJSON()}>导出完整 JSON 数据</button>
  </section>
</aside>
