/**
 * <cc-view-bar> —— 舞台右上角视角与框选工具条。
 */
import type { CameraMode } from '../core/types';
import { dispatchCommand } from './store';
import { appStore } from './app-store';

export class ViewBar extends HTMLElement {
  private unsub: (() => void) | null = null;
  private buttons = new Map<CameraMode, HTMLButtonElement>();
  private boxBtn: HTMLButtonElement | null = null;

  connectedCallback(): void {
    this.innerHTML = `
      <div class="view-group">
        <button class="view-btn" data-cam="orbit" title="自由轨道视角（左键旋转 / 右键平移 / 滚轮缩放）">
          <span class="vic">🧭</span>自由视角
        </button>
        <button class="view-btn" data-cam="top" title="切换俯视，查看整体扩散范围">
          <span class="vic">🗺️</span>俯视全域
        </button>
        <button class="view-btn" data-cam="follow" title="相机跟随一个颗粒，沿搬运路径推进">
          <span class="vic">🎯</span>跟随颗粒
        </button>
      </div>
      <div class="view-group">
        <button class="view-btn" data-box title="在地形上拖拽框选密度调整区域">
          <span class="vic">▚</span>框选区域
        </button>
      </div>
    `;
    this.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((b) => {
      const mode = b.dataset.cam as CameraMode;
      this.buttons.set(mode, b);
      b.addEventListener('click', () => dispatchCommand({ type: 'camera', mode }));
    });
    this.boxBtn = this.querySelector('[data-box]') as HTMLButtonElement;
    this.boxBtn.addEventListener('click', () => dispatchCommand({ type: 'box-mode' }));

    this.unsub = appStore.subscribe((s) => this.sync(s.cameraMode, s.boxSelectMode));
    this.sync(appStore.state.cameraMode, appStore.state.boxSelectMode);
  }

  disconnectedCallback(): void {
    this.unsub?.();
  }

  private sync(mode: CameraMode, box: boolean): void {
    for (const [m, btn] of this.buttons) btn.classList.toggle('active', m === mode);
    this.boxBtn?.classList.toggle('box-active', box);
  }
}

customElements.define('cc-view-bar', ViewBar);
