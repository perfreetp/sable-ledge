// 平面页 Paper.js 矢量场景：河段底图、等深线、航道/取水口避让、品种斑块、
// 断面线、原因标注；支持缩放/平移、斑块顶点拖拽回写 store（驱动断面核算）。
import { onCleanup, onMount, createEffect } from 'solid-js';
import paper from 'paper';
import type { PlanSceneApi } from '../pages/PlanPage';
import { state, commitPatchPoints, selectPatch, selectVacancy, selectSection } from '../state';
import { INTAKES, SECTIONS, channelAvoidEdgePoints, channelEdgePoints, centerlinePoint, localToPlan, RIVER_LENGTH } from '../geo/river';
import { terrainZ } from '../geo/engine';
import type { Patch, Vec } from '../types';

const P: any = paper; // Paper 类型声明较复杂，场景内按 any 使用（构建走 esbuild）

function shade(hex: string, amt: number): string {
  const h = hex.replace('#', '');
  const num = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  let r = (num >> 16) & 255;
  let g = (num >> 8) & 255;
  let b = num & 255;
  r = Math.round(Math.max(0, Math.min(255, r + 255 * amt)));
  g = Math.round(Math.max(0, Math.min(255, g + 255 * amt)));
  b = Math.round(Math.max(0, Math.min(255, b + 255 * amt)));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/** 数学米坐标 → Paper 屏幕工程坐标（y 翻转，使左岸/北朝上） */
const sp = (p: Vec) => new P.Point(p.x, -p.y);
const toMath = (pt: any): Vec => ({ x: pt.x, y: -pt.y });

interface DragState {
  mode: 'vertex' | 'pan';
  patchId?: string;
  index?: number;
  lastX: number;
  lastY: number;
}

class PlanScene {
  canvas: HTMLCanvasElement;
  scope: any;
  host: HTMLElement;
  layers: Record<string, any> = {};
  patchPaths = new Map<string, any>();
  handleCircles: any[] = [];
  handlePoints: any[] = [];
  ro: ResizeObserver | null = null;
  drag: DragState | null = null;
  private wheelHandler: (e: WheelEvent) => void;
  private downHandler: (e: PointerEvent) => void;
  private moveHandler: (e: PointerEvent) => void;
  private upHandler: (e: PointerEvent) => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.host = canvas.parentElement as HTMLElement;
    this.scope = new P.PaperScope();
    this.scope.setup(canvas);

    const layerNames = ['land', 'river', 'contour', 'section', 'avoid', 'patch', 'label', 'handle'];
    for (const name of layerNames) this.layers[name] = new this.scope.Layer();

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.host);
    this.resize();

    this.wheelHandler = (e) => this.onWheel(e);
    this.downHandler = (e) => this.onPointerDown(e);
    this.moveHandler = (e) => this.onPointerMove(e);
    this.upHandler = (e) => this.onPointerUp(e);
    canvas.addEventListener('wheel', this.wheelHandler, { passive: false });
    canvas.addEventListener('pointerdown', this.downHandler);
    window.addEventListener('pointermove', this.moveHandler);
    window.addEventListener('pointerup', this.upHandler);
  }

  resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.scope.view.viewSize = new P.Size(w, h);
  }

  dispose(): void {
    this.ro?.disconnect();
    this.canvas.removeEventListener('wheel', this.wheelHandler);
    this.canvas.removeEventListener('pointerdown', this.downHandler);
    window.removeEventListener('pointermove', this.moveHandler);
    window.removeEventListener('pointerup', this.upHandler);
  }

  private clearLayer(name: string): void {
    const l = this.layers[name];
    while (l.children.length) l.children[0].remove();
  }

  private viewPoint(e: PointerEvent | WheelEvent): { vx: number; vy: number; pt: any } {
    const rect = this.canvas.getBoundingClientRect();
    const vx = (e as MouseEvent).clientX - rect.left;
    const vy = (e as MouseEvent).clientY - rect.top;
    const pt = this.scope.view.viewToProject(new P.Point(vx, vy));
    return { vx, vy, pt };
  }

  zoomBy(f: number): void {
    const v = this.scope.view;
    v.zoom = Math.max(0.15, Math.min(8, v.zoom * f));
  }

  private zoomAt(vx: number, vy: number, factor: number): void {
    const v = this.scope.view;
    const before = v.viewToProject(new P.Point(vx, vy));
    const nz = Math.max(0.15, Math.min(8, v.zoom * factor));
    v.zoom = nz;
    const size = v.viewSize;
    v.center = new P.Point(
      before.x - (vx - size.width / 2) / nz,
      before.y - (vy - size.height / 2) / nz,
    );
  }

  focusPoint(p: Vec, zoom = 2.4): void {
    const v = this.scope.view;
    v.zoom = zoom;
    v.center = sp(p);
  }

  focusPatch(id: string): void {
    const patch = state.patches.find((p) => p.id === id);
    if (!patch || patch.points.length === 0) return;
    const xs = patch.points.map((p) => p.x);
    const ys = patch.points.map((p) => -p.y);
    const minX = Math.min(...xs); const maxX = Math.max(...xs);
    const minY = Math.min(...ys); const maxY = Math.max(...ys);
    const cw = this.host.clientWidth || 1000;
    const ch = this.host.clientHeight || 700;
    const z = Math.max(0.8, Math.min(4, Math.min(cw / (maxX - minX + 160), ch / (maxY - minY + 160))));
    this.scope.view.zoom = z;
    this.scope.view.center = new P.Point((minX + maxX) / 2, (minY + maxY) / 2);
  }

  computeBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const eat = (x: number, yScreen: number, m = 0) => {
      minX = Math.min(minX, x - m); maxX = Math.max(maxX, x + m);
      minY = Math.min(minY, yScreen - m); maxY = Math.max(maxY, yScreen + m);
    };
    for (let s = 0; s <= RIVER_LENGTH; s += 8) {
      const c = centerlinePoint(s);
      eat(c.x, -c.y, 46);
    }
    for (const intake of INTAKES) eat(intake.point.x, -intake.point.y, intake.radius + 18);
    for (const p of state.patches) for (const q of p.points) eat(q.x, -q.y, 4);
    return { minX, maxX, minY, maxY };
  }

  fit(): void {
    const b = this.computeBounds();
    const cw = this.host.clientWidth || 1000;
    const ch = this.host.clientHeight || 700;
    const bw = b.maxX - b.minX;
    const bh = b.maxY - b.minY;
    const z = Math.max(0.12, Math.min(4, Math.min(cw / (bw + 90), ch / (bh + 90))));
    this.scope.view.zoom = z;
    this.scope.view.center = new P.Point((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
  }

  // ---------- 场景构建 ----------
  rebuild(): void {
    (Object.keys(this.layers) as string[]).forEach((k) => this.clearLayer(k));
    this.patchPaths.clear();
    this.handleCircles = [];
    this.handlePoints = [];
    this.drawLandAndRiver();
    if (state.showContours) this.drawContours();
    this.drawSections();
    if (state.showAvoid) this.drawAvoid();
    this.drawPatches();
    if (state.showPatchLabels) this.drawPatchLabels();
    this.drawSelectionHandles();
  }

  private drawLandAndRiver(): void {
    const L = this.layers.land;
    // 陆地底色（超大矩形，随相机移动）
    const land = new this.scope.Path.Rectangle(new this.scope.Rectangle(-4000, -4000, 8000, 8000));
    land.fillColor = new this.scope.Color('#ecf1e6');
    L.addChild(land);

    const R = this.layers.river;
    // 设计水位下的河面（由各断面地形与设计水位交点放样）
    const leftEdge: Vec[] = [];
    const rightEdge: Vec[] = [];
    for (const sec of SECTIONS) {
      const roots: number[] = [];
      const t = sec.terrain;
      for (let i = 0; i < t.length - 1; i++) {
        const a = t[i]; const b = t[i + 1];
        const zt = state.designLevel;
        if ((a.z - zt) * (b.z - zt) <= 0 && Math.abs(b.z - a.z) > 1e-9) {
          roots.push(a.u + ((zt - a.z) / (b.z - a.z)) * (b.u - a.u));
        }
      }
      const l = roots.filter((u) => u > 0.3);
      const r = roots.filter((u) => u < -0.3);
      if (l.length) leftEdge.push(localToPlan(sec.station, Math.min(...l)));
      if (r.length) rightEdge.push(localToPlan(sec.station, Math.max(...r)));
    }
    if (leftEdge.length >= 2 && rightEdge.length >= 2) {
      const riverPts = [...leftEdge.map(sp), ...[...rightEdge].reverse().map(sp)];
      const river = new this.scope.Path({ segments: riverPts, closed: true });
      river.fillColor = new this.scope.Color('#c9e4f1');
      river.strokeColor = new this.scope.Color('#8fbdd2');
      river.strokeWidth = 1.6;
      river.join = 'round';
      R.addChild(river);
    }

    // 航道走廊（航道边线之间）
    const chL = channelEdgePoints(1).map(sp);
    const chR = [...channelEdgePoints(-1)].reverse().map(sp);
    const channel = new this.scope.Path({ segments: [...chL, ...chR], closed: true });
    channel.fillColor = new this.scope.Color('#9ec9e2');
    channel.fillColor.alpha = 0.55;
    channel.strokeColor = new this.scope.Color('#2f7196');
    channel.strokeWidth = 1.6;
    R.addChild(channel);

    // 河心线
    const clPts: any[] = [];
    for (let s = 0; s <= RIVER_LENGTH; s += 6) clPts.push(sp(centerlinePoint(s)));
    const cl = new this.scope.Path({ segments: clPts });
    cl.strokeColor = new this.scope.Color('#1d5d80');
    cl.strokeWidth = 1.4;
    cl.dashArray = [12, 7];
    R.addChild(cl);

    // 航道退让控制线（航道边线 + 2m 退让）
    for (const side of [1, -1] as const) {
      const pts = channelAvoidEdgePoints(side).map(sp);
      const line = new this.scope.Path({ segments: pts });
      line.strokeColor = new this.scope.Color('#b45309');
      line.strokeWidth = 1.3;
      line.dashArray = [8, 6];
      line.opacity = 0.85;
      R.addChild(line);
    }
  }

  private drawContours(): void {
    const L = this.layers.contour;
    for (const c of state.contours) {
      if (c.points.length < 2) continue;
      const path = new this.scope.Path({ segments: c.points.map(sp) });
      path.strokeColor = new this.scope.Color('#6f9bb0');
      path.strokeWidth = 1;
      path.dashArray = [5, 4];
      path.opacity = 0.75;
      L.addChild(path);
      // 等深线标注（取中点）
      if (state.showLabels) {
        const mid = c.points[Math.floor(c.points.length / 2)];
        const txt = new this.scope.PointText({
          point: sp(mid).add(new P.Point(4 / this.scope.view.zoom, -4 / this.scope.view.zoom)),
          content: `${c.depth.toFixed(1)}m`,
          fontFamily: '"Microsoft YaHei",sans-serif',
          fontSize: this.px(10),
          fillColor: new this.scope.Color('#4d7c8f'),
        });
        txt.opacity = 0.9;
        L.addChild(txt);
      }
    }
  }

  private drawSections(): void {
    const L = this.layers.section;
    for (const sec of SECTIONS) {
      const active = sec.id === state.sectionId;
      const a = sp(localToPlan(sec.station, -47));
      const b = sp(localToPlan(sec.station, 47));
      const line = new this.scope.Path({ segments: [a, b] });
      line.strokeColor = new this.scope.Color(active ? '#0f766e' : '#64748b');
      line.strokeWidth = active ? 2.6 : 1.2;
      line.dashArray = active ? [] : [4, 4];
      line.opacity = active ? 1 : 0.8;
      L.addChild(line);

      // 加宽的透明命中线，点击跳转断面页
      const hit = new this.scope.Path({ segments: [a, b] });
      hit.strokeColor = 'rgba(0,0,0,0)';
      hit.strokeWidth = 18;
      hit.data = { kind: 'section', id: sec.id };
      L.addChild(hit);

      const labelPos = sp(localToPlan(sec.station, 49));
      if (state.showLabels) {
        const txt = new this.scope.PointText({
          point: labelPos,
          content: sec.id,
          fontFamily: '"Microsoft YaHei",sans-serif',
          fontSize: this.px(active ? 13 : 11),
          fontWeight: active ? 800 : 600,
          fillColor: new this.scope.Color(active ? '#0f766e' : '#334155'),
          justify: 'center',
        });
        L.addChild(txt);
      }
    }
  }

  /** 屏幕恒定字号 → Paper 工程单位（文字不随缩放变得过大/过小） */
  private px(screenPx: number): number {
    return screenPx / Math.max(0.05, this.scope.view.zoom);
  }

  private makeChip(text: string, center: any, color: string, layer: any, screenFontPx = 11): any {
    const k = 1 / Math.max(0.05, this.scope.view.zoom);
    const t = new this.scope.PointText({
      point: center,
      content: text,
      fontFamily: '"Microsoft YaHei","PingFang SC",sans-serif',
      fontSize: this.px(screenFontPx),
      fontWeight: 700,
      fillColor: new this.scope.Color('#ffffff'),
      justify: 'center',
    });
    const bounds = t.bounds;
    const padX = 7 * k;
    const padY = 3.5 * k;
    const rect = new this.scope.Path.Rectangle({
      rectangle: new this.scope.Rectangle(bounds.x - padX, bounds.y - padY, bounds.width + padX * 2, bounds.height + padY * 2),
      radius: 6 * k,
      fillColor: new this.scope.Color(color),
      opacity: 0.94,
    });
    layer.addChild(rect);
    layer.addChild(t);
    return { rect, text: t };
  }

  private drawAvoid(): void {
    const L = this.layers.avoid;
    for (const intake of INTAKES) {
      const c = sp(intake.point);
      // 保护范围圆
      const circle = new this.scope.Path.Circle({
        center: c,
        radius: intake.radius,
        fillColor: new this.scope.Color('#b91c1c'),
      });
      circle.fillColor.alpha = 0.07;
      circle.strokeColor = new this.scope.Color('#b91c1c');
      circle.strokeWidth = 2;
      circle.dashArray = [8, 5];
      L.addChild(circle);

      // 取水口设施标记
      const box = new this.scope.Path.Rectangle({
        rectangle: new this.scope.Rectangle(c.x - 4.5, c.y - 4.5, 9, 9),
        fillColor: new this.scope.Color('#b91c1c'),
        strokeColor: '#fff',
        strokeWidth: 1.5,
      });
      box.data = { kind: 'vacancy', id: `V-${intake.id}` };
      L.addChild(box);
      const dot = new this.scope.Path.Circle({ center: c, radius: 2.2, fillColor: '#fff' });
      L.addChild(dot);

      if (state.showLabels) {
        this.makeChip(
          `${intake.name} · R=${intake.radius}m 保护带`,
          new P.Point(c.x, c.y - intake.radius - 16 / this.scope.view.zoom),
          '#b91c1c',
          L,
          11.5,
        );
      }
    }

    // 留空原因标记（state.vacancies）
    for (const v of state.vacancies) {
      if (v.kind === 'intake') continue; // 取水口已由圆+chip表达
      const c = sp(v.point);
      const color = v.kind === 'channel' ? '#0369a1' : '#b45309';
      const diamond = new this.scope.Path({
        segments: [
          new P.Point(c.x, c.y - 7), new P.Point(c.x + 7, c.y),
          new P.Point(c.x, c.y + 7), new P.Point(c.x - 7, c.y),
        ],
        closed: true,
        fillColor: new this.scope.Color(color),
        strokeColor: '#fff',
        strokeWidth: 1.6,
      });
      diamond.data = { kind: 'vacancy', id: v.id };
      L.addChild(diamond);
      const short = v.kind === 'channel' ? '航道边界 · 退让 2.0m 留空' : v.reason.slice(0, 14);
      if (state.showLabels) {
        const short = v.kind === 'channel' ? '航道退让 2.0m' : v.reason.slice(0, 12);
        this.makeChip(short, new P.Point(c.x, c.y - 18 / this.scope.view.zoom), color, L, 10.5);
      }
    }

    // 选中留空高亮
    if (state.selectedVacancyId) {
      const v = state.vacancies.find((x) => x.id === state.selectedVacancyId);
      if (v) {
        const c = sp(v.point);
        const ring = new this.scope.Path.Circle({ center: c, radius: 13, strokeColor: new this.scope.Color('#0f766e'), strokeWidth: 2.5 });
        ring.dashArray = [4, 3];
        L.addChild(ring);
      }
    }
  }

  private drawPatches(): void {
    const L = this.layers.patch;
    for (const patch of state.patches) {
      const sp2 = state.species.find((s) => s.id === patch.speciesId);
      if (!sp2 || !sp2.visible) continue;
      const path = new this.scope.Path({
        segments: patch.points.map(sp),
        closed: true,
        fillColor: new this.scope.Color(sp2.color),
        strokeColor: new this.scope.Color(shade(sp2.color, -0.28)),
        strokeWidth: state.selectedPatchId === patch.id ? 2.6 : 1.1,
        strokeJoin: 'round',
      });
      path.fillColor.alpha = state.selectedPatchId === patch.id ? 0.88 : 0.74;
      path.data = { kind: 'patch', id: patch.id };
      L.addChild(path);
      this.patchPaths.set(patch.id, path);
    }
  }

  private drawPatchLabels(): void {
    const L = this.layers.label;
    // 1) 选中斑块：彩色 chip 标注
    if (state.selectedPatchId) {
      const patch = state.patches.find((p) => p.id === state.selectedPatchId);
      const sp2 = patch ? state.species.find((s) => s.id === patch.speciesId) : null;
      if (patch && sp2 && sp2.visible) {
        const cx = patch.points.reduce((s, p) => s + p.x, 0) / patch.points.length;
        const cy = patch.points.reduce((s, p) => s + p.y, 0) / patch.points.length;
        this.makeChip(`${sp2.name} · 拖拽顶点改边界`, new P.Point(cx, -cy), sp2.color, L, 12);
      }
    }
    // 2) 图层开关开启时：每个品种 × 每岸只在最长斑块上放一个主标签 chip，避免满图文字叠压
    if (!state.showPatchLabels) return;
    const groups = new Map<string, { patch: Patch; sp: any }>();
    for (const patch of state.patches) {
      const sp2 = state.species.find((s) => s.id === patch.speciesId);
      if (!sp2 || !sp2.visible) continue;
      const key = `${patch.speciesId}|${patch.side}`;
      const cur = groups.get(key);
      if (!cur || patch.area > cur.patch.area) groups.set(key, { patch, sp: sp2 });
    }
    for (const { patch, sp } of groups.values()) {
      const cx = patch.points.reduce((s, p) => s + p.x, 0) / patch.points.length;
      const cy = patch.points.reduce((s, p) => s + p.y, 0) / patch.points.length;
      this.makeChip(sp.name, new P.Point(cx, -cy), sp.color, L, 12);
    }
  }

  private drawSelectionHandles(): void {
    this.handleCircles = [];
    this.handlePoints = [];
    const id = state.selectedPatchId;
    if (!id) return;
    const path = this.patchPaths.get(id);
    if (!path) return;
    const hr = 5 / this.scope.view.zoom; // 屏幕恒定约 5px
    path.bringToFront();
    for (let i = 0; i < path.segments.length; i++) {
      const pt = path.segments[i].point;
      const h = new this.scope.Path.Circle({
        center: pt,
        radius: hr,
        fillColor: new this.scope.Color('#ffffff'),
        strokeColor: new this.scope.Color('#0f766e'),
        strokeWidth: 1.6 / this.scope.view.zoom,
      });
      this.layers.handle.addChild(h);
      this.handleCircles.push(h);
      this.handlePoints.push(pt);
    }
  }

  // ---------- 指针交互 ----------
  private findData(item: any, key: string): any {
    let cur = item;
    while (cur) {
      if (cur.data && cur.data[key]) return cur.data;
      cur = cur.parent;
    }
    return null;
  }

  private hitInteractive(pt: any): { kind: string; id: string } | null {
    const hit = this.scope.project.hitTest(pt, { fill: true, stroke: true, tolerance: 10 });
    if (!hit) return null;
    const data = this.findData(hit.item, 'kind');
    return data && data.id ? data : null;
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const vx = e.clientX - rect.left;
    const vy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    this.zoomAt(vx, vy, factor);
  }

  private onPointerDown(e: PointerEvent): void {
    const { vx, vy, pt } = this.viewPoint(e);
    this.canvas.setPointerCapture?.(e.pointerId);

    // 1) 选中斑块的顶点手柄
    if (state.selectedPatchId && this.handleCircles.length) {
      const view = this.scope.view;
      for (let i = 0; i < this.handlePoints.length; i++) {
        const sv = view.projectToView(this.handlePoints[i]);
        if (Math.hypot(sv.x - vx, sv.y - vy) <= 13) {
          this.drag = { mode: 'vertex', patchId: state.selectedPatchId, index: i, lastX: vx, lastY: vy };
          this.canvas.style.cursor = 'grabbing';
          return;
        }
      }
    }

    // 2) 交互要素命中
    const data = this.hitInteractive(pt);
    if (data) {
      if (data.kind === 'patch') {
        selectPatch(data.id);
        this.drag = null;
        return;
      }
      if (data.kind === 'vacancy') {
        selectVacancy(data.id);
        return;
      }
      if (data.kind === 'section') {
        selectSection(data.id); // 跳回断面页
        return;
      }
    }

    // 3) 空白 → 平移
    this.drag = { mode: 'pan', lastX: vx, lastY: vy };
    this.canvas.style.cursor = 'grabbing';
  }

  private onPointerMove(e: PointerEvent): void {
    const { vx, vy, pt } = this.viewPoint(e);
    if (this.drag?.mode === 'vertex' && this.drag.patchId && this.drag.index !== undefined) {
      const path = this.patchPaths.get(this.drag.patchId);
      if (path) {
        const i = this.drag.index;
        path.segments[i].point = new P.Point(pt.x, pt.y);
        // 重建该手柄
        if (this.handleCircles[i]) {
          this.handleCircles[i].remove();
          const hr = 5 / this.scope.view.zoom;
          const h = new this.scope.Path.Circle({
            center: path.segments[i].point,
            radius: hr,
            fillColor: new this.scope.Color('#ffffff'),
            strokeColor: new this.scope.Color('#0f766e'),
            strokeWidth: 1.6 / this.scope.view.zoom,
          });
          this.layers.handle.addChild(h);
          this.handleCircles[i] = h;
          this.handlePoints[i] = path.segments[i].point;
        }
        const pts = path.segments.map((s: any) => toMath(s.point));
        commitPatchPoints(this.drag.patchId, pts);
      }
      return;
    }
    if (this.drag?.mode === 'pan') {
      const dx = vx - this.drag.lastX;
      const dy = vy - this.drag.lastY;
      const z = this.scope.view.zoom;
      this.scope.view.center = new P.Point(
        this.scope.view.center.x - dx / z,
        this.scope.view.center.y - dy / z,
      );
      this.drag.lastX = vx;
      this.drag.lastY = vy;
      return;
    }
    // 悬停光标
    if (e.buttons === 0) {
      let cursor = 'grab';
      if (state.selectedPatchId && this.handleCircles.length) {
        const view = this.scope.view;
        for (const hp of this.handlePoints) {
          const sv = view.projectToView(hp);
          if (Math.hypot(sv.x - vx, sv.y - vy) <= 13) { cursor = 'pointer'; break; }
        }
      }
      if (cursor === 'grab') {
        const data = this.hitInteractive(pt);
        if (data) cursor = 'pointer';
      }
      this.canvas.style.cursor = cursor;
    }
  }

  private onPointerUp(e: PointerEvent): void {
    if (this.drag?.mode === 'vertex' && this.drag.patchId) {
      // 拖拽结束：确保 store 与路径一致
      const path = this.patchPaths.get(this.drag.patchId);
      if (path) commitPatchPoints(this.drag.patchId, path.segments.map((s: any) => toMath(s.point)));
    }
    this.drag = null;
    this.canvas.style.cursor = 'grab';
    try {
      this.canvas.releasePointerCapture?.(e.pointerId);
    } catch {
      /* noop */
    }
  }
}

export default function PlanCanvas(props: { onReady?: (api: PlanSceneApi) => void }) {
  let canvasEl: HTMLCanvasElement | null = null;
  let scene: PlanScene | null = null;

  onMount(() => {
    if (!canvasEl) return;
    scene = new PlanScene(canvasEl);
    scene.fit(); // 先定相机缩放，文字字号按该缩放反算为屏幕恒定尺寸
    scene.rebuild();
    // 调试 / E2E 桥
    (window as any).__planScene = scene;
    (window as any).__river = { SECTIONS, INTAKES };
    props.onReady?.({
      fit: () => scene?.fit(),
      zoomBy: (f: number) => scene?.zoomBy(f),
      focusVacancy: (id: string) => {
        const v = state.vacancies.find((x) => x.id === id);
        if (v) scene?.focusPoint(v.point, 2.6);
      },
      focusPatch: (id: string) => scene?.focusPatch(id),
    });
  });

  // 方案版本 / 图层开关 / 选中项变化 → 重建场景
  createEffect(() => {
    state.planVersion;
    state.showContours;
    state.showAvoid;
    state.showLabels;
    state.showPatchLabels;
    state.selectedPatchId;
    state.selectedVacancyId;
    // 品种可见性
    state.species.map((s) => `${s.id}:${s.visible}`).join('|');
    if (scene) scene.rebuild();
  });

  onCleanup(() => scene?.dispose());

  return <canvas ref={(el) => (canvasEl = el)} class="map-canvas" />;
}
