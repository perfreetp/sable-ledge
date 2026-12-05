import paper from 'paper';
import { LAYER_NAMES, type LayerName } from './layers';

/**
 * 单 canvas 的 Paper 引擎封装：独立 PaperScope，管理 project/view/图层、
 * 缩放平移、DPR 与销毁。每个视口一个实例，绝不使用全局 paper.setup 防串扰。
 */
export class ViewEngine {
  readonly scope: paper.PaperScope;
  private layers = new Map<LayerName, paper.Layer>();
  private resizeObserver: ResizeObserver | null = null;
  private wheelHandler: ((e: WheelEvent) => void) | null = null;
  private tool: paper.Tool | null = null;
  /** 当前毫米→像素变换（zoom 只改这个，不 scale 场景 Item） */
  transform = { scale: 1, offsetX: 0, offsetY: 0 };
  onTransformChange?: () => void;

  constructor(private canvas: HTMLCanvasElement) {
    this.scope = new paper.PaperScope();
    this.scope.setup(canvas);
    this.buildLayers();
    this.setupResize();
    this.setupPanZoom();
  }

  private buildLayers() {
    for (const name of LAYER_NAMES) {
      const layer = new this.scope.Layer({ name });
      this.layers.set(name, layer);
    }
  }

  getLayer(name: LayerName): paper.Layer {
    return this.layers.get(name)!;
  }

  /** 清空指定图层（保留图层对象） */
  clearLayer(name: LayerName) {
    const layer = this.layers.get(name);
    if (layer) layer.removeChildren();
  }

  /** 清空全部可重绘图层 */
  clearAll() {
    for (const name of LAYER_NAMES) this.clearLayer(name);
  }

  activateLayer(name: LayerName) {
    this.layers.get(name)!.activate();
  }

  private setupResize() {
    const apply = () => {
      const parent = this.canvas.parentElement;
      if (!parent) return;
      const dpr = window.devicePixelRatio || 1;
      const w = parent.clientWidth;
      const h = parent.clientHeight;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
      this.scope.view!.viewSize = new this.scope.Size(w, h);
      this.scope.view!.update();
    };
    apply();
    this.resizeObserver = new ResizeObserver(apply);
    if (this.canvas.parentElement) this.resizeObserver.observe(this.canvas.parentElement);
  }

  private setupPanZoom() {
    // 滚轮以光标为锚缩放
    this.wheelHandler = (e: WheelEvent) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const anchor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      this.zoomAt(factor, anchor);
    };
    this.canvas.addEventListener('wheel', this.wheelHandler, { passive: false });

    // 拖拽平移
    this.tool = new this.scope.Tool();
    let last: { x: number; y: number } | null = null;
    this.tool.onMouseDrag = (event: paper.ToolEvent) => {
      if (last) {
        const dx = event.point.x - last.x;
        const dy = event.point.y - last.y;
        this.transform.offsetX += dx;
        this.transform.offsetY += dy;
        this.applyTransform();
      }
      last = { x: event.point.x, y: event.point.y };
    };
    this.tool.onMouseUp = () => {
      last = null;
    };
  }

  zoomAt(factor: number, anchorPx: { x: number; y: number }) {
    const t = this.transform;
    const newScale = Math.min(40, Math.max(0.02, t.scale * factor));
    const realFactor = newScale / t.scale;
    const anchorMmX = (anchorPx.x - t.offsetX) / t.scale;
    const anchorMmY = (anchorPx.y - t.offsetY) / t.scale;
    this.transform = {
      scale: newScale,
      offsetX: anchorPx.x - anchorMmX * newScale,
      offsetY: anchorPx.y - anchorMmY * newScale,
    };
    void realFactor;
    this.applyTransform();
  }

  /** 直接设置变换并刷新 */
  setTransform(scale: number, offsetX: number, offsetY: number) {
    this.transform = { scale, offsetX, offsetY };
    this.applyTransform();
  }

  private applyTransform() {
    this.onTransformChange?.();
    this.scope.view!.update();
  }

  /** 让毫米域矩形适应视口 */
  fitBounds(mmBox: { minX: number; minY: number; maxX: number; maxY: number }) {
    const view = this.scope.view!;
    const size = view.viewSize;
    const mmW = mmBox.maxX - mmBox.minX || 1;
    const mmH = mmBox.maxY - mmBox.minY || 1;
    const scale = Math.min((size.width * 0.9) / mmW, (size.height * 0.9) / mmH);
    const cxMm = (mmBox.minX + mmBox.maxX) / 2;
    const cyMm = (mmBox.minY + mmBox.maxY) / 2;
    this.setTransform(scale, size.width / 2 - cxMm * scale, size.height / 2 - cyMm * scale);
  }

  get viewSize() {
    return this.scope.view!.viewSize;
  }

  destroy() {
    if (this.wheelHandler) this.canvas.removeEventListener('wheel', this.wheelHandler);
    this.tool?.remove();
    this.resizeObserver?.disconnect();
    this.scope.project?.remove();
  }
}
