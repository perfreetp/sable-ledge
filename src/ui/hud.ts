/**
 * <cc-hud> —— 舞台左上角实时数据：帧/时间、活跃颗粒、分层计数、
 * 当前密度关键帧值与速度倍率、跟随状态。
 */
import type { SimStats } from '../core/types';

export class Hud extends HTMLElement {
  private frameV: HTMLElement | null = null;
  private activeV: HTMLElement | null = null;
  private densV: HTMLElement | null = null;
  private velV: HTMLElement | null = null;
  private layerPills: Array<{ el: HTMLElement; v: HTMLElement }> = [];
  private followBox: HTMLElement | null = null;
  private followLabel: HTMLElement | null = null;

  connectedCallback(): void {
    this.innerHTML = `
      <div class="hud-grid">
        <div class="hud-chip"><div class="k">● 当前帧 / 时间</div><div class="v"><span data-k="frame">000</span> <small data-k="time">0.0s</small></div></div>
        <div class="hud-chip"><div class="k">● 活跃示踪颗粒</div><div class="v" data-k="active">0</div></div>
        <div class="hud-chip"><div class="k">● 密度关键帧</div><div class="v"><span data-k="density">8</span> <small>颗/m²</small></div></div>
        <div class="hud-chip"><div class="k">● 速度曲线倍率</div><div class="v">×<span data-k="vel">1.00</span></div></div>
      </div>
      <div class="hud-layers">
        <span class="hud-layer-pill" style="color:#38bdf8"><i style="background:#38bdf8"></i>表层 <b data-l="0">0</b></span>
        <span class="hud-layer-pill" style="color:#f59e0b"><i style="background:#f59e0b"></i>中层 <b data-l="1">0</b></span>
        <span class="hud-layer-pill" style="color:#e8eef7"><i style="background:#e8eef7"></i>底层 <b data-l="2">0</b></span>
      </div>
      <div class="hud-follow" data-follow>
        <span class="pulse"></span><span data-follow-label>跟随颗粒中</span>
      </div>
    `;
    this.frameV = this.querySelector('[data-k="frame"]');
    this.activeV = this.querySelector('[data-k="active"]');
    this.densV = this.querySelector('[data-k="density"]');
    this.velV = this.querySelector('[data-k="vel"]');
    this.layerPills = [0, 1, 2].map((i) => ({
      el: this.querySelector(`[data-l="${i}"]`)!,
      v: this.querySelector(`[data-l="${i}"]`)!,
    }));
    this.followBox = this.querySelector('[data-follow]');
    this.followLabel = this.querySelector('[data-follow-label]');
  }

  update(s: SimStats): void {
    if (this.frameV) this.frameV.textContent = String(s.frame).padStart(3, '0');
    const timeEl = this.querySelector('[data-k="time"]');
    if (timeEl) timeEl.textContent = `${(s.frame / 30).toFixed(1)}s / ${(s.totalFrames / 30).toFixed(0)}s`;
    if (this.activeV) this.activeV.textContent = s.active.toLocaleString('zh-CN');
    if (this.densV) this.densV.textContent = String(Math.round(s.densityValue));
    if (this.velV) this.velV.textContent = s.velocityMul.toFixed(2);
    for (let i = 0; i < 3; i++) {
      const el = this.layerPills[i]?.el;
      if (el) el.textContent = String(s.byLayer[i]);
    }
    if (this.followBox && this.followLabel) {
      const on = !!s.followLabel;
      this.followBox.classList.toggle('show', on);
      this.followLabel.textContent = s.followLabel || '';
    }
  }
}

customElements.define('cc-hud', Hud);
