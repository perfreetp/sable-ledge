/**
 * <cc-layer-panel> —— 分层流速流向与地形显示控制面板。
 * 增量同步 DOM（滑块拖拽期间不会被重建）。
 */
import type { AppState, LayerConfig, LayerId } from '../core/types';
import { dispatchCommand } from './store';
import { appStore } from './app-store';

export class LayerPanel extends HTMLElement {
  private unsub: (() => void) | null = null;
  private rowRefs = new Map<
    LayerId,
    {
      row: HTMLElement;
      particleBtn: HTMLButtonElement;
      glyphBtn: HTMLButtonElement;
      slider: HTMLInputElement;
      val: HTMLElement;
    }
  >();
  private contourSwitch: HTMLButtonElement | null = null;
  private waterSwitch: HTMLButtonElement | null = null;
  private buoySwitch: HTMLButtonElement | null = null;

  connectedCallback(): void {
    this.render();
    this.unsub = appStore.subscribe((s) => this.sync(s));
    this.sync(appStore.state);
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  private render(): void {
    this.innerHTML = `
      <section class="card">
        <div class="card-head"><span class="bar"></span><h2>分层流速 · 流向</h2><span class="tag">3 LAYERS</span></div>
        <div class="card-body" data-layers></div>
      </section>
      <section class="card">
        <div class="card-head"><span class="bar"></span><h2>地形与显示</h2><span class="tag">DISPLAY</span></div>
        <div class="card-body">
          <button class="switch-row" data-switch="contours"><span class="switch"></span>等深线（Marching Squares）</button>
          <button class="switch-row" data-switch="water"><span class="switch"></span>海面半透明层</button>
          <button class="switch-row" data-switch="buoys"><span class="switch"></span>浮标观测站与系缆</button>
          <p class="card-note">流向场由水深梯度切向构造，<b>每层箭头严格贴合等深线走向</b>；中层与底层基础速度不同，颗粒群自然分出快慢。</p>
        </div>
      </section>
      <section class="card">
        <div class="card-head"><span class="bar"></span><h2>数据来源</h2><span class="tag">DATA</span></div>
        <div class="card-body">
          <div class="data-source">
            分层流速流向取自浮标 ADCP 阵列与数值模拟合成场（示例数据）：<br/>
            <code>B-01</code> 陆架北段 · <code>B-02</code> 海山西侧 · <code>B-03</code> 海槽中段<br/>
            实测流速 0.09–0.52 m/s；动画按 30 fps 时间轴做<b>示意时间缩放</b>，关键帧倍率作用于全场。
          </div>
        </div>
      </section>
    `;

    const host = this.querySelector<HTMLElement>('[data-layers]')!;
    // 默认三层配置在 store 注入前先用占位，sync 时填充
    host.innerHTML = '';
    for (const layer of this.fallbackLayers()) {
      host.appendChild(this.buildLayerRow(layer));
    }

    this.contourSwitch = this.querySelector('[data-switch="contours"] .switch');
    this.waterSwitch = this.querySelector('[data-switch="water"] .switch');
    this.buoySwitch = this.querySelector('[data-switch="buoys"] .switch');

    this.querySelector('[data-switch="contours"]')!.addEventListener('click', () =>
      dispatchCommand({ type: 'toggle-contours' }),
    );
    this.querySelector('[data-switch="water"]')!.addEventListener('click', () =>
      dispatchCommand({ type: 'toggle-water' }),
    );
    this.querySelector('[data-switch="buoys"]')!.addEventListener('click', () =>
      dispatchCommand({ type: 'toggle-buoys' }),
    );
  }

  private fallbackLayers(): LayerConfig[] {
    // 仅用于 store 注入前的首帧结构；sync 会用真实状态覆盖
    return [];
  }

  private buildLayerRow(l: LayerConfig): HTMLElement {
    const row = document.createElement('div');
    row.className = 'layer-row';
    row.style.setProperty('--layer-color', l.color);
    row.dataset.layer = l.id;
    row.innerHTML = `
      <div class="layer-top">
        <span class="layer-dot" style="background:${l.color};color:${l.color}"></span>
        <div>
          <div class="layer-name">${l.name}</div>
          <div class="layer-depth">${l.depthLabel}</div>
        </div>
        <span class="layer-spacer"></span>
        <button class="icon-toggle on" data-role="particles" title="显示/隐藏该层颗粒" style="--layer-color:${l.color}">●</button>
        <button class="icon-toggle on" data-role="glyphs" title="显示/隐藏该层流向箭头" style="--layer-color:${l.color}">➤</button>
      </div>
      <div class="layer-meta">
        <span>实测 <b>${l.observedSpeed.toFixed(2)} m/s</b></span>
        <span>流向 <b>${l.observedDir}°</b></span>
      </div>
      <div class="slider-row">
        <span>速度倍率</span>
        <input type="range" min="0.4" max="1.8" step="0.05" value="${l.speedScale}" aria-label="${l.name}速度倍率" />
        <span class="slider-val">×${l.speedScale.toFixed(2)}</span>
      </div>
      <div class="layer-depth" style="font-size:10px">${l.station}</div>
    `;

    const particleBtn = row.querySelector('[data-role="particles"]') as HTMLButtonElement;
    const glyphBtn = row.querySelector('[data-role="glyphs"]') as HTMLButtonElement;
    const slider = row.querySelector('input[type="range"]') as HTMLInputElement;
    const val = row.querySelector('.slider-val') as HTMLElement;

    particleBtn.addEventListener('click', () =>
      dispatchCommand({ type: 'layer-particles', id: l.id }),
    );
    glyphBtn.addEventListener('click', () =>
      dispatchCommand({ type: 'layer-glyphs', id: l.id }),
    );
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      val.textContent = `×${v.toFixed(2)}`;
      slider.style.setProperty('--fill', `${((v - 0.4) / 1.4) * 100}%`);
      dispatchCommand({ type: 'layer-speed', id: l.id, value: v });
    });

    this.rowRefs.set(l.id, { row, particleBtn, glyphBtn, slider, val });
    return row;
  }

  /** store 状态 → DOM 增量同步 */
  sync(state: AppState): void {
    const host = this.querySelector<HTMLElement>('[data-layers]');
    if (!host) return;
    // 若行数与状态不一致（首次注入），重建行
    if (this.rowRefs.size !== state.layers.length) {
      host.innerHTML = '';
      this.rowRefs.clear();
      for (const l of state.layers) host.appendChild(this.buildLayerRow(l));
    }
    for (const l of state.layers) {
      const refs = this.rowRefs.get(l.id);
      if (!refs) continue;
      refs.row.classList.toggle('off', !l.particlesVisible && !l.glyphsVisible);
      refs.particleBtn.classList.toggle('on', l.particlesVisible);
      refs.glyphBtn.classList.toggle('on', l.glyphsVisible);
      if (document.activeElement !== refs.slider) {
        refs.slider.value = String(l.speedScale);
      }
      refs.val.textContent = `×${l.speedScale.toFixed(2)}`;
      refs.slider.style.setProperty('--fill', `${((l.speedScale - 0.4) / 1.4) * 100}%`);
    }
    this.contourSwitch?.classList.toggle('on', state.showContours);
    this.waterSwitch?.classList.toggle('on', state.showWater);
    this.buoySwitch?.classList.toggle('on', state.showBuoys);
  }
}

customElements.define('cc-layer-panel', LayerPanel);
