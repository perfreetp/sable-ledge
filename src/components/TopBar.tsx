// 顶部工具栏：标题 + 生态水位情景切换 + 斑块导入 / 示例 / 导出 / 校核演练

import { createSignal } from 'solid-js';
import { ui, setScenario, showToast } from '../store';
import { controller } from '../map/controller';
import { SCENARIOS } from '../core/field';
import type { ScenarioId } from '../core/types';

export default function TopBar() {
  const [fileInput, setFileInput] = createSignal<HTMLInputElement | null>(null);

  const onFileChange = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) await controller.importFile(file);
    input.value = '';
  };

  return (
    <header class="topbar">
      <div class="brand">
        <svg class="brand-logo" viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
          <defs>
            <linearGradient id="brandg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stop-color="#38bdf8" />
              <stop offset="1" stop-color="#22c55e" />
            </linearGradient>
          </defs>
          <rect x="1" y="1" width="30" height="30" rx="8" fill="#0f1d33" stroke="url(#brandg)" stroke-width="1.6" />
          <path d="M5 12c3-3 6-3 9 0s6 3 9 0 4-2 4-2" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" />
          <path d="M5 19c3-3 6-3 9 0s6 3 9 0 4-2 4-2" fill="none" stroke="#22c55e" stroke-width="2" stroke-linecap="round" opacity="0.85" />
          <circle cx="16" cy="24" r="2.2" fill="#ffd166" />
        </svg>
        <div class="brand-text">
          <h1>河湖生境适宜性分级与斑块校核系统</h1>
          <p>多波束地形插值 · 水深/流速/底质合成 · 阈值拖拽 · 沉水植物斑块叠加校核</p>
        </div>
      </div>

      <div class="topbar-center">
        <div class="scenario-switch" role="group" aria-label="生态水位情景">
          <span class="scenario-label">生态水位</span>
          {SCENARIOS.map((s) => (
            <button
              type="button"
              class={`scenario-btn ${ui.scenario === s.id ? 'active' : ''} scenario-${s.id}`}
              onClick={() => {
                setScenario(s.id as ScenarioId);
                controller.applyScenarioAndRecompute(s.id);
                showToast(`已切换至${s.name}（水位站 ${s.level.toFixed(2)} m），淹没范围与适宜边界重算`, 'info');
              }}
              title={`${s.name}：水位 ${s.level.toFixed(2)} m`}
            >
              <span class="sc-name">{s.short}</span>
              <span class="sc-level">{s.level.toFixed(2)}m</span>
            </button>
          ))}
        </div>
      </div>

      <div class="topbar-actions">
        <input ref={setFileInput} type="file" accept=".geojson,.json,application/geo+json,application/json" hidden onChange={onFileChange} />
        <button type="button" class="btn btn-ghost" onClick={() => fileInput()?.click()} title="导入 GeoJSON 斑块范围（本地米制坐标）">
          <span class="btn-ico">⬆</span> 导入斑块
        </button>
        <a class="btn btn-ghost" href={`${import.meta.env.BASE_URL}sample-patches.geojson`} download="sample-patches.geojson" title="下载示例斑块 GeoJSON">
          <span class="btn-ico">⬇</span> 示例数据
        </a>
        <button type="button" class="btn btn-ghost" onClick={() => controller.exportCsv()}>
          <span class="btn-ico">▤</span> 统计CSV
        </button>
        <button type="button" class="btn btn-primary" onClick={() => void controller.playStory()} disabled={!ui.ready}>
          <span class="btn-ico">▶</span> 校核演练
        </button>
      </div>
    </header>
  );
}
