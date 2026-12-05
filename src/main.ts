/**
 * 应用入口：等待 <cc-app> 升级并完成首帧 DOM 后，创建 Babylon 场景与控制器。
 */
import './styles.css';
import './ui/cc-app';
import { SceneManager } from './babylon/SceneManager';
import { Controller } from './app/controller';

async function bootstrap(): Promise<void> {
  try {
    await customElements.whenDefined('cc-app');
    // 等待两轮 rAF，确保外壳 innerHTML 与子组件 connectedCallback 完成
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });

    const canvas = document.getElementById('stage');
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error('未找到 #stage 画布元素');
    }

    const scene = new SceneManager(canvas);
    // 暴露到 window 便于自动化冒烟 / 调试
    (window as unknown as { __oceanScene?: SceneManager }).__oceanScene = scene;
    new Controller(scene);
  } catch (err) {
    const overlay = document.getElementById('bootOverlay');
    const errBox = document.getElementById('bootErr');
    if (errBox) {
      errBox.hidden = false;
      errBox.textContent = err instanceof Error ? err.stack || err.message : String(err);
    }
    const spinner = overlay?.querySelector('.boot-spinner');
    if (spinner instanceof HTMLElement) spinner.style.display = 'none';
    console.error('[ocean-app] bootstrap failed:', err);
  }
}

void bootstrap();
