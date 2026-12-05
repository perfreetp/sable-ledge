// 断面设计页：选典型横断面 → 设设计/常水位 → 填品种适生水深与密度 → 色带适生带 → 断面覆盖与密度核算
import { createMemo } from 'solid-js';
import { For } from 'solid-js';
import SectionChart from '../components/SectionChart';
import { state, setView, updateSpecies, addSpecies, removeSpecies, setLevels, selectSection } from '../state';
import { SECTIONS } from '../geo/river';
import { accountSection, reachTotals } from '../geo/engine';
import type { Species } from '../types';

function SideName(side: number): string {
  return side === 1 ? '左岸' : side === -1 ? '右岸' : '河心';
}

function Num(props: {
  value: number;
  onInput: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  wide?: boolean;
  aria?: string;
}) {
  return (
    <input
      class={`num-input${props.wide ? ' wide' : ''}`}
      type="number"
      step={props.step ?? 0.1}
      min={props.min}
      max={props.max}
      value={Number.isFinite(props.value) ? props.value : ''}
      aria-label={props.aria}
      onInput={(e) => {
        const v = parseFloat(e.currentTarget.value);
        if (Number.isFinite(v)) props.onInput(v);
      }}
    />
  );
}

export default function SectionPage() {
  const sec = createMemo(() => SECTIONS.find((s) => s.id === state.sectionId) ?? SECTIONS[2]);
  const accounts = createMemo(() => accountSection(sec(), state.species, state.designLevel, state.patches));
  const totals = createMemo(() => reachTotals(state.species, state.patches));
  const editedCount = createMemo(() => state.patches.filter((p) => p.edited).length);

  const narrowest = createMemo(() => {
    let best: { w: number; sp: Species; side: number } | null = null;
    for (const ac of accounts()) {
      for (const r of ac.runs) {
        if (!best || r.width < best.w) best = { w: r.width, sp: ac.species, side: r.side };
      }
    }
    return best;
  });

  const verdictClass = (v: string) =>
    v === '达标' ? 'ok' : v === '基本覆盖' ? 'mid' : v === '覆盖不足' ? 'low' : 'none';

  return (
    <div class="section-page">
      <div class="section-grid">
        {/* 左主列 */}
        <div class="section-col-main">
          <section class="card">
            <div class="card-hd">
              <h2>① 选择典型横断面</h2>
              <span class="hd-tag">示范河段 K0+000 ~ K0+640</span>
              <div class="spacer" />
              <button class="btn river" onClick={() => setView('plan')}>
                切到平面页铺斑 →
              </button>
            </div>
            <div class="sec-chips">
              <For each={SECTIONS}>
                {(s) => (
                  <button
                    class={`sec-chip${state.sectionId === s.id ? ' active' : ''}`}
                    onClick={() => selectSection(s.id)}
                    title={s.note}
                  >
                    {s.typical && <span class="typical-flag">典型</span>}
                    <span class="cid">
                      {s.typical && <span class="star">★</span>}
                      {s.id}
                    </span>
                    <span class="cmeta">桩号 K0+{String(s.station).padStart(3, '0')} · {s.typical ? '陡坎护岸' : '地形断面'}</span>
                  </button>
                )}
              </For>
            </div>

            <div class="chart-wrap">
              <SectionChart sec={sec()} />
            </div>

            <div class="chart-legend">
              <span class="legend-item"><span class="legend-swatch band" style={{ background: '#16a34a' }} />品种适生带（地形线色带）</span>
              <span class="legend-item"><span class="legend-swatch core" style={{ background: '#16a34a' }} />平面斑块实铺覆盖（亮芯）</span>
              <span class="legend-item"><span class="legend-line" style={{ borderColor: '#0369a1' }} />设计水位</span>
              <span class="legend-item"><span class="legend-line" style={{ borderColor: '#6366f1', borderTopStyle: 'dashed' }} />常水位</span>
              <span class="legend-item"><span class="legend-line" style={{ borderColor: '#b45309', borderTopStyle: 'dashed' }} />航道避让线</span>
              <span class="legend-item"><span style={{ color: '#7c4a03', fontWeight: 800 }}>▲</span>坡脚</span>
            </div>

            {narrowest() && narrowest()!.w <= 2.6 && (
              <div class="narrow-callout">
                <span style={{ fontSize: 18 }}>⚠</span>
                <span>
                  当前断面最窄适生带为 <b>{narrowest()!.sp.name}</b> 在{SideName(narrowest()!.side)}的
                  <b> {narrowest()!.w.toFixed(2)} m</b> 宽陡坎带；切到平面页将放样为一条窄斑，
                  并在东岸取水口前自动断开、让出 <b>15 m</b> 保护范围。
                </span>
              </div>
            )}
            {editedCount() > 0 && (
              <div class="edit-note">
                ✎ 平面页已有 <b>{editedCount()}</b> 个斑块边界被手工修改，本断面覆盖宽度与密度核算已按最新边界实时刷新。
              </div>
            )}
          </section>

          <section class="card">
            <div class="card-hd">
              <h2>③ 本断面种植覆盖与密度核算</h2>
              <span class="hd-tag">与平面页双向联动</span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table class="account-table">
                <thead>
                  <tr>
                    <th>品种</th>
                    <th>适生带宽<br />(两岸合计 m)</th>
                    <th>实铺覆盖宽<br />(平面斑块 m)</th>
                    <th>覆盖率</th>
                    <th>设计密度<br />(株/m²)</th>
                    <th>断面折算<br />(株/m 河宽)</th>
                    <th>评价</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={accounts()}>
                    {(ac) => (
                      <tr>
                        <td>
                          <div class="ac-sp">
                            <span class="sp-dot" style={{ background: ac.species.color }} />
                            <span>{ac.species.name}</span>
                          </div>
                        </td>
                        <td>
                          <b style={{ fontFamily: 'var(--mono)' }}>{ac.suitableWidth.toFixed(2)}</b>
                          <div style={{ fontSize: 10.5, color: 'var(--ink-3)' }}>
                            {ac.runs.map((r) => `${SideName(r.side)} ${r.width.toFixed(1)}`).join(' / ') || '—'}
                          </div>
                          {ac.plantableWidth < ac.suitableWidth - 0.05 && (
                            <div style={{ fontSize: 10.5, color: 'var(--warn)', fontWeight: 600 }}>
                              扣避让后可铺 {ac.plantableWidth.toFixed(2)} m
                            </div>
                          )}
                        </td>
                        <td><b style={{ fontFamily: 'var(--mono)' }}>{ac.coveredWidth.toFixed(2)}</b></td>
                        <td style={{ minWidth: 128 }}>
                          <span style={{ fontFamily: 'var(--mono)', fontWeight: 700, color: ac.coveragePct >= 90 ? 'var(--ok)' : ac.coveragePct >= 55 ? 'var(--warn)' : 'var(--danger)' }}>
                            {ac.coveragePct >= 999 ? '>999' : ac.coveragePct.toFixed(0)}%
                          </span>
                          <div class="ac-bar">
                            <i style={{ width: `${Math.min(100, ac.coveragePct)}%`, background: ac.species.color }} />
                          </div>
                        </td>
                        <td>{ac.species.density}</td>
                        <td><b style={{ fontFamily: 'var(--mono)' }}>{ac.plantsPerMeter.toFixed(0)}</b></td>
                        <td><span class={`verdict ${verdictClass(ac.verdict)}`}>{ac.verdict}</span></td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </div>
            <div class="account-foot">
              <span>平面斑块总数 <b>{state.patches.length}</b> 个</span>
              <span>斑块总面积 <b>{totals().totalArea.toFixed(0)}</b> m²</span>
              <span>全河段设计种植量 <b>{Math.round(totals().totalPlants).toLocaleString()}</b> 株</span>
              <span style={{ marginLeft: 'auto' }}>密度 = 断面页设定值，改动即时带入平面统计</span>
            </div>
          </section>
        </div>

        {/* 右侧参数列 */}
        <div class="section-col-side">
          <section class="card">
            <div class="card-hd"><h2>② 水位设定</h2><span class="hd-tag">高程基准</span></div>
            <div class="card-bd">
              <div class="level-grid">
                <div class="level-field design">
                  <div class="lf-label">◆ 设计水位（适生计算基准）</div>
                  <div class="lf-value">
                    <Num value={state.designLevel} step={0.05} min={0} max={6}
                      onInput={(v) => setLevels({ designLevel: v })} aria="设计水位" />
                    <span class="unit">m</span>
                  </div>
                </div>
                <div class="level-field normal">
                  <div class="lf-label">◆ 常水位（参考线）</div>
                  <div class="lf-value">
                    <Num value={state.normalLevel} step={0.05} min={0} max={6}
                      onInput={(v) => setLevels({ normalLevel: v })} aria="常水位" />
                    <span class="unit">m</span>
                  </div>
                </div>
              </div>
              <div class="level-delta">
                <span>设计 − 常水位差</span>
                <b>{(state.designLevel - state.normalLevel).toFixed(2)} m</b>
              </div>
              <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--ink-3)', lineHeight: 1.6 }}>
                适生水深按 <b>设计水位 − 断面地形高程</b> 计算；修改设计水位或品种水深区间后，
                适生色带与平面斑块将自动重新生成。
              </p>
            </div>
          </section>

          <section class="card">
            <div class="card-hd"><h2>品种适生参数</h2><span class="hd-tag">水深区间 + 密度</span></div>
            <div class="card-bd" style={{ padding: '10px 12px 12px' }}>
              <div class="sp-rows">
                <For each={state.species}>
                  {(sp) => (
                    <div class={`sp-row${sp.visible ? '' : ' is-off'}`} style={{ borderLeftColor: sp.color }}>
                      <div class="sp-row-head">
                        <span class="sp-dot" style={{ background: sp.color }} />
                        <div class="sp-row-name">
                          <b>{sp.name}</b>
                          <span class="sp-latin">{sp.latin}</span>
                        </div>
                        <button
                          class={`icon-btn${sp.visible ? '' : ' off'}`}
                          title={sp.visible ? '隐藏该品种图层' : '显示该品种图层'}
                          onClick={() => updateSpecies(sp.id, { visible: !sp.visible })}
                        >
                          {sp.visible ? (
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                          ) : (
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18"/><path d="M10.6 5.1A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.2 6.2A16.6 16.6 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4.6-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
                          )}
                        </button>
                        {state.species.length > 1 && (
                          <button class="icon-btn danger" title="删除该品种"
                            onClick={() => removeSpecies(sp.id)}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2m-9 0v14h10V6"/></svg>
                          </button>
                        )}
                      </div>
                      <div class="sp-row-params">
                        <label class="sp-param">
                          <span class="sp-param-label">适生水深</span>
                          <span class="depth-inputs">
                            <Num value={sp.depthMin} step={0.1} min={0} max={5}
                              onInput={(v) => updateSpecies(sp.id, { depthMin: v })} aria={`${sp.name}水深下限`} />
                            <span class="depth-sep">~</span>
                            <Num value={sp.depthMax} step={0.1} min={0} max={6}
                              onInput={(v) => updateSpecies(sp.id, { depthMax: v })} aria={`${sp.name}水深上限`} />
                          </span>
                          <span class="unit">m</span>
                        </label>
                        <label class="sp-param">
                          <span class="sp-param-label">种植密度</span>
                          <Num value={sp.density} step={1} min={1} max={200}
                            onInput={(v) => updateSpecies(sp.id, { density: v })} aria={`${sp.name}种植密度`} />
                          <span class="unit">株/m²</span>
                        </label>
                      </div>
                    </div>
                  )}
                </For>
              </div>
              <button class="btn add-species-btn" onClick={addSpecies}>＋ 添加品种（自定义适生区间与密度）</button>
            </div>
          </section>

          <div class="flow-hint">
            <h3>◆ 设计流程闭环</h3>
            <div class="flow-steps">
              <div class="flow-step"><span class="n">1</span><span>在断面页选定典型横断面（CS-03 为陡坎窄带断面），设定设计/常水位。</span></div>
              <div class="flow-step"><span class="n">2</span><span>为每个品种填写适生水深上下限与种植密度，系统沿地形线求适生带并以色带标出。</span></div>
              <div class="flow-step"><span class="n">3</span><span>进入平面页：适生带沿河段展开，按品种分斑，沿等深线成斑，自动避让航道与取水口。</span></div>
              <div class="flow-step"><span class="n">4</span><span>在平面页拖动斑块边界后返回本页，即可核对该断面覆盖宽度与密度是否足够。</span></div>
            </div>
            <button class="btn primary go-plan" onClick={() => setView('plan')}>进入平面铺斑页 →</button>
          </div>
        </div>
      </div>
      <div class="page-foot">
        程序化生成 · 断面地形驱动 · 适生水深区间 → 等深线放样 → 避让裁切 → 双向核算　|　SolidJS + Paper.js
      </div>
    </div>
  );
}
