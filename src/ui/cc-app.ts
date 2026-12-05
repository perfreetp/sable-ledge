/**
 * <cc-app> —— 应用外壳：搭建整体网格布局并组合所有 Web Components。
 * 自身只负责结构与把头部按钮意图转发到命令总线；状态与三维由控制器接线。
 */
import './curve-editor';
import './timeline';
import './layer-panel';
import './region-panel';
import './marker-panel';
import './hud';
import './view-bar';
import { dispatchCommand } from './store';

const ICONS = {
  json: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M9 13h6M9 17h4"/></svg>`,
  report: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13l2.5 2.5L16 10"/></svg>`,
  film: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M7 4v16M17 4v16M2 9h5M17 9h5M2 15h5M17 15h5"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`,
  wave: `<svg viewBox="0 0 32 32" fill="none"><path d="M2 21c4.5-5.5 9-5.5 14 0s9.5 5.5 14 0" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/><path d="M2 13c4.5-5.5 9-5.5 14 0s9.5 5.5 14 0" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round" opacity=".9"/></svg>`,
};

export class CcApp extends HTMLElement {
  connectedCallback(): void {
    if (this.isConnected && this.querySelector('.app-header')) return; // 防止重复渲染
    this.innerHTML = `
      <header class="app-header">
        <div class="brand">
          <div class="brand-mark">${ICONS.wave}</div>
          <div class="brand-text">
            <div class="brand-title">洋流分层搬运模拟系统</div>
            <div class="brand-sub">STRATIFIED CURRENT · SEDIMENT TRANSPORT · BABYLON.js</div>
          </div>
        </div>
        <div class="header-project"><span class="dot"></span><span class="txt" id="projectNameText">南海北部陆坡—海槽区 · 浮标+数值合成场</span></div>
        <span class="header-spacer"></span>
        <div class="header-actions">
          <button class="btn btn-ghost" data-export="png" title="导出当前帧 PNG 截图">${ICONS.camera}<span class="label">截图</span></button>
          <button class="btn btn-ghost" data-export="json" title="导出工程数据（曲线 / 区域 / 节点 JSON）">${ICONS.json}<span class="label">工程 JSON</span></button>
          <button class="btn btn-primary" data-export="report" title="导出带关键帧截图与配文的汇报 HTML">${ICONS.report}<span class="label">汇报 HTML</span></button>
          <button class="btn btn-amber" data-export="video" title="按时间轴录制带字幕的 WebM 短片">${ICONS.film}<span class="label">录制短片</span></button>
        </div>
      </header>

      <aside class="panel panel-left">
        <cc-layer-panel></cc-layer-panel>
      </aside>

      <main class="stage-wrap">
        <canvas id="stage"></canvas>
        <cc-hud></cc-hud>
        <cc-view-bar></cc-view-bar>
        <div class="box-banner" id="boxBanner">
          <span>▚ 框选模式：在地形上按住左键拖拽矩形区域</span><span class="k">Esc 取消</span>
        </div>
        <div class="record-badge" id="recordBadge"><span class="rec-dot"></span><span id="recordText">正在录制短片…</span></div>
        <div class="stage-hint">
          <span><b>左键</b> 旋转</span><span><b>右键</b> 平移</span><span><b>滚轮</b> 缩放</span><span><b>空格</b> 播放</span>
        </div>
        <div id="toast"></div>
        <div class="boot-overlay" id="bootOverlay">
          <div class="boot-box">
            <div class="boot-spinner"></div>
            <div class="boot-title">正在构建海底地形与分层流场…</div>
            <div style="font-size:12px">Babylon.js 三维场景 · 240 帧确定性模拟</div>
            <div class="boot-err" id="bootErr" hidden></div>
          </div>
        </div>
      </main>

      <aside class="panel panel-right">
        <section class="card">
          <div class="card-head"><span class="bar" style="background:linear-gradient(180deg,#34d399,#047857)"></span><h2>关键帧曲线</h2><span class="tag">KEYFRAMES</span></div>
          <div class="card-body">
            <cc-curve-editor id="density-editor" curve-id="density" title="颗粒密度曲线" unit="颗/m²" color="#34d399" min="0" max="100" total="240"></cc-curve-editor>
            <cc-curve-editor id="velocity-editor" curve-id="velocity" title="运动速度曲线（倍率）" unit="×" color="#f59e0b" min="0.5" max="1.8" total="240"></cc-curve-editor>
            <p class="card-note">默认已按任务设定：<b>第 40 帧密度 80 颗/m²</b>，速度倍率在第 40 帧抬至 <b>1.4×</b> 后缓降。控制点可自由拖拽，改动后模拟自动回到起点重新演算。</p>
          </div>
        </section>
        <cc-region-panel></cc-region-panel>
        <cc-marker-panel></cc-marker-panel>
      </aside>

      <cc-timeline id="timeline"></cc-timeline>
    `;

    this.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.export;
        if (kind === 'png') dispatchCommand({ type: 'export-png' });
        if (kind === 'json') dispatchCommand({ type: 'export-json' });
        if (kind === 'report') dispatchCommand({ type: 'export-report' });
        if (kind === 'video') dispatchCommand({ type: 'export-video' });
      });
    });
  }
}

customElements.define('cc-app', CcApp);
