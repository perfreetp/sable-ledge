// 右侧面板：网格点选明细 + 斑块校核列表 + 等级面积统计 / 种植密度表

import { For, Show, createMemo } from 'solid-js';
import { ui, setDensity } from '../store';
import { controller } from '../map/controller';
import { GRADE_META, depthScore, velocityScore, substrateScore } from '../core/suitability';
import { SUBSTRATE_CLASSES } from '../core/types';
import GradeBadge from './GradeBadge';

function fmt(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return '—';
  return n.toFixed(digits);
}

function DetailSection() {
  const d = () => ui.selected;
  const factorBars = createMemo(() => {
    const s = d();
    if (!s || s.grade < 0) return null;
    return [
      { label: '水深适宜度', value: depthScore(s.depth), raw: `${fmt(s.depth)} m` },
      { label: '流速适宜度', value: velocityScore(s.velocity), raw: `${fmt(s.velocity)} m/s` },
      { label: '底质适宜度', value: substrateScore(s.substrateCode), raw: SUBSTRATE_CLASSES[s.substrateCode]?.name ?? '—' },
    ];
  });

  return (
    <section class="panel-section">
      <h2 class="section-title">
        <span class="title-bar" />
        网格判读明细
        <Show when={d()}>
          <button class="link-btn" onClick={() => controller.selectCell(null)}>
            清除
          </button>
        </Show>
      </h2>
      <Show when={d()} fallback={<div class="empty-hint">点击图面任一网格单元，这里将显示该格的水深、流速、底质与适宜等级明细。</div>}>
        {(sel) => {
          const s = sel();
          const grade = s.grade >= 0 ? GRADE_META[s.grade] : null;
          return (
            <div class="detail-card">
              <div class="detail-head">
                <span class="detail-cell">
                  网格 #{s.cell}（i={s.i}, j={s.j}）
                </span>
                <GradeBadge />
              </div>
              <div class="detail-coord">
                中心坐标 X {fmt(s.x, 1)} m · Y {fmt(s.y, 1)} m · {ui.scenario === 'low' ? '枯水' : ui.scenario === 'eco' ? '生态' : '高水位'}情景
              </div>
              <table class="detail-table">
                <tbody>
                  <tr>
                    <td>水深</td>
                    <td>
                      <b>{fmt(s.depth)}</b> m
                      <span class="detail-sub">水位 {fmt(s.wse)} − 床面 {fmt(s.bed)}</span>
                    </td>
                  </tr>
                  <tr>
                    <td>流速</td>
                    <td>
                      <b>{fmt(s.velocity)}</b> m/s
                    </td>
                  </tr>
                  <tr>
                    <td>底质</td>
                    <td>
                      <span class="sub-chip" style={{ background: SUBSTRATE_CLASSES[s.substrateCode]?.color }} />
                      <b>{s.substrateName}</b>
                    </td>
                  </tr>
                  <tr>
                    <td>综合得分</td>
                    <td>
                      <b class="score-num">{s.score < 0 ? '—' : fmt(s.score, 1)}</b> / 100
                    </td>
                  </tr>
                </tbody>
              </table>
              <Show when={factorBars()}>
                <div class="factor-bars">
                  <For each={factorBars()!}>
                    {(f) => (
                      <div class="factor-row">
                        <span class="factor-label">{f.label}</span>
                        <span class="factor-track">
                          <i style={{ width: `${Math.round(f.value * 100)}%`, background: f.value > 0.66 ? '#22c55e' : f.value > 0.33 ? '#f59e32' : '#e04436' }} />
                        </span>
                        <span class="factor-raw">{f.raw}</span>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          );
        }}
      </Show>
    </section>
  );
}

function PatchListSection() {
  const stats = () => ui.stats;
  const affected = createMemo(() => (stats()?.perPatch.filter((p) => p.unsuitablePct > 0.5).length ?? 0));
  return (
    <section class="panel-section">
      <h2 class="section-title">
        <span class="title-bar red" />
        斑块叠加校核
        <span class="title-tag">{ui.patches.length} 块</span>
      </h2>
      <Show
        when={stats()}
        fallback={<div class="empty-hint">斑块加载中…</div>}
      >
        <div class={`patch-summary ${affected() > 0 ? 'warn' : 'ok'}`}>
          {affected() > 0 ? (
            <>
              <b>{affected()} 个斑块</b> 存在落入不适宜区的部分，图面已用红框标出
            </>
          ) : (
            <>所有斑块当前均未落入不适宜区</>
          )}
        </div>
        <div class="patch-list">
          <For each={stats()!.perPatch}>
            {(p) => {
              const color = (id: string) => {
                const idx = ui.patches.findIndex((x) => x.id === id);
                const palette = ['#ffd166', '#4cc9f0', '#f72585', '#80ed99', '#ff9f1c', '#b388eb', '#06d6a0', '#ef476f'];
                return palette[(idx < 0 ? 0 : idx) % palette.length];
              };
              return (
                <div class={`patch-item ${p.unsuitablePct > 0.5 ? 'hot' : ''}`}>
                  <div class="patch-item-head">
                    <span class="patch-dot" style={{ background: color(p.id) }} />
                    <span class="patch-name" title={p.name}>
                      {p.name}
                    </span>
                    <span class={`patch-pct ${p.unsuitablePct > 0.5 ? 'hot' : ''}`}>{p.unsuitablePct.toFixed(0)}%</span>
                    <button class="icon-btn" title="飞行定位到该斑块" onClick={() => controller.focusPatch(p.id)}>
                      ◎
                    </button>
                  </div>
                  <div class="patch-meta">
                    {p.id} · {p.species} · {(p.total / 10000).toFixed(3)} ha
                  </div>
                  <div class="grade-stack">
                    <For each={[0, 1, 2, 3]}>
                      {(g) => {
                        const w = p.total > 0 ? (p.byGrade[g] / p.total) * 100 : 0;
                        return <i style={{ width: `${w}%`, background: GRADE_META[g].color }} title={`${GRADE_META[g].name} ${(p.byGrade[g] / 10000).toFixed(3)}ha`} />;
                      }}
                    </For>
                  </div>
                  <div class="patch-grade-line">
                    <span class="hot-text">不适宜 {(p.unsuitable / 10000).toFixed(3)} ha</span>
                    <span>适宜+最适宜 {((p.byGrade[2] + p.byGrade[3]) / 10000).toFixed(3)} ha</span>
                  </div>
                </div>
              );
            }}
          </For>
        </div>
      </Show>
    </section>
  );
}

function StatsSection() {
  const s = () => ui.stats;
  // 行模型放在组件级 memo 中，确保 ui.stats / 密度编辑变化时表格整体刷新
  const rows = createMemo(() => {
    const st = ui.stats;
    if (!st) return [];
    return GRADE_META.map((g, i) => ({
      g,
      i,
      gridHa: st.gridByGrade[i] / 10000,
      patchHa: st.patchByGrade[i] / 10000,
      seedlings: Math.round(st.patchByGrade[i] * ui.density[i]),
    }));
  });
  const totalSeedlings = createMemo(() => rows().reduce((acc, r) => acc + r.seedlings, 0));
  const totalGridHa = createMemo(() => (ui.stats ? ui.stats.gridByGrade.reduce((a, b) => a + b, 0) / 10000 : 0));
  const totalPatchHa = createMemo(() => (ui.stats ? ui.stats.patchTotal / 10000 : 0));

  return (
    <section class="panel-section">
      <h2 class="section-title">
        <span class="title-bar green" />
        等级面积统计 · 种植密度表
        <button class="btn btn-primary btn-sm title-action" onClick={() => controller.exportCsv()}>
          导出 CSV
        </button>
      </h2>

      <Show when={s()} fallback={<div class="empty-hint">统计计算中…</div>}>
        <table class="stat-table">
          <thead>
            <tr>
              <th>等级</th>
              <th>全河段(ha)</th>
              <th>斑块内(ha)</th>
              <th>密度(株/m²)</th>
              <th>需苗量(株)</th>
            </tr>
          </thead>
          <tbody>
            <For each={rows()}>
              {(r) => (
                <tr class={r.i === 0 ? 'row-unsuit' : ''}>
                  <td>
                    <span class="grade-cell">
                      <i style={{ background: r.g.color }} />
                      {r.g.name}
                    </span>
                  </td>
                  <td>{r.gridHa.toFixed(2)}</td>
                  <td>{r.patchHa.toFixed(3)}</td>
                  <td>
                    <input
                      class="density-input"
                      type="number"
                      min={0}
                      max={100}
                      value={ui.density[r.i]}
                      onInput={(e) => setDensity(r.i, Number((e.target as HTMLInputElement).value))}
                    />
                  </td>
                  <td class="seedling">{r.seedlings.toLocaleString('zh-CN')}</td>
                </tr>
              )}
            </For>
          </tbody>
          <tfoot>
            <tr>
              <td>合计</td>
              <td>{totalGridHa().toFixed(2)}</td>
              <td>{totalPatchHa().toFixed(3)}</td>
              <td>—</td>
              <td class="seedling total">{totalSeedlings().toLocaleString('zh-CN')}</td>
            </tr>
          </tfoot>
        </table>
        <p class="table-note">
          密度可按设计方案修改，需苗量 = 斑块内该等级面积 × 密度；CSV 同时导出各斑块分等级面积，供种植设计表引用。
          斑块外未叠加区域不计入需苗量。
        </p>
        <div class="scenario-stat">
          当前情景：<b>{ui.scenario === 'low' ? '枯水期 11.20m' : ui.scenario === 'eco' ? '生态水位 12.06m' : '高水位 12.85m'}</b>
          ；淹没网格 {s()!.waterCells.toLocaleString('zh-CN')} 格（{((s()!.waterCells * 16) / 10000).toFixed(2)} ha）
        </div>
      </Show>
    </section>
  );
}

export default function RightPanel() {
  return (
    <aside class="panel panel-right">
      <DetailSection />
      <PatchListSection />
      <StatsSection />
    </aside>
  );
}
