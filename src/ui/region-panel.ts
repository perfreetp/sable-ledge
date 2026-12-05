/**
 * <cc-region-panel> —— 区域框选与分区密度增减。
 * 框选在 3D 画布中拖拽完成；本面板负责区域列表、选中、密度 ± / 删除。
 */
import type { AppState, DensityRegion } from '../core/types';
import { dispatchCommand } from './store';
import { appStore } from './app-store';

const REGION_COLORS = ['#38bdf8', '#a78bfa', '#34d399', '#f472b6', '#facc15', '#fb923c'];

export function regionColor(index: number): string {
  return REGION_COLORS[index % REGION_COLORS.length];
}

export class RegionPanel extends HTMLElement {
  private unsub: (() => void) | null = null;
  private listEl: HTMLElement | null = null;
  private boxBtn: HTMLButtonElement | null = null;

  connectedCallback(): void {
    this.innerHTML = `
      <section class="card">
        <div class="card-head"><span class="bar" style="background:linear-gradient(180deg,#f59e0b,#b45309)"></span><h2>区域框选 · 密度增减</h2><span class="tag">REGIONS</span></div>
        <div class="card-body">
          <div class="region-toolbar">
            <button class="btn btn-amber" data-act="box">
              <span class="ic">▚</span><span class="lbl">框选密度区</span>
            </button>
          </div>
          <p class="card-note">点击按钮后在三维地形上<b>按住拖拽框选矩形区域</b>；选中区域后用「加密 / 疏减」按 10 颗/m² 步进调整，场景中同步注入或移除代表颗粒。</p>
          <div class="region-list" data-list></div>
        </div>
      </section>
    `;
    this.listEl = this.querySelector('[data-list]')!;
    this.boxBtn = this.querySelector('[data-act="box"]') as HTMLButtonElement;
    this.boxBtn.addEventListener('click', () => dispatchCommand({ type: 'box-mode' }));
    this.unsub = appStore.subscribe((s) => this.sync(s));
    this.sync(appStore.state);
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  private sync(s: AppState): void {
    this.boxBtn?.classList.toggle('active', s.boxSelectMode);
    const lbl = this.boxBtn?.querySelector('.lbl');
    if (lbl) lbl.textContent = s.boxSelectMode ? '框选中…在地形上拖拽' : '框选密度区';

    if (!this.listEl) return;
    if (s.regions.length === 0) {
      this.listEl.innerHTML = `
        <div class="empty-hint">
          尚无框选区域<br/>点击「框选密度区」，在海槽 / 源区等位置拖出矩形
        </div>`;
      return;
    }

    this.listEl.innerHTML = s.regions
      .map((r, i) => this.regionHtml(r, i, s.selectedRegionId === r.id, s.stats.regionCounts[r.id] ?? 0))
      .join('');

    this.listEl.querySelectorAll<HTMLElement>('.region-item').forEach((item) => {
      const id = item.dataset.id!;
      item.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.region-actions')) return;
        dispatchCommand({ type: 'region-select', id: s.selectedRegionId === id ? null : id });
      });
    });
    this.listEl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = (btn.closest('.region-item') as HTMLElement).dataset.id!;
        const act = btn.dataset.act;
        if (act === 'dens-plus') dispatchCommand({ type: 'region-density', id, delta: 1 });
        if (act === 'dens-minus') dispatchCommand({ type: 'region-density', id, delta: -1 });
        if (act === 'delete') dispatchCommand({ type: 'region-delete', id });
      });
    });
  }

  private regionHtml(r: DensityRegion, index: number, selected: boolean, count: number): string {
    const color = r.color || regionColor(index);
    return `
      <div class="region-item ${selected ? 'selected' : ''}" data-id="${r.id}" style="--region-color:${color}">
        <div class="region-row1">
          <span class="region-swatch"></span>
          <span class="region-name">${r.name}</span>
          <span class="region-count">区内颗粒 <b style="color:var(--fg)">${count}</b></span>
        </div>
        <div class="region-bounds">
          x [${Math.round(r.xmin)}, ${Math.round(r.xmax)}] · z [${Math.round(r.zmin)}, ${Math.round(r.zmax)}] m<br/>
          设定密度 <b style="color:${color}">${r.density} 颗/m²</b>
        </div>
        <div class="region-actions">
          <button class="btn btn-sm btn-primary" data-act="dens-plus">＋ 加密 +10</button>
          <button class="btn btn-sm btn-ghost" data-act="dens-minus">－ 疏减 −10</button>
          <button class="btn btn-sm btn-danger" data-act="delete" title="删除区域">删除</button>
        </div>
      </div>
    `;
  }
}

customElements.define('cc-region-panel', RegionPanel);
