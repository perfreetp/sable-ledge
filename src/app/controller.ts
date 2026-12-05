/**
 * Controller —— 把 Web Components 命令总线、store、Babylon SceneManager
 * 与确定性 Simulation 接线起来，并驱动主时钟（固定帧步进 + 渲染 + 录制合成）。
 */
import type { Command, DensityRegion, SimStats } from '../core/types';
import { DEFAULT_DENSITY_CURVE, DEFAULT_VELOCITY_CURVE, nextId } from '../core/defaults';
import { onCommand } from '../ui/store';
import { appStore } from '../ui/app-store';
import { Timeline } from '../ui/timeline';
import { Hud } from '../ui/hud';
import { CurveEditor } from '../ui/curve-editor';
import { regionColor } from '../ui/region-panel';
import { SceneManager, type RegionRect } from '../babylon/SceneManager';
import {
  buildProjectJSON,
  buildReportHTML,
  downloadBlob,
  downloadText,
  FilmRecorder,
  stamp,
  type ReportShot,
} from '../export/exporter';

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

export class Controller {
  private readonly scene: SceneManager;
  private readonly timeline: Timeline;
  private readonly hud: Hud;
  private readonly densEditor: CurveEditor;
  private readonly velEditor: CurveEditor;

  private lastTs = 0;
  private accumulator = 0;
  private statsCounter = 0;
  private pendingSeek: number | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  private recorder: FilmRecorder | null = null;
  private recordingFinishing = false;

  constructor(scene: SceneManager) {
    this.scene = scene;
    this.timeline = document.getElementById('timeline') as Timeline;
    this.hud = document.querySelector('cc-hud') as Hud;
    this.densEditor = document.getElementById('density-editor') as CurveEditor;
    this.velEditor = document.getElementById('velocity-editor') as CurveEditor;

    const s = appStore.state;
    this.densEditor.setPoints(s.densityCurve);
    this.velEditor.setPoints(s.velocityCurve);
    this.timeline.setRange(s.inFrame, s.outFrame);
    this.timeline.setMarkers(s.markers);
    this.timeline.setCurves(s.densityCurve, s.velocityCurve);
    this.timeline.setLoop(s.loop);
    this.timeline.setPlaying(s.playing);
    this.scene.applyState(s);

    this.scene.onRegionDrawn = (rect) => this.handleRegionDrawn(rect);
    this.scene.onUserInteract = () => {
      if (appStore.state.cameraMode !== 'orbit') {
        appStore.patch({ cameraMode: 'orbit' });
        this.scene.setCameraMode('orbit');
      }
    };

    onCommand((cmd) => this.handle(cmd));
    window.addEventListener('keydown', (e) => this.onKeyDown(e));

    // 便于自动化验证 / 深链接：?frame=120&cam=top
    const params = new URLSearchParams(window.location.search);
    const frameParam = params.get('frame');
    if (frameParam !== null) {
      const f = Number(frameParam);
      if (Number.isFinite(f)) {
        this.scene.sim.seekTo(f);
        appStore.state.frame = this.scene.sim.frame;
      }
    }
    if (params.get('cam') === 'top') {
      appStore.patch({ cameraMode: 'top' });
      this.scene.setCameraMode('top');
    }

    this.lastTs = performance.now();
    requestAnimationFrame((t) => this.loop(t));

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.getElementById('bootOverlay')?.classList.add('hide');
      });
    });
  }

  // ------------------------------------------------------------- 主循环

  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - this.lastTs) / 1000));
    this.lastTs = now;
    const s = appStore.state;

    if (s.playing) {
      this.accumulator += dt * s.fps;
      let steps = 0;
      while (this.accumulator >= 1 && steps < 6) {
        this.tickPlayback();
        this.accumulator -= 1;
        steps++;
      }
      if (steps >= 6) this.accumulator = 0;
    } else {
      this.accumulator = 0;
    }

    if (this.pendingSeek !== null) {
      const f = this.pendingSeek;
      this.pendingSeek = null;
      this.scene.sim.seekTo(f);
    }

    this.scene.updateCamera(dt);
    this.scene.render();

    if (this.recorder) this.compositeRecordingFrame();

    // 每帧同步时间轴 / 曲线播放头
    const f = this.scene.sim.frame;
    this.timeline.setFrame(f);
    this.densEditor.setFrame(f);
    this.velEditor.setFrame(f);

    this.statsCounter++;
    if (this.statsCounter % 10 === 0) this.pushStats();

    requestAnimationFrame(this.loop);
  };

  private tickPlayback(): void {
    const s = appStore.state;
    this.scene.sim.step();
    const f = this.scene.sim.frame;
    if (f >= s.outFrame) {
      if (s.recording) {
        void this.finishRecording();
      } else if (s.loop) {
        this.scene.sim.seekTo(s.inFrame);
      } else {
        appStore.patch({ playing: false });
        this.timeline.setPlaying(false);
      }
    }
  }

  private pushStats(): void {
    const s = appStore.state;
    const counts = this.scene.sim.stats(s.regions);
    const stats: SimStats = {
      frame: this.scene.sim.frame,
      totalFrames: s.totalFrames,
      active: counts.active,
      byLayer: counts.byLayer,
      regionCounts: counts.regionCounts,
      densityValue: this.scene.sim.densityValue,
      velocityMul: this.scene.sim.velocityMul,
      avgSpeed: counts.avgSpeed,
      followLabel: this.scene.followLabel,
    };
    s.frame = stats.frame;
    appStore.patch({ stats, frame: stats.frame });
    this.hud.update(stats);
  }

  // ------------------------------------------------------------- 命令处理

  private handle(cmd: Command): void {
    const s = appStore.state;
    switch (cmd.type) {
      case 'seek':
        this.pendingSeek = cmd.frame;
        break;

      case 'play-toggle': {
        if (s.playing) {
          appStore.patch({ playing: false });
          this.timeline.setPlaying(false);
        } else {
          if (this.scene.sim.frame >= s.outFrame) {
            this.scene.sim.seekTo(s.inFrame);
          }
          appStore.patch({ playing: true });
          this.timeline.setPlaying(true);
        }
        break;
      }

      case 'step': {
        appStore.patch({ playing: false });
        this.timeline.setPlaying(false);
        this.scene.sim.seekTo(s.frame + cmd.dir);
        break;
      }

      case 'first-frame':
        appStore.patch({ playing: false });
        this.timeline.setPlaying(false);
        this.scene.sim.seekTo(0);
        break;

      case 'last-frame':
        appStore.patch({ playing: false });
        this.timeline.setPlaying(false);
        this.scene.sim.seekTo(s.outFrame);
        break;

      case 'set-in':
        appStore.patch({ inFrame: Math.min(s.frame, s.outFrame) });
        this.timeline.setRange(appStore.state.inFrame, appStore.state.outFrame);
        this.toast(`入点设为第 ${appStore.state.inFrame} 帧`);
        break;

      case 'set-out':
        appStore.patch({ outFrame: Math.max(s.frame, s.inFrame) });
        this.timeline.setRange(appStore.state.inFrame, appStore.state.outFrame);
        this.toast(`出点设为第 ${appStore.state.outFrame} 帧`);
        break;

      case 'range-drag': {
        if (cmd.which === 'in') {
          appStore.patch({ inFrame: Math.min(cmd.frame, s.outFrame) });
        } else {
          appStore.patch({ outFrame: Math.max(cmd.frame, s.inFrame) });
        }
        this.timeline.setRange(appStore.state.inFrame, appStore.state.outFrame);
        break;
      }

      case 'toggle-loop':
        appStore.patch({ loop: !s.loop });
        this.timeline.setLoop(appStore.state.loop);
        break;

      case 'curve-change':
        appStore.patch({ [cmd.id === 'density' ? 'densityCurve' : 'velocityCurve']: cmd.points });
        this.scene.applyState(appStore.state);
        this.scene.sim.reset(); // 曲线是历史关键帧，变更后从头确定性重算
        appStore.state.frame = 0;
        this.densEditor.setPoints(appStore.state.densityCurve);
        this.velEditor.setPoints(appStore.state.velocityCurve);
        this.timeline.setCurves(appStore.state.densityCurve, appStore.state.velocityCurve);
        break;

      case 'curve-reset': {
        if (cmd.id === 'density') {
          appStore.patch({ densityCurve: DEFAULT_DENSITY_CURVE.map((p) => ({ ...p })) });
          this.densEditor.setPoints(appStore.state.densityCurve);
        } else {
          appStore.patch({ velocityCurve: DEFAULT_VELOCITY_CURVE.map((p) => ({ ...p })) });
          this.velEditor.setPoints(appStore.state.velocityCurve);
        }
        this.scene.applyState(appStore.state);
        this.scene.sim.reset();
        appStore.state.frame = 0;
        this.timeline.setCurves(appStore.state.densityCurve, appStore.state.velocityCurve);
        this.toast('已恢复题目示例曲线（第 40 帧密度 80 颗/m²、速度 1.4× 缓降）');
        break;
      }

      case 'layer-particles': {
        const layers = s.layers.map((l) =>
          l.id === cmd.id ? { ...l, particlesVisible: !l.particlesVisible } : l,
        );
        appStore.patch({ layers });
        this.scene.applyState(appStore.state);
        break;
      }

      case 'layer-glyphs': {
        const layers = s.layers.map((l) =>
          l.id === cmd.id ? { ...l, glyphsVisible: !l.glyphsVisible } : l,
        );
        appStore.patch({ layers });
        this.scene.applyState(appStore.state);
        break;
      }

      case 'layer-speed': {
        const layers = s.layers.map((l) =>
          l.id === cmd.id ? { ...l, speedScale: cmd.value } : l,
        );
        appStore.patch({ layers });
        this.scene.applyState(appStore.state);
        break;
      }

      case 'toggle-contours':
        appStore.patch({ showContours: !s.showContours });
        this.scene.applyState(appStore.state);
        break;
      case 'toggle-water':
        appStore.patch({ showWater: !s.showWater });
        this.scene.applyState(appStore.state);
        break;
      case 'toggle-buoys':
        appStore.patch({ showBuoys: !s.showBuoys });
        this.scene.applyState(appStore.state);
        break;

      case 'box-mode': {
        const on = cmd.on ?? !s.boxSelectMode;
        appStore.patch({ boxSelectMode: on });
        this.scene.setBoxMode(on);
        document.getElementById('boxBanner')?.classList.toggle('show', on);
        if (on) this.toast('框选模式：在地形上拖拽矩形，Esc 取消');
        break;
      }

      case 'region-select':
        appStore.patch({ selectedRegionId: cmd.id });
        this.scene.applyState(appStore.state);
        break;

      case 'region-density': {
        const region = s.regions.find((r) => r.id === cmd.id);
        if (!region) break;
        const nextDensity = Math.max(0, region.density + (cmd.delta === 1 ? 10 : -10));
        const regions = s.regions.map((r) =>
          r.id === cmd.id ? { ...r, density: nextDensity } : r,
        );
        appStore.patch({ regions, selectedRegionId: region.id });
        const ev = this.scene.sim.addRegionEvent(region.id, cmd.delta, s.frame);
        this.scene.applyState(appStore.state); // 同步区域矩形到模拟
        const rect: RegionRect = {
          xmin: region.xmin, xmax: region.xmax, zmin: region.zmin, zmax: region.zmax,
        };
        this.scene.sim.applyEventNow(ev, rect);
        this.pushStats();
        this.toast(
          cmd.delta === 1
            ? `「${region.name}」密度 +10 → ${nextDensity} 颗/m²，已注入代表颗粒`
            : `「${region.name}」密度 −10 → ${nextDensity} 颗/m²，已移除区内颗粒`,
        );
        break;
      }

      case 'region-delete': {
        const regions = s.regions.filter((r) => r.id !== cmd.id);
        appStore.patch({
          regions,
          selectedRegionId: s.selectedRegionId === cmd.id ? null : s.selectedRegionId,
        });
        this.scene.removeRegionVisual(cmd.id);
        this.scene.applyState(appStore.state);
        break;
      }

      case 'marker-add': {
        const note = cmd.note.trim() || `关键节点：第 ${s.frame} 帧搬运过程`;
        const marker = { id: nextId('mk'), frame: s.frame, note: note.slice(0, 120) };
        appStore.patch({ markers: [...s.markers, marker] });
        this.timeline.setMarkers(appStore.state.markers, marker.id);
        this.toast(`已在第 ${s.frame} 帧添加关键节点`);
        break;
      }

      case 'marker-edit': {
        const markers = s.markers.map((m) => (m.id === cmd.id ? { ...m, note: cmd.note } : m));
        appStore.patch({ markers });
        this.timeline.setMarkers(appStore.state.markers, cmd.id);
        break;
      }

      case 'marker-delete': {
        const markers = s.markers.filter((m) => m.id !== cmd.id);
        appStore.patch({ markers });
        this.timeline.setMarkers(appStore.state.markers);
        break;
      }

      case 'marker-seek': {
        const m = s.markers.find((x) => x.id === cmd.id);
        if (!m) break;
        appStore.patch({ playing: false });
        this.timeline.setPlaying(false);
        this.scene.sim.seekTo(m.frame);
        break;
      }

      case 'camera':
        appStore.patch({ cameraMode: cmd.mode });
        this.scene.setCameraMode(cmd.mode);
        if (cmd.mode !== 'follow') {
          this.scene.freezeTrail();
        } else if (!appStore.state.playing && !appStore.state.recording) {
          // 跟随用于播放中看搬运路径：进入跟随即自动播放
          if (this.scene.sim.frame >= appStore.state.outFrame) {
            this.scene.sim.seekTo(appStore.state.inFrame);
          }
          appStore.patch({ playing: true });
          this.timeline.setPlaying(true);
        }
        break;

      case 'export-json':
        this.exportJSON();
        break;
      case 'export-png':
        this.exportPNG();
        break;
      case 'export-report':
        void this.exportReport();
        break;
      case 'export-video':
        void this.toggleRecording();
        break;
    }
  }

  // ------------------------------------------------------------- 框选回调

  private handleRegionDrawn(rect: RegionRect): void {
    const s = appStore.state;
    const index = s.regions.length;
    const color = regionColor(index);
    const region: DensityRegion = {
      id: nextId('reg'),
      name: `密度区 ${index + 1}`,
      ...rect,
      density: 0,
      color,
    };
    appStore.patch({
      regions: [...s.regions, region],
      selectedRegionId: region.id,
      boxSelectMode: false,
    });
    this.scene.addRegionVisual(region);
    this.scene.setBoxMode(false);
    this.scene.applyState(appStore.state);
    document.getElementById('boxBanner')?.classList.remove('show');
    this.toast(`已创建「${region.name}」，可在右侧面板加密 / 疏减密度`);
  }

  // ------------------------------------------------------------- 键盘

  private onKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      this.handle({ type: 'play-toggle' });
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.handle({ type: 'step', dir: -1 });
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.handle({ type: 'step', dir: 1 });
    } else if (e.key === 'Home') {
      this.handle({ type: 'first-frame' });
    } else if (e.key === 'End') {
      this.handle({ type: 'last-frame' });
    } else if (e.key === 'i' || e.key === 'I') {
      this.handle({ type: 'set-in' });
    } else if (e.key === 'o' || e.key === 'O') {
      this.handle({ type: 'set-out' });
    } else if (e.key === 'Escape' && appStore.state.boxSelectMode) {
      this.handle({ type: 'box-mode', on: false });
    } else if (e.key === 'm' || e.key === 'M') {
      document.querySelector<HTMLInputElement>('.marker-add input')?.focus();
    }
  }

  // ------------------------------------------------------------- 导出

  private exportJSON(): void {
    try {
      const text = buildProjectJSON(appStore.state);
      downloadText(`洋流搬运工程数据_${stamp()}.json`, text);
      this.toast('工程 JSON 已导出（曲线 / 区域 / 节点 / 地形参数）');
    } catch (err) {
      this.toast(`JSON 导出失败：${(err as Error).message}`, true);
    }
  }

  private exportPNG(): void {
    try {
      this.scene.render();
      this.scene.canvasElement.toBlob((blob) => {
        if (blob) {
          downloadBlob(`洋流搬运_帧${String(this.scene.sim.frame).padStart(3, '0')}_${stamp()}.png`, blob);
          this.toast('当前帧 PNG 截图已导出');
        }
      }, 'image/png');
    } catch (err) {
      this.toast(`截图失败：${(err as Error).message}`, true);
    }
  }

  private async exportReport(): Promise<void> {
    if (appStore.state.recording) {
      this.toast('正在录制短片，请先结束录制再导出汇报');
      return;
    }
    const s = appStore.state;
    appStore.patch({ playing: false });
    this.timeline.setPlaying(false);
    this.toast('正在逐节点截取关键帧并生成汇报 HTML…');

    try {
      const markers = [...s.markers].sort((a, b) => a.frame - b.frame);
      const shots: ReportShot[] = [];
      for (const m of markers) {
        this.scene.sim.seekTo(m.frame);
        await nextFrame();
        await nextFrame();
        this.scene.render();
        shots.push({ marker: m, dataUrl: this.scene.captureDataUrl() });
      }
      const html = buildReportHTML(appStore.state, shots);
      downloadText(`洋流搬运项目汇报_${stamp()}.html`, html, 'text/html');
      this.toast(`汇报 HTML 已导出（含 ${shots.length} 张关键帧画面与配文，可离线打开）`);
    } catch (err) {
      this.toast(`汇报导出失败：${(err as Error).message}`, true);
    }
  }

  private async toggleRecording(): Promise<void> {
    if (appStore.state.recording || this.recorder) {
      if (!this.recordingFinishing) await this.finishRecording();
      return;
    }
    if (typeof MediaRecorder === 'undefined') {
      this.toast('当前浏览器不支持视频录制，请使用最新版 Chrome / Edge', true);
      return;
    }
    const recorder = new FilmRecorder();
    if (!recorder.supported) {
      this.toast('未找到可用的 WebM/MP4 编码器，请使用 Chrome / Edge', true);
      return;
    }
    this.recorder = recorder;
    this.recordingFinishing = false;
    try {
      recorder.start();
    } catch (err) {
      this.recorder = null;
      this.toast(`录制启动失败：${(err as Error).message}`, true);
      return;
    }
    const s = appStore.state;
    this.scene.sim.seekTo(s.inFrame);
    appStore.patch({ recording: true, playing: true, frame: s.inFrame });
    this.timeline.setPlaying(true);
    this.timeline.setFrame(s.inFrame);
    document.getElementById('recordBadge')?.classList.add('show');
    document.getElementById('recordText')!.textContent =
      `正在录制 ${s.inFrame}–${s.outFrame} 帧（含节点字幕）…`;
    this.toast('开始录制短片：将从入点播放到出点，字幕自动合成');
  }

  private compositeRecordingFrame(): void {
    if (!this.recorder) return;
    const s = appStore.state;
    const f = this.scene.sim.frame;
    // 当前节拍字幕：取不晚于当前帧的最近节点
    const passed = [...s.markers].sort((a, b) => a.frame - b.frame).filter((m) => m.frame <= f);
    const marker = passed[passed.length - 1] ?? [...s.markers].sort((a, b) => a.frame - b.frame)[0];
    const note = marker?.note ?? '';
    this.recorder.composite(this.scene.canvasElement, {
      title: s.projectName,
      note,
      frame: f,
      total: s.totalFrames,
    });
    const rt = document.getElementById('recordText');
    if (rt) rt.textContent = `正在录制 · 帧 ${String(f).padStart(3, '0')}/${s.outFrame}`;
  }

  private async finishRecording(): Promise<void> {
    if (!this.recorder || this.recordingFinishing) return;
    this.recordingFinishing = true;
    appStore.patch({ playing: false });
    this.timeline.setPlaying(false);
    // 留 400ms 让末尾字幕帧进入编码器
    await new Promise((r) => setTimeout(r, 420));
    try {
      const blob = await this.recorder.stop();
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      downloadBlob(`洋流分层搬运短片_${stamp()}.${ext}`, blob);
      this.toast(`短片已导出（${(blob.size / 1024 / 1024).toFixed(1)} MB · ${ext.toUpperCase()}，含关键节点字幕）`);
    } catch (err) {
      this.toast(`录制保存失败：${(err as Error).message}`, true);
    } finally {
      this.recorder = null;
      this.recordingFinishing = false;
      appStore.patch({ recording: false });
      document.getElementById('recordBadge')?.classList.remove('show');
    }
  }

  // ------------------------------------------------------------- 提示

  private toast(message: string, isError = false): void {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.toggle('err', isError);
    el.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
  }
}
