// 地图控制器：拥有 Pixi Application / pixi-viewport / 全部图层与交互，
// 对 Solid 暴露命令式方法；状态变化经 store 驱动右侧面板。

import * as PIXI from 'pixi.js';
import { Viewport } from 'pixi-viewport';
import {
  buildScene,
  buildDemoPatches,
  replacePatches,
  COLS,
  ROWS,
  CELL,
  WORLD_W,
  WORLD_H,
  wseEcoAt,
  wseAt,
  substrateName,
  centerY,
  POOL_X,
} from '../core/field';
import type { SceneData, PatchPolygon } from '../core/types';
import { recomputeGrades, scenarioById, cellCenter } from '../core/pipeline';
import { computeStats, unsuitableBoundarySegments } from '../core/overlay';
import {
  GRADE_META,
  DEPTH_RAMP,
  VELOCITY_RAMP,
  TERRAIN_RAMP,
  sampleRamp,
  SUBSTRATE_COLORS,
  DEFAULT_BREAKS,
  STORY_BREAKS,
  normalizeBreaks,
  type Breaks,
} from '../core/suitability';
import { parsePatchesGeoJson } from '../core/geojson';
import { ui, setUi, setBreaks, showToast, type CellDetail } from '../store';
import { GridRaster } from './raster';

const PATCH_COLORS = ['#ffd166', '#4cc9f0', '#f72585', '#80ed99', '#ff9f1c', '#b388eb', '#06d6a0', '#ef476f'];
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

interface LabelEl {
  id: string;
  el: HTMLDivElement;
  pctEl: HTMLSpanElement;
  cx: number;
  cy: number;
}

export class MapController {
  ready = false;
  private host: HTMLDivElement | null = null;
  private labelLayer: HTMLDivElement | null = null;
  private app: PIXI.Application | null = null;
  private viewport: Viewport | null = null;
  private scene: SceneData | null = null;

  private rasters: Record<'terrain' | 'depth' | 'velocity' | 'substrate' | 'suitability', GridRaster> | null = null;
  private gridG: PIXI.Graphics | null = null;
  private patchFillG: PIXI.Graphics | null = null;
  private gradeWashG: PIXI.Graphics | null = null;
  private unsuitFillG: PIXI.Graphics | null = null;
  private patchLineG: PIXI.Graphics | null = null;
  private unsuitEdgeG: PIXI.Graphics | null = null;
  private hoverG: PIXI.Graphics | null = null;
  private selectG: PIXI.Graphics | null = null;

  private labels: LabelEl[] = [];
  private selectedCell: number | null = null;
  private hoverCell: number | null = null;

  private flushQueued = false;
  private overlayRaf = 0;
  private camToken = 0;
  private breakToken = 0;
  private resizeObs: ResizeObserver | null = null;
  private downPos: { x: number; y: number } | null = null;
  private downTime = 0;
  private moveQueued = false;
  private lastMoveEvent: PointerEvent | null = null;

  /** MapCanvas 注入：选中格屏幕坐标回调（驱动浮动明细卡） */
  popupCb: ((p: { x: number; y: number } | null) => void) | null = null;

  // ---------------- 初始化 ----------------
  async init(host: HTMLDivElement, labelLayer: HTMLDivElement): Promise<void> {
    this.host = host;
    this.labelLayer = labelLayer;
    const w = Math.max(320, host.clientWidth);
    const h = Math.max(320, host.clientHeight);

    try {
      const app = new PIXI.Application({
        width: w,
        height: h,
        backgroundAlpha: 0,
        antialias: false,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        powerPreference: 'high-performance',
      });
      this.app = app;
      host.appendChild(app.view as HTMLCanvasElement);
      (app.view as HTMLCanvasElement).style.display = 'block';
      (app.view as HTMLCanvasElement).style.touchAction = 'none';

      const viewport = new Viewport({
        screenWidth: w,
        screenHeight: h,
        worldWidth: WORLD_W,
        worldHeight: WORLD_H,
        events: app.renderer.events,
      });
      this.viewport = viewport;
      // 注意：viewport.drag()/decelerate() 等链式方法返回 Viewport 本身，
      // 插件实例需经 plugins.get('decelerate') 获取。
      viewport.drag({}).pinch({}).wheel({}).decelerate();
      viewport.clampZoom({ minScale: 0.35, maxScale: 16 });
      viewport.clamp({ left: -60, right: WORLD_W + 60, top: -60, bottom: WORLD_H + 60 });
      app.stage.addChild(viewport);

      // 场景构建（IDW 插值约 0.3s）
      await wait(30);
      this.scene = buildScene();
      setUi('patches', this.scene.patches);

      this.buildRasters();
      this.buildGraphics();
      this.paintAllRasters();
      this.rebuildPatchStatic();
      this.rebuildOverlay();
      this.rebuildLabels();
      this.applyLayers();
      this.refreshStats();
      this.fitView(true);
      this.bindEvents();
      this.observeResize();

      this.overlayLoop();
      this.ready = true;
      setUi('ready', true);
    } catch (err) {
      console.error('[MapController] init failed', err);
      setUi('loadError', `地图初始化失败：${(err as Error).message}`);
      setUi('ready', true);
    }
  }

  private buildRasters(): void {
    const v = this.viewport!;
    this.rasters = {
      terrain: new GridRaster(COLS, ROWS, WORLD_W, WORLD_H),
      depth: new GridRaster(COLS, ROWS, WORLD_W, WORLD_H),
      velocity: new GridRaster(COLS, ROWS, WORLD_W, WORLD_H),
      substrate: new GridRaster(COLS, ROWS, WORLD_W, WORLD_H),
      suitability: new GridRaster(COLS, ROWS, WORLD_W, WORLD_H),
    };
    // 自下而上的叠放顺序
    v.addChild(this.rasters.terrain.sprite);
    v.addChild(this.rasters.depth.sprite);
    v.addChild(this.rasters.velocity.sprite);
    v.addChild(this.rasters.substrate.sprite);
    v.addChild(this.rasters.suitability.sprite);
  }

  private buildGraphics(): void {
    const v = this.viewport!;
    this.gridG = new PIXI.Graphics();
    this.patchFillG = new PIXI.Graphics();
    this.gradeWashG = new PIXI.Graphics();
    this.unsuitFillG = new PIXI.Graphics();
    this.patchLineG = new PIXI.Graphics();
    this.unsuitEdgeG = new PIXI.Graphics();
    this.hoverG = new PIXI.Graphics();
    this.selectG = new PIXI.Graphics();

    v.addChild(this.gridG);
    v.addChild(this.patchFillG);
    v.addChild(this.gradeWashG);
    v.addChild(this.unsuitFillG);
    v.addChild(this.patchLineG);
    v.addChild(this.unsuitEdgeG);
    v.addChild(this.hoverG);
    v.addChild(this.selectG);

    this.drawGrid();
  }

  /** 网格线：单元细线 + 每 10 单元（40m）加粗 + 域边框 */
  private drawGrid(): void {
    const g = this.gridG!;
    g.clear();
    g.lineStyle(0.28, 0xffffff, 0.1);
    for (let i = 0; i <= COLS; i++) {
      const x = i * CELL;
      g.moveTo(x, 0).lineTo(x, WORLD_H);
    }
    for (let j = 0; j <= ROWS; j++) {
      const y = j * CELL;
      g.moveTo(0, y).lineTo(WORLD_W, y);
    }
    g.lineStyle(0.7, 0x9fd8ff, 0.22);
    for (let i = 0; i <= COLS; i += 10) {
      const x = i * CELL;
      g.moveTo(x, 0).lineTo(x, WORLD_H);
    }
    for (let j = 0; j <= ROWS; j += 10) {
      const y = j * CELL;
      g.moveTo(0, y).lineTo(WORLD_W, y);
    }
    g.lineStyle(1.2, 0x7dd3fc, 0.55);
    g.drawRect(0, 0, WORLD_W, WORLD_H);
  }

  // ---------------- 栅格着色 ----------------
  private paintAllRasters(): void {
    this.paintTerrain();
    this.paintDepth();
    this.paintVelocity();
    this.paintSubstrate();
    this.paintSuitability();
  }

  private paintTerrain(): void {
    const r = this.rasters!.terrain;
    const scene = this.scene!;
    for (let k = 0; k < scene.bed.length; k++) {
      const i = k % COLS;
      const cx = (i + 0.5) * CELL;
      const dEco = wseEcoAt(cx) - scene.bed[k];
      // dEco: 深槽 ~5.2m -> t=0（深蓝）；岸滩 ~-2.2m -> t=1（绿）
      const t = Math.max(0, Math.min(1, (5.2 - dEco) / 7.4));
      const [rr, gg, bb] = sampleRamp(TERRAIN_RAMP, t);
      r.setCell(k, rr, gg, bb, 255);
    }
    r.commit();
  }

  private paintDepth(): void {
    const r = this.rasters!.depth;
    const scene = this.scene!;
    r.clear();
    for (let k = 0; k < scene.depth.length; k++) {
      const d = scene.depth[k];
      if (d > 0.05) {
        const t = Math.max(0, Math.min(1, d / 4.5));
        const [rr, gg, bb] = sampleRamp(DEPTH_RAMP, t);
        r.setCell(k, rr, gg, bb, 235);
      }
    }
    r.commit();
  }

  private paintVelocity(): void {
    const r = this.rasters!.velocity;
    const scene = this.scene!;
    for (let k = 0; k < scene.velocity.length; k++) {
      const t = Math.max(0, Math.min(1, scene.velocity[k] / 1.8));
      const [rr, gg, bb] = sampleRamp(VELOCITY_RAMP, t);
      r.setCell(k, rr, gg, bb, 255);
    }
    r.commit();
  }

  private paintSubstrate(): void {
    const r = this.rasters!.substrate;
    const scene = this.scene!;
    for (let k = 0; k < scene.substrate.length; k++) {
      const code = scene.substrate[k];
      const c = SUBSTRATE_COLORS[code] ?? [128, 128, 128];
      r.setCell(k, c[0], c[1], c[2], 255);
    }
    r.commit();
  }

  private paintSuitability(): void {
    const r = this.rasters!.suitability;
    const scene = this.scene!;
    r.clear();
    for (let k = 0; k < scene.grade.length; k++) {
      const g = scene.grade[k];
      if (g >= 0) {
        const c = GRADE_META[g].rgb;
        r.setCell(k, c[0], c[1], c[2], 238);
      }
    }
    r.commit();
  }

  // ---------------- 分级重算（阈值/情景变化的统一入口，rAF 合并） ----------------
  scheduleRecompute(): void {
    if (!this.ready || this.flushQueued) return;
    this.flushQueued = true;
    requestAnimationFrame(() => {
      this.flushQueued = false;
      this.recomputeAndPaint();
    });
  }

  recomputeAndPaint(): void {
    if (!this.scene || !this.rasters) return;
    recomputeGrades(this.scene, ui.breaks);
    // 情景切换时水深已由 effect 先调用 applyScenario；这里保证断点变化时等级一致
    this.paintDepth();
    this.paintSuitability();
    this.rebuildOverlay();
    this.refreshStats();
    this.refreshSelected();
  }

  applyScenarioAndRecompute(id: string): void {
    if (!this.scene) return;
    const scn = scenarioById(id as 'low' | 'eco' | 'high');
    // 直接按目标情景重算水深（不依赖 store 时序）
    const { cols, rows, cell } = this.scene.spec;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const cx = (i + 0.5) * cell;
        this.scene.depth[k] = wseAt(cx, scn) - this.scene.bed[k];
      }
    }
    recomputeGrades(this.scene, ui.breaks);
    this.paintDepth();
    this.paintSuitability();
    this.rebuildOverlay();
    this.refreshStats();
    this.refreshSelected();
  }

  applyLayers(): void {
    if (!this.rasters) return;
    const L = ui.layers;
    this.rasters.terrain.setVisible(L.terrain);
    this.rasters.depth.setVisible(L.depth);
    this.rasters.velocity.setVisible(L.velocity);
    this.rasters.substrate.setVisible(L.substrate);
    this.rasters.suitability.setVisible(L.suitability);
    if (this.gridG) this.gridG.visible = L.grid;
    const patchVis = L.patches;
    for (const g of [this.patchFillG, this.gradeWashG, this.unsuitFillG, this.patchLineG, this.unsuitEdgeG]) {
      if (g) g.visible = patchVis;
    }
    if (this.labelLayer) this.labelLayer.style.display = patchVis ? 'block' : 'none';
  }

  // ---------------- 斑块矢量叠加 ----------------
  private patchColor(id: string): number {
    const idx = Math.max(0, this.scene!.patches.findIndex((p) => p.id === id));
    return PATCH_COLORS[idx % PATCH_COLORS.length];
  }

  private flatRing(ring: PatchPolygon['ring']): number[] {
    const out: number[] = [];
    for (const [x, y] of ring) out.push(x, y);
    return out;
  }

  /** 斑块范围底图：浅色填充 + 白色描边（仅依赖斑块集合） */
  rebuildPatchStatic(): void {
    if (!this.patchFillG || !this.patchLineG || !this.scene) return;
    const fill = this.patchFillG;
    const line = this.patchLineG;
    fill.clear();
    line.clear();
    for (const p of this.scene.patches) {
      const pts = this.flatRing(p.ring);
      const col = this.patchColor(p.id);
      fill.beginFill(col, 0.07).drawPolygon(pts).closePath();
      fill.endFill();
      line.lineStyle(1.15, 0xffffff, 0.92);
      line.drawPolygon(pts).closePath();
      line.lineStyle(0.5, col, 0.9);
      line.drawPolygon(pts).closePath();
    }
  }

  /** 等级着色洗 + 不适宜红色填充与并集红框（依赖 grade，阈值拖动时重建） */
  rebuildOverlay(): void {
    if (!this.gradeWashG || !this.unsuitFillG || !this.unsuitEdgeG || !this.scene) return;
    const wash = this.gradeWashG;
    const redFill = this.unsuitFillG;
    const redEdge = this.unsuitEdgeG;
    wash.clear();
    redFill.clear();
    redEdge.clear();
    const scene = this.scene;

    for (const patch of scene.patches) {
      const frags = scene.fragments.get(patch.id) ?? [];
      // 等级洗色：每个碎片按所在格等级着色
      for (const f of frags) {
        const g = scene.grade[f.cell];
        if (g < 0) continue;
        const rgb = GRADE_META[g].rgb;
        const hex = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
        wash.beginFill(hex, 0.16);
        wash.drawPolygon(this.flatRing(f.poly)).closePath();
        wash.endFill();
        if (g === 0) {
          redFill.beginFill(0xe04436, 0.24);
          redFill.drawPolygon(this.flatRing(f.poly)).closePath();
          redFill.endFill();
        }
      }
      // 不适宜区域并集边界 -> 红色描边（去共享边）
      const segs = unsuitableBoundarySegments(frags, scene.grade);
      if (segs.length > 0) {
        redEdge.lineStyle(5.5, 0xff2d20, 0.16);
        for (const s of segs) redEdge.moveTo(s.a[0], s.a[1]).lineTo(s.b[0], s.b[1]);
        redEdge.lineStyle(1.9, 0xff5147, 0.98);
        for (const s of segs) redEdge.moveTo(s.a[0], s.a[1]).lineTo(s.b[0], s.b[1]);
      }
    }
  }

  private rebuildLabels(): void {
    if (!this.labelLayer || !this.scene) return;
    this.labelLayer.innerHTML = '';
    this.labels = [];
    for (const p of this.scene.patches) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      for (const [x, y] of p.ring) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
      }
      const el = document.createElement('div');
      el.className = 'map-label';
      const color = '#' + this.patchColor(p.id).toString(16).padStart(6, '0');
      el.innerHTML =
        `<span class="ml-dot" style="background:${color}"></span>` +
        `<span class="ml-name">${p.name}</span>` +
        `<span class="ml-pct" data-role="pct"></span>`;
      this.labelLayer.appendChild(el);
      const pctEl = el.querySelector('[data-role="pct"]') as HTMLSpanElement;
      this.labels.push({ id: p.id, el, pctEl, cx: (minX + maxX) / 2, cy: minY });
    }
    this.updateLabelPct();
  }

  private updateLabelPct(): void {
    const stats = ui.stats;
    for (const lab of this.labels) {
      const p = stats?.perPatch.find((x) => x.id === lab.id);
      if (p && p.unsuitablePct > 0.5) {
        lab.pctEl.textContent = `不适宜 ${p.unsuitablePct.toFixed(0)}%`;
        lab.pctEl.className = 'ml-pct hot';
      } else {
        lab.pctEl.textContent = p ? `${(p.total / 10000).toFixed(2)}ha` : '';
        lab.pctEl.className = 'ml-pct';
      }
    }
  }

  private refreshStats(): void {
    if (!this.scene) return;
    const stats = computeStats(this.scene);
    setUi('stats', stats);
    this.updateLabelPct();
  }

  // ---------------- 点选明细 ----------------
  private buildDetail(cell: number): CellDetail | null {
    if (!this.scene) return null;
    const scene = this.scene;
    const c = cellCenter(scene, cell);
    const code = scene.substrate[cell];
    const scn = scenarioById(ui.scenario);
    return {
      cell,
      i: c.i,
      j: c.j,
      x: c.x,
      y: c.y,
      bed: scene.bed[cell],
      wse: wseAt(c.x, scn),
      depth: scene.depth[cell],
      velocity: scene.velocity[cell],
      substrateCode: code,
      substrateName: substrateName(code),
      score: scene.score[cell],
      grade: scene.grade[cell],
      scenario: ui.scenario,
    };
  }

  selectCell(cell: number | null): void {
    this.selectedCell = cell;
    this.drawSelection();
    if (cell == null) {
      setUi('selected', null);
      this.popupCb?.(null);
      return;
    }
    const detail = this.buildDetail(cell);
    setUi('selected', detail);
    setUi('rightTab', 'detail');
  }

  private refreshSelected(): void {
    if (this.selectedCell != null) {
      setUi('selected', this.buildDetail(this.selectedCell));
    }
  }

  private drawCellRect(g: PIXI.Graphics, cell: number, width: number, color: number, fillAlpha: number): void {
    const i = cell % COLS;
    const j = Math.floor(cell / COLS);
    const x = i * CELL;
    const y = j * CELL;
    g.clear();
    if (fillAlpha > 0) {
      g.beginFill(color, fillAlpha).drawRect(x, y, CELL, CELL).endFill();
    }
    g.lineStyle(width, color, 1).drawRect(x + 0.4, y + 0.4, CELL - 0.8, CELL - 0.8);
  }

  private drawSelection(): void {
    if (!this.selectG) return;
    if (this.selectedCell == null) {
      this.selectG.clear();
      return;
    }
    this.drawCellRect(this.selectG, this.selectedCell, 1.6, 0xffd54a, 0.16);
  }

  private setHover(cell: number | null): void {
    if (cell === this.hoverCell) return;
    this.hoverCell = cell;
    if (!this.hoverG) return;
    if (cell == null) this.hoverG.clear();
    else this.drawCellRect(this.hoverG, cell, 0.9, 0x7fe7ff, 0.1);
  }

  // ---------------- 事件 ----------------
  private bindEvents(): void {
    const canvas = this.app!.view as HTMLCanvasElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.downPos = { x: e.clientX, y: e.clientY };
    this.downTime = performance.now();
    this.camToken++; // 打断飞行
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.downPos || !this.app || !this.viewport) return;
    const moved = Math.hypot(e.clientX - this.downPos.x, e.clientY - this.downPos.y);
    const dt = performance.now() - this.downTime;
    this.downPos = null;
    if (moved > 6 || dt > 700) return; // 拖拽平移，不做点选
    const rect = (this.app.view as HTMLCanvasElement).getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const w = this.viewport.toWorld(sx, sy);
    const i = Math.floor(w.x / CELL);
    const j = Math.floor(w.y / CELL);
    if (i >= 0 && i < COLS && j >= 0 && j < ROWS) {
      this.selectCell(j * COLS + i);
    } else {
      this.selectCell(null);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.lastMoveEvent = e;
    if (this.moveQueued) return;
    this.moveQueued = true;
    requestAnimationFrame(() => {
      this.moveQueued = false;
      const ev = this.lastMoveEvent;
      if (!ev || !this.app || !this.viewport) return;
      const rect = (this.app.view as HTMLCanvasElement).getBoundingClientRect();
      const w = this.viewport.toWorld(ev.clientX - rect.left, ev.clientY - rect.top);
      const i = Math.floor(w.x / CELL);
      const j = Math.floor(w.y / CELL);
      if (i >= 0 && i < COLS && j >= 0 && j < ROWS) {
        this.setHover(j * COLS + i);
        setUi('cursor', { x: Math.round(w.x * 10) / 10, y: Math.round(w.y * 10) / 10, i, j });
      } else {
        this.setHover(null);
        setUi('cursor', null);
      }
    });
  };

  private onPointerLeave = (): void => {
    this.setHover(null);
    setUi('cursor', null);
  };

  private observeResize(): void {
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.host!);
  }

  resize(): void {
    if (!this.app || !this.viewport || !this.host) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w < 50 || h < 50) return;
    this.app.renderer.resize(w, h);
    this.viewport.resize(w, h);
  }

  // ---------------- 相机 ----------------
  fitView(immediate = false): void {
    if (!this.viewport || !this.host) return;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const s = Math.min(w / WORLD_W, h / WORLD_H) * 0.98;
    const px = (w - WORLD_W * s) / 2;
    const py = (h - WORLD_H * s) / 2;
    if (immediate) {
      this.viewport.scale.set(s);
      this.viewport.position.set(px, py);
    } else {
      this.flyTo(WORLD_W / 2, WORLD_H / 2, s, 700);
    }
  }

  flyTo(wx: number, wy: number, scale: number, dur = 800): void {
    if (!this.viewport || !this.host) return;
    this.camToken++;
    const token = this.camToken;
    this.viewport.plugins.get('decelerate')?.reset();
    const v = this.viewport;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const s0 = v.scale.x;
    const x0 = v.x;
    const y0 = v.y;
    const ts = Math.max(0.2, Math.min(16, scale));
    const tx = w / 2 - wx * ts;
    const ty = h / 2 - wy * ts;
    const t0 = performance.now();
    const step = (now: number) => {
      if (token !== this.camToken) return;
      const t = Math.min(1, (now - t0) / dur);
      const e = easeOutCubic(t);
      const s = s0 + (ts - s0) * e;
      v.scale.set(s);
      v.position.set(x0 + (tx - x0) * e, y0 + (ty - y0) * e);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  focusPool(): void {
    this.flyTo(this.scene!.poolAnchor.x, this.scene!.poolAnchor.y, 2.55, 850);
  }

  focusUpstream(): void {
    const x = 160;
    this.flyTo(x, centerY(x), 2.6, 850);
  }

  focusPatch(id: string): void {
    const p = this.scene?.patches.find((x) => x.id === id);
    if (!p || !this.host) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const [x, y] of p.ring) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    const bw = maxX - minX;
    const bh = maxY - minY;
    const s = Math.max(1.4, Math.min(5, Math.min(this.host.clientWidth / (bw * 1.6), this.host.clientHeight / (bh * 1.8))));
    this.flyTo((minX + maxX) / 2, (minY + maxY) / 2, s, 800);
  }

  // ---------------- 断点动画 / 故事演练 ----------------
  animateBreaks(target: Breaks, dur = 650): Promise<void> {
    this.breakToken++;
    const token = this.breakToken;
    const from: Breaks = [...ui.breaks] as Breaks;
    const t0 = performance.now();
    return new Promise((resolve) => {
      const step = (now: number) => {
        if (token !== this.breakToken) return resolve();
        const t = Math.min(1, (now - t0) / dur);
        const e = easeOutCubic(t);
        const cur = normalizeBreaks([
          from[0] + (target[0] - from[0]) * e,
          from[1] + (target[1] - from[1]) * e,
          from[2] + (target[2] - from[2]) * e,
        ]);
        setBreaks(cur);
        if (t < 1) requestAnimationFrame(step);
        else {
          setBreaks(normalizeBreaks(target));
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  /** 取消正在进行的断点动画（用户手动拖断点时调用） */
  cancelBreakTween(): void {
    this.breakToken++;
  }

  /** 一键复现需求中的校核剧本 */
  async playStory(): Promise<void> {
    if (!this.ready) return;
    setUi('storyOpen', true);
    setUi('layers', { ...ui.layers, terrain: true, suitability: true, patches: true, grid: true });
    setUi('scenario', 'eco');
    this.applyScenarioAndRecompute('eco');
    await this.animateBreaks(DEFAULT_BREAKS, 280);
    setUi('storyStep', 1);
    this.focusPool();
    await wait(1050);
    await this.animateBreaks(STORY_BREAKS, 780);
    setUi('storyStep', 2);
    showToast('阈值已收紧：深槽两侧斑块落入不适宜区，红色框线为受影响部分', 'warn');
    await wait(2100);
    setUi('storyStep', 3);
    this.focusUpstream();
    await wait(1000);
    showToast('已翻回上游对照段：斑块保持适宜，可对比调整种植布置', 'ok');
  }

  resetThresholds(): void {
    void this.animateBreaks(DEFAULT_BREAKS, 450);
    setUi('storyStep', 0);
  }

  /** 深链演示状态（?demo=tight|detail|story），也供自动化截图校验 */
  runDemo(mode: string): void {
    if (!this.ready || !this.scene) return;
    setUi('storyOpen', true);
    setUi('layers', { ...ui.layers, terrain: true, suitability: true, patches: true, grid: true });
    if (mode === 'story') {
      void this.playStory();
      return;
    }
    this.focusPool();
    if (mode === 'tight') {
      setBreaks([...STORY_BREAKS]);
      setUi('storyStep', 2);
      showToast('演示状态：阈值已收紧，深槽两侧斑块红框标出', 'warn');
    } else if (mode === 'detail') {
      setBreaks([...DEFAULT_BREAKS]);
      setUi('storyStep', 1);
      const a = this.scene.poolAnchor;
      const k = Math.floor(a.y / CELL) * COLS + Math.floor(a.x / CELL);
      this.selectCell(k);
    }
  }

  // ---------------- 斑块导入 / 导出 ----------------
  async importFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      const base = file.name.replace(/\.(geo)?json$/i, '');
      const patches = parsePatchesGeoJson(text, base);
      if (patches.length === 0) throw new Error('未在文件中识别到 Polygon / MultiPolygon');
      this.applyPatches(patches, 'import', file.name);
      showToast(`导入成功：${file.name}，共 ${patches.length} 个斑块（坐标按本地米制工程坐标）`, 'ok');
    } catch (err) {
      showToast(`斑块导入失败：${(err as Error).message}`, 'warn');
    }
  }

  applyPatches(patches: PatchPolygon[], source: 'demo' | 'import', name = ''): void {
    if (!this.scene) return;
    replacePatches(this.scene, patches);
    setUi('patches', patches);
    setUi('patchesSource', source);
    setUi('importName', name);
    this.rebuildPatchStatic();
    this.rebuildOverlay();
    this.rebuildLabels();
    this.refreshStats();
    setUi('rightTab', 'patches');
  }

  loadDemoPatches(): void {
    this.applyPatches(buildDemoPatches(), 'demo', '内置示例斑块');
    showToast('已恢复内置 6 个示例斑块', 'ok');
  }

  exportCsv(): void {
    const s = ui.stats;
    if (!s) return;
    const b = ui.breaks;
    const rows: string[] = [];
    rows.push(`河湖生境适宜性校核统计,情景=${ui.scenario},断点=${b.join('/')},生成时间=${new Date().toLocaleString('zh-CN')}`);
    rows.push('适宜等级,等级颜色,全网格面积_m2,全网格面积_公顷,斑块内面积_m2,斑块内面积_公顷,建议密度_株每m2,需苗量_株');
    GRADE_META.forEach((g, i) => {
      rows.push(
        [
          g.name,
          g.color,
          s.gridByGrade[i].toFixed(1),
          (s.gridByGrade[i] / 10000).toFixed(4),
          s.patchByGrade[i].toFixed(1),
          (s.patchByGrade[i] / 10000).toFixed(4),
          ui.density[i],
          Math.round(s.patchByGrade[i] * ui.density[i]),
        ].join(','),
      );
    });
    rows.push('');
    rows.push('斑块编号,斑块名称,物种/群落,斑块总面积_公顷,不适宜面积_公顷,不适宜占比_pct,各等级面积_公顷_不较低适最');
    for (const p of s.perPatch) {
      rows.push(
        [
          p.id,
          `"${p.name}"`,
          `"${p.species}"`,
          (p.total / 10000).toFixed(4),
          (p.unsuitable / 10000).toFixed(4),
          p.unsuitablePct.toFixed(1),
          p.byGrade.map((a) => (a / 10000).toFixed(4)).join('/'),
        ].join(','),
      );
    }
    const csv = '﻿' + rows.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `生境适宜性校核统计_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('统计 CSV（含密度表与需苗量）已导出', 'ok');
  }

  // ---------------- 覆盖层帧循环（标签/弹窗/缩放） ----------------
  private overlayLoop = (): void => {
    this.overlayRaf = requestAnimationFrame(this.overlayLoop);
    const v = this.viewport;
    if (!v) return;
    if (this.labelLayer && ui.layers.patches) {
      for (const lab of this.labels) {
        const p = v.toScreen(lab.cx, lab.cy);
        lab.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      }
    }
    const z = Math.round(v.scale.x * 100);
    if (z !== ui.zoomPct) setUi('zoomPct', z);

    if (ui.selected && this.popupCb) {
      const c = cellCenter(this.scene!, ui.selected.cell);
      const p = v.toScreen(c.x, c.y);
      this.popupCb({ x: p.x, y: p.y });
    } else if (this.popupCb) {
      this.popupCb(null);
    }
  };

  destroy(): void {
    cancelAnimationFrame(this.overlayRaf);
    this.resizeObs?.disconnect();
    const canvas = this.app?.view as HTMLCanvasElement | undefined;
    canvas?.removeEventListener('pointerdown', this.onPointerDown);
    canvas?.removeEventListener('pointerup', this.onPointerUp);
    canvas?.removeEventListener('pointermove', this.onPointerMove);
    canvas?.removeEventListener('pointerleave', this.onPointerLeave);
    this.app?.destroy(true, { children: true });
    this.app = null;
    this.ready = false;
  }
}

export const controller = new MapController();
