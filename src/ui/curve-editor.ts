/**
 * <cc-curve-editor> —— 基于 SVG 的关键帧曲线控制点编辑器。
 * 支持：拖动控制点（帧 + 取值）、双击空白加点、双击控制点删除、
 * 恢复示例曲线、与时间轴播放头联动显示当前取值。
 */
import type { CurvePoint } from '../core/types';
import { clamp, evalCurve, normalizePoints } from '../core/math';
import { dispatchCommand } from './store';

const VB_W = 320;
const VB_H = 136;
const PAD_L = 36;
const PAD_R = 12;
const PAD_T = 12;
const PAD_B = 22;

export class CurveEditor extends HTMLElement {
  private _points: CurvePoint[] = [];
  private _curveId: 'density' | 'velocity' = 'density';
  private _title = '曲线';
  private _unit = '';
  private _color = '#38bdf8';
  private _min = 0;
  private _max = 100;
  private _total = 240;

  private svg: SVGSVGElement | null = null;
  private playhead: SVGLineElement | null = null;
  private readout: HTMLElement | null = null;
  private dragIndex = -1;
  private frame = 0;

  static get observedAttributes(): string[] {
    return ['curve-id', 'title', 'unit', 'color', 'min', 'max', 'total'];
  }

  connectedCallback(): void {
    this.readAttributes();
    this.render();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) {
      this.readAttributes();
      this.render();
    }
  }

  private readAttributes(): void {
    this._curveId = (this.getAttribute('curve-id') as 'density' | 'velocity') || 'density';
    this._title = this.getAttribute('title') || '曲线';
    this._unit = this.getAttribute('unit') || '';
    this._color = this.getAttribute('color') || '#38bdf8';
    this._min = Number(this.getAttribute('min') ?? 0);
    this._max = Number(this.getAttribute('max') ?? 100);
    this._total = Number(this.getAttribute('total') ?? 240);
  }

  /** 由控制器注入曲线数据（store 变化时） */
  setPoints(points: CurvePoint[]): void {
    this._points = normalizePoints(points).map((p) => ({ ...p }));
    this.draw();
    this.updateReadout();
  }

  /** 时间轴播放头联动 */
  setFrame(f: number): void {
    this.frame = f;
    if (this.playhead) {
      const x = this.xOf(f);
      this.playhead.setAttribute('x1', String(x));
      this.playhead.setAttribute('x2', String(x));
      this.playhead.style.display = '';
    }
    this.updateReadout();
  }

  private updateReadout(): void {
    if (!this.readout) return;
    const v = evalCurve(this._points, this.frame);
    this.readout.textContent = `${v.toFixed(this._curveId === 'velocity' ? 2 : 0)}${this._unit}`;
  }

  private xOf(f: number): number {
    return PAD_L + (clamp(f, 0, this._total) / this._total) * (VB_W - PAD_L - PAD_R);
  }

  private yOf(v: number): number {
    return VB_H - PAD_B - ((clamp(v, this._min, this._max) - this._min) / (this._max - this._min)) * (VB_H - PAD_T - PAD_B);
  }

  private fOfX(x: number): number {
    return clamp(((x - PAD_L) / (VB_W - PAD_L - PAD_R)) * this._total, 0, this._total);
  }

  private vOfY(y: number): number {
    const t = 1 - (y - PAD_T) / (VB_H - PAD_T - PAD_B);
    return clamp(this._min + t * (this._max - this._min), this._min, this._max);
  }

  /** 客户端坐标 → SVG  viewBox 坐标（考虑 meet 缩放与居中） */
  private toSvgCoords(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.svg!.getBoundingClientRect();
    const scale = Math.min(rect.width / VB_W, rect.height / VB_H);
    const offX = (rect.width - VB_W * scale) / 2;
    const offY = (rect.height - VB_H * scale) / 2;
    return {
      x: (clientX - rect.left - offX) / scale,
      y: (clientY - rect.top - offY) / scale,
    };
  }

  private render(): void {
    this.style.setProperty('--curve-color', this._color);
    this.innerHTML = `
      <div class="curve-block">
        <div class="curve-head">
          <span class="curve-title"><span class="cd"></span>${this._title}</span>
          <span class="curve-unit">${this._unit} · ${this._min}~${this._max}</span>
          <span class="spacer"></span>
          <span class="curve-readout"></span>
          <button class="btn btn-ghost btn-sm curve-reset" title="恢复题目示例曲线">↺ 示例</button>
        </div>
        <svg class="curve-svg" viewBox="0 0 ${VB_W} ${VB_H}" preserveAspectRatio="xMidYMid meet">
          <g class="grid"></g>
          <path class="curve-area"></path>
          <path class="curve-line"></path>
          <line class="curve-playhead" stroke="rgba(240,249,255,0.75)" stroke-width="1" stroke-dasharray="3 3" style="display:none"></line>
          <g class="points"></g>
        </svg>
        <div class="curve-hint">拖动控制点塑形 · 双击空白加点 · 双击控制点删除（至少保留 2 点）</div>
      </div>
    `;
    this.svg = this.querySelector('.curve-svg')!;
    this.playhead = this.querySelector('.curve-playhead')!;
    this.readout = this.querySelector('.curve-readout')!;

    this.querySelector('.curve-reset')!.addEventListener('click', () => {
      dispatchCommand({ type: 'curve-reset', id: this._curveId });
    });

    this.svg.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    this.svg.addEventListener('pointermove', (e) => this.onPointerMove(e));
    this.svg.addEventListener('pointerup', (e) => this.onPointerUp(e));
    this.svg.addEventListener('pointercancel', () => this.onPointerUp(null));
    this.svg.addEventListener('dblclick', (e) => this.onDblClick(e));

    this.drawGrid();
    this.draw();
  }

  private drawGrid(): void {
    const grid = this.svg!.querySelector('.grid')!;
    const lines: string[] = [];
    const labels: string[] = [];
    const rows = 4;
    for (let i = 0; i <= rows; i++) {
      const v = this._min + ((this._max - this._min) * i) / rows;
      const y = this.yOf(v);
      lines.push(
        `<line class="grid-line" x1="${PAD_L}" y1="${y}" x2="${VB_W - PAD_R}" y2="${y}"/>`,
      );
      labels.push(
        `<text class="grid-label" x="${PAD_L - 5}" y="${y + 3}" text-anchor="end">${
          this._curveId === 'velocity' ? v.toFixed(1) : Math.round(v)
        }</text>`,
      );
    }
    for (let f = 0; f <= this._total; f += 60) {
      const x = this.xOf(f);
      lines.push(
        `<line class="grid-line" x1="${x}" y1="${PAD_T}" x2="${x}" y2="${VB_H - PAD_B}"/>`,
      );
      labels.push(
        `<text class="grid-label" x="${x}" y="${VB_H - 7}" text-anchor="middle">${f}</text>`,
      );
    }
    grid.innerHTML = lines.join('') + labels.join('');
  }

  private draw(): void {
    if (!this.svg) return;
    const pts = this._points;
    if (pts.length === 0) return;
    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${this.xOf(p.f).toFixed(1)} ${this.yOf(p.v).toFixed(1)}`)
      .join(' ');
    const areaPath =
      `${linePath} L ${this.xOf(pts[pts.length - 1].f).toFixed(1)} ${VB_H - PAD_B} ` +
      `L ${this.xOf(pts[0].f).toFixed(1)} ${VB_H - PAD_B} Z`;
    this.svg.querySelector('.curve-line')!.setAttribute('d', linePath);
    this.svg.querySelector('.curve-area')!.setAttribute('d', areaPath);

    const g = this.svg.querySelector('.points')!;
    g.innerHTML = pts
      .map((p, i) => {
        const x = this.xOf(p.f);
        const y = this.yOf(p.v);
        const dragging = i === this.dragIndex ? ' dragging' : '';
        return `
          <circle class="curve-point-hit" data-i="${i}" cx="${x}" cy="${y}" r="15"></circle>
          <circle class="curve-point${dragging}" data-i="${i}" cx="${x}" cy="${y}" r="5.5"></circle>
        `;
      })
      .join('');
    this.updateReadout();
  }

  private hitPoint(clientX: number, clientY: number): number {
    const { x, y } = this.toSvgCoords(clientX, clientY);
    let best = -1;
    let bestDist = 16; // SVG 单位命中半径
    this._points.forEach((p, i) => {
      const d = Math.hypot(this.xOf(p.f) - x, this.yOf(p.v) - y);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  private onPointerDown(e: PointerEvent): void {
    const i = this.hitPoint(e.clientX, e.clientY);
    if (i >= 0) {
      this.dragIndex = i;
      this.svg!.setPointerCapture(e.pointerId);
      this.draw();
      e.preventDefault();
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.dragIndex < 0) return;
    const { x, y } = this.toSvgCoords(e.clientX, e.clientY);
    const i = this.dragIndex;
    const p = this._points[i];
    const minF = i > 0 ? this._points[i - 1].f + 1 : 0;
    const maxF = i < this._points.length - 1 ? this._points[i + 1].f - 1 : this._total;
    p.f = Math.round(clamp(this.fOfX(x), minF, maxF));
    p.v = clamp(this.vOfY(y), this._min, this._max);
    this.draw();
    e.preventDefault();
  }

  private onPointerUp(e: PointerEvent | null): void {
    if (this.dragIndex < 0) return;
    const i = this.dragIndex;
    this.dragIndex = -1;
    if (e && this.svg?.hasPointerCapture(e.pointerId)) {
      try {
        this.svg.releasePointerCapture(e.pointerId);
      } catch {
        /* noop */
      }
    }
    this.draw();
    void i;
    dispatchCommand({
      type: 'curve-change',
      id: this._curveId,
      points: normalizePoints(this._points),
    });
  }

  private onDblClick(e: MouseEvent): void {
    const i = this.hitPoint(e.clientX, e.clientY);
    const { x, y } = this.toSvgCoords(e.clientX, e.clientY);
    if (i >= 0) {
      if (this._points.length > 2) {
        this._points.splice(i, 1);
        this.draw();
        dispatchCommand({
          type: 'curve-change',
          id: this._curveId,
          points: normalizePoints(this._points),
        });
      }
      return;
    }
    if (this._points.length >= 12) return;
    const f = Math.round(clamp(this.fOfX(x), 0, this._total));
    const v = clamp(this.vOfY(y), this._min, this._max);
    this._points.push({ f, v });
    this._points = normalizePoints(this._points);
    this.draw();
    dispatchCommand({
      type: 'curve-change',
      id: this._curveId,
      points: normalizePoints(this._points),
    });
  }
}

customElements.define('cc-curve-editor', CurveEditor);
