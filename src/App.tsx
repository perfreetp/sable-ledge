// 应用外壳：顶部导航（断面页 / 平面页）+ 两页常驻挂载（保持 Paper 场景与滚动状态）+ Toast
import { Show } from 'solid-js';
import SectionPage from './pages/SectionPage';
import PlanPage from './pages/PlanPage';
import { state, setView } from './state';

export default function App() {
  const editedCount = () => state.patches.filter((p) => p.edited).length;

  return (
    <div class="app-shell">
      <header class="app-header">
        <div class="brand">
          <span class="brand-mark">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M3 15c2.2 0 2.2 1.6 4.4 1.6S9.6 15 11.8 15s2.2 1.6 4.4 1.6S18.4 15 21 15"
                stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round" />
              <path d="M3 19c2.2 0 2.2 1.6 4.4 1.6S9.6 19 11.8 19s2.2 1.6 4.4 1.6S18.4 19 21 19"
                stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round" opacity="0.6" />
              <path d="M12 13V5m0 0c-1.8 0-3 1.2-3 3 1.8 0 3-1.2 3-3Zm0 0c1.8 0 3 1.2 3 3-1.8 0-3-1.2-3-3Z"
                stroke="#4ade80" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
          <div class="brand-text">
            <h1>河湖沉水植物适生铺斑设计系统</h1>
            <div class="sub">CROSS-SECTION TERRAIN · DEPTH ZONATION · PAPER.JS PATCH GENERATION</div>
          </div>
        </div>

        <nav class="view-tabs">
          <button
            class={`view-tab${state.view === 'section' ? ' active' : ''}`}
            onClick={() => setView('section')}
          >
            <span class="step-no">1</span>
            <span class="tab-label">断面设计与适生带</span>
          </button>
          <button
            class={`view-tab${state.view === 'plan' ? ' active' : ''}`}
            onClick={() => setView('plan')}
          >
            <span class="step-no">2</span>
            <span class="tab-label">平面自动铺斑</span>
          </button>
        </nav>

        <div class="header-right">
          <div class="sync-pill">
            <span class={`sync-dot${editedCount() > 0 ? ' edited' : ''}`} />
            {editedCount() > 0
              ? `${editedCount()} 个斑块边界已编辑 · 断面核算已同步`
              : '断面参数 → 平面斑块 实时联动'}
          </div>
        </div>
      </header>

      <main class="view-host">
        <div style={{ display: state.view === 'section' ? 'block' : 'none', height: '100%' }}>
          <SectionPage />
        </div>
        <Show when={state.planEverVisited}>
          <PlanPage />
        </Show>
      </main>

      <div class={`toast${state.toast ? ' show' : ''}`} role="status">
        <span class="t-dot" />
        {state.toast ?? ''}
      </div>
    </div>
  );
}
