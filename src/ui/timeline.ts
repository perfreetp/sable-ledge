/**
 * <cc-timeline> —— 时间轴：播放控制、可拖动游标、起止帧（入/出点）、
 * 标尺刻度、关键节点标记轨道。所有意图通过 commandBus 发给控制器。
 */
import type { CurvePoint, KeyMarker } from '../core/types';
import { clamp } from '../core/math';
import { dispatchCommand } from './store';

type DragKind = 'scrub' | 'in' | 'out' | null;

export class Timeline extends HTMLElement {
  private frame = 0;
  private total = 240;
  private inFrame = 0;
  private outFrame = 240;
  private playing = false;
  private loop = true;
  private markers: KeyMarker[] = [];
  private selectedMarkerId: string | null = null;
  private drag: DragKind = null;
  private densityPoints: CurvePoint[] = [];
  private velocityPoints: CurvePoint[] = [];

  private wrap: HTMLElement | null = null;
  private playhead: HTMLElement | null = null;
  private timecodeFrame: HTMLElement | null = null;
  private frameInput: HTMLInputElement | null = null;
  private playBtn: HTMLButtonElement | null = null;
  private loopBtn: HTMLButtonElement | null = null;
  private lane: HTMLElement | null = null;
  private ruler: HTMLElement | null = null;
  private strip: SVGSVGElement | null = null;
  private stripLine: SVGLineElement | null = null;

  connectedCallback(): void {
    this.render();
  }

  private pct(f: number): number {
    return (clamp(f, 0, this.total) / this.total) * 100;
  }

  setFrame(f: number): void {
    this.frame = Math.round(f);
    if (this.playhead) this.playhead.style.left = `${this.pct(this.frame)}%`;
    if (this.stripLine) {
      this.stripLine.setAttribute('x1', String(this.frame));
      this.stripLine.setAttribute('x2', String(this.frame));
    }
    if (this.timecodeFrame) this.timecodeFrame.textContent = String(this.frame).padStart(3, '0');
    const tcTime = this.querySelector('.tc-time');
    if (tcTime) tcTime.textContent = `${(this.frame / 30).toFixed(1)}s`;
    if (this.frameInput && document.activeElement !== this.frameInput) {
      this.frameInput.value = String(this.frame);
    }
  }

  setPlaying(p: boolean): void {
    this.playing = p;
    if (this.playBtn) {
      this.playBtn.innerHTML = p ? '❚❚' : '▶';
      this.playBtn.title = p ? '暂停（空格）' : '播放（空格）';
    }
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
    this.loopBtn?.classList.toggle('active', loop);
  }

  setRange(inFrame: number, outFrame: number): void {
    this.inFrame = inFrame;
    this.outFrame = outFrame;
    this.renderRange();
  }

  setMarkers(markers: KeyMarker[], selectedId: string | null = null): void {
    this.markers = markers;
    this.selectedMarkerId = selectedId;
    this.renderMarkers();
  }

  /** 注入两条关键帧曲线，在轨道底部绘制迷你缩略条 */
  setCurves(density: CurvePoint[], velocity: CurvePoint[]): void {
    this.densityPoints = density.map((p) => ({ ...p }));
    this.velocityPoints = velocity.map((p) => ({ ...p }));
    this.renderStrip();
  }

  private stripY(v: number, min: number, max: number): number {
    return 25 - ((clamp(v, min, max) - min) / (max - min)) * 21;
  }

  private renderStrip(): void {
    if (!this.strip) return;
    const toPoints = (pts: CurvePoint[], min: number, max: number): string =>
      pts.map((p) => `${p.f},${this.stripY(p.v, min, max).toFixed(1)}`).join(' ');
    this.strip.innerHTML = `
      <polyline points="${toPoints(this.densityPoints, 0, 100)}" fill="none"
        stroke="#34d399" stroke-width="1.6" vector-effect="non-scaling-stroke" opacity="0.95"/>
      <polyline points="${toPoints(this.velocityPoints, 0.5, 1.8)}" fill="none"
        stroke="#f59e0b" stroke-width="1.6" vector-effect="non-scaling-stroke" opacity="0.95"/>
      <line class="strip-play" x1="${this.frame}" y1="0" x2="${this.frame}" y2="26"
        stroke="rgba(240,249,255,0.55)" stroke-width="1" vector-effect="non-scaling-stroke"/>
    `;
    this.stripLine = this.strip.querySelector('.strip-play');
  }

  private frameFromEventX(clientX: number): number {
    const rect = this.wrap!.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return Math.round(ratio * this.total);
  }

  private dispatchSeek(clientX: number): void {
    dispatchCommand({ type: 'seek', frame: this.frameFromEventX(clientX) });
  }

  private render(): void {
    this.innerHTML = `
      <div class="tl-controls">
        <button class="tl-btn" data-act="first" title="回到首帧 (Home)">⏮</button>
        <button class="tl-btn" data-act="prev" title="上一帧 (←)">◀</button>
        <button class="tl-btn play" data-act="play" title="播放/暂停（空格）">▶</button>
        <button class="tl-btn" data-act="next" title="下一帧 (→)">▶</button>
        <button class="tl-btn" data-act="last" title="跳到末帧 (End)">⏭</button>
        <span class="tl-timecode"><b class="tc-frame">000</b><span class="sep">/</span>${this.total} 帧 · 30fps · <span class="tc-time">00.0s</span></span>
        <input class="tl-frameinput" type="number" min="0" max="${this.total}" value="0" title="直接输入帧号" />
        <button class="btn btn-sm btn-ghost" data-act="set-in" title="把当前帧设为入点（I）">设入点</button>
        <button class="btn btn-sm btn-ghost" data-act="set-out" title="把当前帧设为出点（O）">设出点</button>
        <button class="tl-btn active" data-act="loop" title="循环播放入点—出点区间">↻</button>
        <span class="tl-spacer"></span>
        <span class="tl-label-chip"><i style="background:var(--violet)"></i>关键节点</span>
        <span class="tl-label-chip"><i style="background:#7dd3fc"></i>入/出点区间</span>
      </div>
      <div class="tl-track-wrap" ref="track">
        <div class="tl-ruler"></div>
        <div class="tl-lane"></div>
        <svg class="tl-curves-strip" viewBox="0 0 240 26" preserveAspectRatio="none" aria-hidden="true"></svg>
        <div class="tl-playhead"></div>
      </div>
      <div class="tl-footer-hint">
        <span>拖动游标预览 · 双击曲线加点 · 框选地形区域可增减密度</span>
        <span>空格 播放/暂停 · ←/→ 逐帧 · I/O 设出入点 · M 在当前帧加节点</span>
      </div>
    `;

    this.wrap = this.querySelector('.tl-track-wrap')!;
    this.ruler = this.querySelector('.tl-ruler')!;
    this.lane = this.querySelector('.tl-lane')!;
    this.playhead = this.querySelector('.tl-playhead')!;
    this.strip = this.querySelector('.tl-curves-strip') as SVGSVGElement;
    this.timecodeFrame = this.querySelector('.tc-frame')!;
    this.frameInput = this.querySelector('.tl-frameinput') as HTMLInputElement;
    this.playBtn = this.querySelector('[data-act="play"]') as HTMLButtonElement;
    this.loopBtn = this.querySelector('[data-act="loop"]') as HTMLButtonElement;

    this.renderRuler();
    this.renderRange();
    this.renderMarkers();
    this.setFrame(this.frame);
    this.setPlaying(this.playing);
    this.setLoop(this.loop);

    // 控制按钮
    this.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        switch (act) {
          case 'play':
            dispatchCommand({ type: 'play-toggle' });
            break;
          case 'prev':
            dispatchCommand({ type: 'step', dir: -1 });
            break;
          case 'next':
            dispatchCommand({ type: 'step', dir: 1 });
            break;
          case 'first':
            dispatchCommand({ type: 'first-frame' });
            break;
          case 'last':
            dispatchCommand({ type: 'last-frame' });
            break;
          case 'set-in':
            dispatchCommand({ type: 'set-in' });
            break;
          case 'set-out':
            dispatchCommand({ type: 'set-out' });
            break;
          case 'loop':
            dispatchCommand({ type: 'toggle-loop' });
            break;
        }
      });
    });

    this.frameInput.addEventListener('change', () => {
      const v = clamp(Math.round(Number(this.frameInput!.value) || 0), 0, this.total);
      dispatchCommand({ type: 'seek', frame: v });
    });
    this.frameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.frameInput!.blur();
    });

    // 轨道指针交互
    this.wrap.addEventListener('pointerdown', (e) => this.onTrackPointerDown(e));
    this.wrap.addEventListener('pointermove', (e) => this.onTrackPointerMove(e));
    this.wrap.addEventListener('pointerup', (e) => this.onTrackPointerUp(e));
    this.wrap.addEventListener('pointercancel', () => this.endDrag());
  }

  private renderRuler(): void {
    if (!this.ruler) return;
    const ticks: string[] = [];
    for (let f = 0; f <= this.total; f += 10) {
      const major = f % 40 === 0;
      const x = this.pct(f);
      ticks.push(`<div class="tl-tick ${major ? 'major' : ''}" style="left:${x}%"></div>`);
      if (major) {
        ticks.push(
          `<div class="tl-tick-label" style="left:${x}%">${f}</div>`,
        );
      }
    }
    this.ruler.innerHTML = ticks.join('');
  }

  private renderRange(): void {
    if (!this.lane) return;
    const inP = this.pct(this.inFrame);
    const outP = this.pct(this.outFrame);
    this.lane.innerHTML = `
      <div class="tl-io-shade" style="left:0;width:${inP}%"></div>
      <div class="tl-io-shade" style="left:${outP}%;right:0;width:auto"></div>
      <div class="tl-io-range" style="left:${inP}%;width:${Math.max(0, outP - inP)}%"></div>
      <div class="tl-io-handle" data-handle="in" data-label="入 ${this.inFrame}" style="left:${inP}%"></div>
      <div class="tl-io-handle" data-handle="out" data-label="出 ${this.outFrame}" style="left:${outP}%"></div>
      <div class="tl-marker-layer" style="position:absolute;inset:0;pointer-events:none"></div>
    `;
    const layer = this.lane.querySelector('.tl-marker-layer')!;
    layer.innerHTML = this.markers
      .map(
        (m) => `
        <button class="tl-marker ${m.id === this.selectedMarkerId ? 'selected' : ''}"
          data-marker="${m.id}" style="left:${this.pct(m.frame)}%"
          title="帧 ${m.frame}：${m.note.replace(/"/g, '&quot;')}"
          aria-label="关键节点 ${m.frame}"></button>`,
      )
      .join('');
    layer.querySelectorAll<HTMLButtonElement>('.tl-marker').forEach((b) => {
      b.style.pointerEvents = 'auto';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        dispatchCommand({ type: 'marker-seek', id: b.dataset.marker! });
      });
    });

    // 时间码秒数
    const tcTime = this.querySelector('.tc-time');
    if (tcTime) tcTime.textContent = `${(this.frame / 30).toFixed(1)}s`;
  }

  private renderMarkers(): void {
    if (!this.lane) return;
    this.renderRange();
    this.setFrame(this.frame);
  }

  private onTrackPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    const handle = target.closest<HTMLElement>('.tl-io-handle');
    if (handle) {
      this.drag = handle.dataset.handle === 'in' ? 'in' : 'out';
      this.wrap!.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (target.closest('.tl-marker')) return; // 标记按钮自己处理 click
    this.drag = 'scrub';
    this.wrap!.setPointerCapture(e.pointerId);
    this.dispatchSeek(e.clientX);
    e.preventDefault();
  }

  private onTrackPointerMove(e: PointerEvent): void {
    if (!this.drag) return;
    const f = this.frameFromEventX(e.clientX);
    if (this.drag === 'scrub') {
      dispatchCommand({ type: 'seek', frame: f });
    } else {
      dispatchCommand({ type: 'range-drag', which: this.drag, frame: f });
    }
  }

  private onTrackPointerUp(e: PointerEvent): void {
    if (this.drag === 'scrub') this.dispatchSeek(e.clientX);
    this.endDrag();
  }

  private endDrag(): void {
    this.drag = null;
  }
}

customElements.define('cc-timeline', Timeline);
