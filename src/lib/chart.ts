// ECharts 图表构建与交互控制器
// 设计要点：
// - 自定义 series 绘制上万条网段线，颜色按吸能等级 / 净空告警覆盖
// - 等比坐标（x/y 同比例尺），保证桩距与几何不失真
// - 拖立柱期间 ECharts 层不重绘，改用独立 overlay canvas 只画相邻两段，保证万段流畅
// - 缩放/平移/定位飞行统一操作 view(cx, cy, k) → 轴 min/max

import * as echarts from 'echarts';
import type { ECharts } from 'echarts';
import { state, type FocusRequest } from './state.svelte';
import {
  type Segment,
  type Vec,
  type TrackModel,
  pointAtS,
  netPointAt,
  segmentCoords,
  bufferBandPolygon,
  projectToCenter,
  stationLabel,
} from './domain';
import { productById, ENERGY_META } from './catalog';

const ALERT_RED = '#ff4048';
const FOCUS_AMBER = '#ffd54a';
const GRID = { left: 14, right: 14, top: 16, bottom: 16 };
const FONT = '"Segoe UI", "Microsoft YaHei", system-ui, sans-serif';

interface View {
  cx: number;
  cy: number;
  k: number; // 像素 / 米
}

interface NetDatum {
  segId: string;
  value: [number, number, number, number];
  color: string;
  width: number;
  shadow: boolean;
}

interface PostPoint {
  id: string;
  x: number;
  y: number;
}

export interface ChartHandle {
  controller: ChartController | null;
}

function plotSize(chart: ECharts): { w: number; h: number; cw: number; ch: number } {
  const cw = chart.getWidth();
  const ch = chart.getHeight();
  return { w: Math.max(50, cw - GRID.left - GRID.right), h: Math.max(50, ch - GRID.top - GRID.bottom), cw, ch };
}

function viewRanges(v: View, w: number, h: number) {
  return {
    xMin: v.cx - w / (2 * v.k),
    xMax: v.cx + w / (2 * v.k),
    yMin: v.cy - h / (2 * v.k),
    yMax: v.cy + h / (2 * v.k),
  };
}

function fitViewToBounds(b: { minX: number; minY: number; maxX: number; maxY: number }, cw: number, ch: number): View {
  const { w, h } = plotSize({ getWidth: () => cw, getHeight: () => ch } as unknown as ECharts);
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const k = Math.min(w / bw, h / bh) * 0.94;
  return { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, k };
}

// ---------------------------------------------------------------------------
// Option 构建
// ---------------------------------------------------------------------------

function buildOption(v: View, hiddenSegIds: Set<string>, plotW: number, plotH: number): echarts.EChartsOption {
  const track = state.track;
  const layout = state.layout;
  const r = viewRanges(v, plotW, plotH);

  // 当前选中区段范围（用于高亮所属网段）
  const selRange = state.sectionRange();
  const selIsSection = !!state.selection && state.selection.type !== 'segment';
  const inSelected = (g: Segment): boolean => {
    if (!selIsSection || !selRange) return false;
    return g.s1 > selRange.s0 + 1e-6 && g.s0 < selRange.s1 - 1e-6;
  };

  // 赛道廊道多边形（两侧边缘）
  const bandPts: Vec[] = [];
  const leftEdge: Vec[] = [];
  const rightEdge: Vec[] = [];
  const edgeW = (s: number) => {
    const z = track.zones.find((zz) => s >= zz.s0 && s <= zz.s1);
    if (z?.id === 'start-platform') return 4.0;
    if (z?.id === 'push') return 2.15;
    return 1.85;
  };
  for (const p of track.samples) {
    const c = p;
    const d = edgeW(p.s);
    const nx = -Math.sin(c.h);
    const ny = Math.cos(c.h);
    leftEdge.push({ x: c.x + d * nx, y: c.y + d * ny });
    rightEdge.push({ x: c.x - d * nx, y: c.y - d * ny });
  }
  bandPts.push(...leftEdge, ...rightEdge.reverse());
  const bandData = [{ points: bandPts }];

  // 缓冲带
  const bufferPts = state.showBuffer ? bufferBandPolygon(track, state.bufferWidth) : [];
  const bufferData = bufferPts.length ? [{ points: bufferPts }] : [];

  // 网段
  const netData: NetDatum[] = [];
  const segById = new Map<string, Segment>();
  for (const g of layout.segments) {
    segById.set(g.id, g);
    const [p0, p1] = segmentCoords(track, g);
    let color = productById(g.productId).color;
    let width = g.density === 1 ? 4.8 : g.density === 2 ? 3.4 : 2.0;
    let shadow = false;
    if (g.violation) {
      color = ALERT_RED;
      width = Math.max(width, 2.8);
      shadow = true;
    }
    if (inSelected(g)) {
      width += 0.9;
      shadow = true;
    }
    if (state.highlightSegId === g.id) {
      width = 6.5;
      shadow = true;
    }
    if (hiddenSegIds.has(g.id)) color = 'rgba(0,0,0,0)';
    netData.push({ segId: g.id, value: [p0.x, p0.y, p1.x, p1.y], color, width, shadow });
  }

  // 立柱
  const postData = layout.posts.map((p) => {
    const pt = netPointAt(track, p.s, p.side);
    return { value: [pt.x, pt.y], postId: p.id };
  });

  // 桩号标注
  const tickStep = track.preset === 'standard' ? 100 : 500;
  const labelData: { value: [number, number]; text: string }[] = [];
  for (let s = tickStep; s < track.totalLength - 10; s += tickStep) {
    const p = pointAtS(track, s);
    labelData.push({ value: [p.x, p.y], text: stationLabel(s) });
  }

  // 弯道标记
  const curveData = track.curves.map((c) => {
    const m = pointAtS(track, (c.s0 + c.s1) / 2);
    return { value: [m.x, m.y], curveId: c.id, name: c.name, radius: c.radius };
  });
  const curveLabelVisible = v.k >= (track.preset === 'standard' ? 0.32 : 0.1);

  // 区段标记
  const zoneData = track.zones.map((z) => {
    const m = pointAtS(track, (z.s0 + z.s1) / 2);
    return { value: [m.x, m.y], zoneId: z.id, name: z.name };
  });

  // 定位焦点
  let focusLine: NetDatum | null = null;
  let focusPoint: [number, number] | null = null;
  if (state.highlightSegId) {
    const g = segById.get(state.highlightSegId);
    if (g) {
      const [p0, p1] = segmentCoords(track, g);
      focusLine = { segId: g.id, value: [p0.x, p0.y, p1.x, p1.y], color: FOCUS_AMBER, width: 7, shadow: true };
      focusPoint = [(p0.x + p1.x) / 2, (p0.y + p1.y) / 2];
    }
  }

  const option: echarts.EChartsOption = {
    animation: false,
    backgroundColor: 'transparent',
    grid: { ...GRID },
    tooltip: {
      trigger: 'item',
      confine: true,
      backgroundColor: 'rgba(8, 15, 30, 0.95)',
      borderColor: 'rgba(99, 102, 241, 0.45)',
      borderWidth: 1,
      padding: [8, 10],
      textStyle: { color: '#e2e8f0', fontSize: 12, fontFamily: FONT },
      formatter: (params: unknown) => tooltipHtml(params as { seriesId?: string; data?: Record<string, unknown>; name?: string }, segById, track),
    },
    xAxis: {
      type: 'value',
      show: false,
      min: r.xMin,
      max: r.xMax,
      splitLine: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'value',
      show: false,
      min: r.yMin,
      max: r.yMax,
      splitLine: { show: false },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        id: 'trackBand',
        type: 'custom',
        z: 1,
        silent: true,
        data: bandData as never,
        renderItem: (_params: unknown, api: echarts.CustomSeriesRenderItemAPI) => {
          const idx = (_params as { dataIndexInside: number }).dataIndexInside;
          const d = bandData[idx];
          const pts = d.points.map((p) => api.coord([p.x, p.y]) as [number, number]);
          return {
            type: 'polygon',
            shape: { points: pts },
            style: { fill: 'rgba(148,163,184,0.10)', stroke: 'rgba(203,213,225,0.30)', lineWidth: 1 },
          } as never;
        },
      },
      ...(state.showCenterline
        ? [
            {
              id: 'centerline',
              type: 'line' as const,
              z: 2,
              silent: true,
              showSymbol: false,
              data: track.samples.map((p) => [p.x, p.y]),
              lineStyle: { color: 'rgba(226,232,240,0.55)', width: 1.1, type: 'dashed' as const },
            },
          ]
        : []),
      ...(state.showBuffer && bufferData.length
        ? [
            {
              id: 'buffer',
              type: 'custom' as const,
              z: 3,
              silent: true,
              data: bufferData as never,
              renderItem: (_params: unknown, api: echarts.CustomSeriesRenderItemAPI) => {
                const idx = (_params as { dataIndexInside: number }).dataIndexInside;
                const d = bufferData[idx];
                const pts = d.points.map((p) => api.coord([p.x, p.y]) as [number, number]);
                return {
                  type: 'polygon',
                  shape: { points: pts },
                  style: {
                    fill: 'rgba(56,189,248,0.16)',
                    stroke: 'rgba(56,189,248,0.70)',
                    lineWidth: 1.2,
                    lineDash: [7, 5],
                  },
                } as never;
              },
            },
          ]
        : []),
      {
        id: 'nets',
        type: 'custom',
        z: 5,
        data: netData as never,
        renderItem: (params: unknown, api: echarts.CustomSeriesRenderItemAPI) => {
          const idx = (params as { dataIndexInside: number }).dataIndexInside;
          const d = netData[idx];
          const a = api.coord([d.value[0], d.value[1]]) as [number, number];
          const b = api.coord([d.value[2], d.value[3]]) as [number, number];
          return {
            type: 'line',
            shape: { x1: a[0], y1: a[1], x2: b[0], y2: b[1] },
            style: {
              stroke: d.color,
              lineWidth: d.width,
              lineCap: 'round',
              opacity: 0.97,
              shadowBlur: d.shadow ? 7 : 0,
              shadowColor: d.color,
            },
          } as never;
        },
      },
      ...(state.showPosts && v.k >= 0.55
        ? [
            {
              id: 'posts',
              type: 'scatter' as const,
              z: 6,
              silent: true,
              data: postData,
              symbolSize: 2.6,
              itemStyle: { color: '#dbe4f0', borderColor: 'rgba(2,6,23,0.9)', borderWidth: 0.6, opacity: 0.85 },
            },
          ]
        : []),
      {
        id: 'stationLabels',
        type: 'custom',
        z: 8,
        silent: true,
        data: labelData as never,
        renderItem: (params: unknown, api: echarts.CustomSeriesRenderItemAPI) => {
          const idx = (params as { dataIndexInside: number }).dataIndexInside;
          const d = labelData[idx];
          const pt = api.coord([d.value[0], d.value[1]]) as [number, number];
          return {
            type: 'text',
            x: pt[0],
            y: pt[1],
            style: {
              text: d.text,
              x: pt[0],
              y: pt[1],
              textAlign: 'center',
              textVerticalAlign: 'middle',
              font: `600 10px ${FONT}`,
              fill: 'rgba(125,211,252,0.85)',
              backgroundColor: 'rgba(2,6,23,0.66)',
              padding: [2, 5],
              borderRadius: 4,
            },
          } as never;
        },
      },
      {
        id: 'curveMarkers',
        type: 'scatter',
        z: 7,
        cursor: 'pointer',
        data: curveData,
        symbolSize: 10,
        itemStyle: { color: '#fbbf24', borderColor: '#0b1220', borderWidth: 1.6 },
        label: {
          show: curveLabelVisible,
          formatter: (p: unknown) => (p as { data?: { name?: string } }).data?.name ?? '',
          position: 'top',
          distance: 6,
          color: '#fde68a',
          fontSize: 11,
          fontWeight: 700,
          fontFamily: FONT,
          backgroundColor: 'rgba(2,6,23,0.72)',
          padding: [2, 5],
          borderRadius: 4,
        },
        emphasis: { scale: 1.5, itemStyle: { color: '#fde047' } },
      },
      {
        id: 'zoneMarkers',
        type: 'scatter',
        z: 7,
        cursor: 'pointer',
        data: zoneData,
        symbol: 'diamond',
        symbolSize: 13,
        itemStyle: { color: '#38bdf8', borderColor: '#0b1220', borderWidth: 1.6 },
        label: {
          show: true,
          formatter: (p: unknown) => (p as { data?: { name?: string } }).data?.name ?? '',
          position: 'bottom',
          distance: 6,
          color: '#bae6fd',
          fontSize: 12,
          fontWeight: 700,
          fontFamily: FONT,
          backgroundColor: 'rgba(2,6,23,0.72)',
          padding: [2, 5],
          borderRadius: 4,
        },
        emphasis: { scale: 1.4 },
      },
      ...(focusLine
        ? [
            {
              id: 'focusLine',
              type: 'custom' as const,
              z: 9,
              silent: true,
              data: [focusLine] as never,
              renderItem: (params: unknown, api: echarts.CustomSeriesRenderItemAPI) => {
                const d = focusLine!;
                const a = api.coord([d.value[0], d.value[1]]) as [number, number];
                const b = api.coord([d.value[2], d.value[3]]) as [number, number];
                return {
                  type: 'line',
                  shape: { x1: a[0], y1: a[1], x2: b[0], y2: b[1] },
                  style: { stroke: FOCUS_AMBER, lineWidth: 7, lineCap: 'round', opacity: 0.95, shadowBlur: 14, shadowColor: FOCUS_AMBER },
                } as never;
              },
            },
          ]
        : []),
      ...(focusPoint
        ? [
            {
              id: 'focusPulse',
              type: 'effectScatter' as const,
              z: 10,
              silent: true,
              data: [{ value: focusPoint }],
              symbolSize: 13,
              rippleEffect: { period: 1.6, scale: 4, brushType: 'stroke' as const },
              itemStyle: { color: FOCUS_AMBER, shadowBlur: 10, shadowColor: FOCUS_AMBER },
            },
          ]
        : []),
    ],
  };

  // 把 segById 挂到 option 上供控制器点击/tooltip 使用（非 ECharts 字段，无副作用）
  (option as unknown as { __segById?: Map<string, Segment> }).__segById = segById;
  (option as unknown as { __postPoints?: PostPoint[] }).__postPoints = postData.map((p) => {
    const v = p.value as [number, number];
    return { id: p.postId, x: v[0], y: v[1] };
  });
  return option;
}

function tooltipHtml(
  p: { seriesId?: string; data?: Record<string, unknown>; name?: string },
  segById: Map<string, Segment>,
  track: TrackModel,
): string {
  const row = (k: string, v: string, color?: string) =>
    `<div style="display:flex;justify-content:space-between;gap:14px;line-height:1.7"><span style="color:#94a3b8">${k}</span><b style="color:${color ?? '#f1f5f9'}">${v}</b></div>`;
  if (p.seriesId === 'nets') {
    const d = p.data as unknown as NetDatum | undefined;
    const g = d ? segById.get(d.segId) : undefined;
    if (!g) return '';
    const prod = productById(g.productId);
    const sideName = g.side === 'L' ? '左侧' : '右侧';
    const sec = g.curveId ? track.curves.find((c) => c.id === g.curveId)?.name : track.zones.find((z) => g.s0 >= z.s0 && g.s0 <= z.s1)?.name ?? '直道';
    return `<div style="font-weight:700;margin-bottom:4px;color:#fff">网段 ${g.id} · ${sideName}</div>`
      + row('桩号', `${stationLabel(g.s0)} ~ ${stationLabel(g.s1)}`)
      + row('所属', sec ?? '—')
      + row('网高 / 等级', `${prod.height.toFixed(1)}m · ${prod.energy}`, ENERGY_META[prod.energy].color)
      + row('立柱间距', `${g.spacing.toFixed(2)}m（${g.density === 4 ? '常规' : g.density === 2 ? '加密' : '落地区' }）`)
      + row('侧向净空', `${g.clearance.toFixed(2)}m`, g.violation ? ALERT_RED : '#34d399')
      + (g.violation ? `<div style="margin-top:4px;color:${ALERT_RED};font-weight:700">⚠ 净空不足，点击定位 / 见下方告警表</div>` : '');
  }
  if (p.seriesId === 'curveMarkers') {
    const d = p.data as unknown as { curveId?: string; name?: string; radius?: number };
    const c = track.curves.find((q) => q.id === d?.curveId);
    if (!c) return d?.name ?? '弯道';
    return `<div style="font-weight:700;color:#fde68a">${c.name}</div>`
      + row('半径', `R=${c.radius}m`)
      + row('转角', `${c.angleDeg}°（${c.dir === 1 ? '左弯' : '右弯'}）`)
      + row('桩号', `${stationLabel(c.s0)} ~ ${stationLabel(c.s1)}`)
      + row('外侧', c.outerSide === 'L' ? '左侧加密' : '右侧加密', '#fbbf24')
      + `<div style="margin-top:4px;color:#7dd3fc">点击查看右侧规范逐项比对</div>`;
  }
  if (p.seriesId === 'zoneMarkers') {
    const d = p.data as unknown as { zoneId?: string; name?: string };
    const z = track.zones.find((q) => q.id === d?.zoneId);
    if (!z) return d?.name ?? '区段';
    return `<div style="font-weight:700;color:#bae6fd">${z.name}</div>`
      + row('桩号', `${stationLabel(z.s0)} ~ ${stationLabel(z.s1)}`)
      + `<div style="margin-top:4px;color:#7dd3fc">点击查看单独排布规则与比对</div>`;
  }
  return '';
}

// ---------------------------------------------------------------------------
// 控制器
// ---------------------------------------------------------------------------

export class ChartController {
  private container: HTMLDivElement;
  private overlay: HTMLCanvasElement;
  private octx: CanvasRenderingContext2D;
  chart: ECharts;
  private view: View;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  private ro: ResizeObserver;
  private renderQueued = false;
  private renderRaf = 0;
  private tweenRaf = 0;
  private labelRefreshTimer = 0;
  private segById = new Map<string, Segment>();
  private postPoints: PostPoint[] = [];
  private hiddenSegIds = new Set<string>();

  private drag: {
    postId: string;
    startX: number;
    startY: number;
    moved: boolean;
    raf: number;
    px: number;
    py: number;
  } | null = null;

  private pan: { startX: number; startY: number; cx: number; cy: number; moved: boolean } | null = null;
  private suppressClick = false;

  constructor(container: HTMLDivElement, overlay: HTMLCanvasElement) {
    this.container = container;
    this.overlay = overlay;
    this.octx = overlay.getContext('2d')!;
    this.chart = echarts.init(container, undefined, { renderer: 'canvas' });
    this.resizeOverlay();
    const b = state.track.bounds;
    this.view = fitViewToBounds(b, container.clientWidth || 1200, container.clientHeight || 800);
    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(container);
    this.bindEvents();
    this.render();
  }

  // ---- 渲染 ----
  scheduleRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    this.renderRaf = requestAnimationFrame(() => {
      this.renderQueued = false;
      this.renderRaf = 0;
      this.render();
    });
  }

  render(): void {
    const { w, h } = this.plot();
    const option = buildOption(this.view, this.hiddenSegIds, w, h);
    this.segById = (option as unknown as { __segById: Map<string, Segment> }).__segById;
    this.postPoints = (option as unknown as { __postPoints: PostPoint[] }).__postPoints;
    this.chart.setOption(option, true);
    this.applyView();
  }

  private plot() {
    return plotSize(this.chart);
  }

  private applyView(): void {
    const { w, h } = this.plot();
    const r = viewRanges(this.view, w, h);
    this.chart.setOption({ xAxis: { min: r.xMin, max: r.xMax }, yAxis: { min: r.yMin, max: r.yMax } });
  }

  private onResize(): void {
    this.chart.resize();
    this.resizeOverlay();
    this.applyView();
  }

  private resizeOverlay(): void {
    const rect = this.container.getBoundingClientRect();
    this.cssW = rect.width;
    this.cssH = rect.height;
    this.dpr = window.devicePixelRatio || 1;
    this.overlay.width = Math.max(1, Math.round(rect.width * this.dpr));
    this.overlay.height = Math.max(1, Math.round(rect.height * this.dpr));
    this.overlay.style.width = `${rect.width}px`;
    this.overlay.style.height = `${rect.height}px`;
  }

  // ---- 视图飞行 ----
  focusOn(req: FocusRequest): void {
    if (this.tweenRaf) cancelAnimationFrame(this.tweenRaf);
    const { w, h } = this.plot();
    const k = Math.min(w / req.span, h / req.span);
    const target: View = { cx: req.cx, cy: req.cy, k: Math.min(40, Math.max(0.02, k)) };
    const start = { ...this.view };
    const t0 = performance.now();
    const dur = 460;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      this.view = {
        cx: start.cx + (target.cx - start.cx) * e,
        cy: start.cy + (target.cy - start.cy) * e,
        k: start.k * Math.pow(target.k / start.k, e),
      };
      this.applyView();
      if (p < 1) {
        this.tweenRaf = requestAnimationFrame(step);
      } else {
        this.tweenRaf = 0;
        this.scheduleRender();
      }
    };
    this.tweenRaf = requestAnimationFrame(step);
  }

  zoomBy(factor: number): void {
    const { cw, ch } = this.plot();
    const px = cw / 2;
    const py = ch / 2;
    this.zoomAt(px, py, factor);
    this.debouncedLabelRefresh();
  }

  private zoomAt(px: number, py: number, factor: number): void {
    if (this.tweenRaf) {
      cancelAnimationFrame(this.tweenRaf);
      this.tweenRaf = 0;
    }
    const [wx, wy] = this.chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [px, py]) as [number, number];
    const { cw, ch } = this.plot();
    const maxDim = Math.max(state.track.bounds.maxX - state.track.bounds.minX, state.track.bounds.maxY - state.track.bounds.minY);
    const kMin = Math.min(this.plot().w, this.plot().h) / (maxDim * 1.6);
    const kNew = Math.min(80, Math.max(kMin, this.view.k * factor));
    this.view.k = kNew;
    this.view.cx = wx - (px - cw / 2) / kNew;
    this.view.cy = wy + (py - ch / 2) / kNew;
    this.applyView();
  }

  private debouncedLabelRefresh(): void {
    window.clearTimeout(this.labelRefreshTimer);
    this.labelRefreshTimer = window.setTimeout(() => this.scheduleRender(), 180);
  }

  // ---- 事件绑定（原生监听挂在 ECharts host 上，坐标用 host 矩形换算，避免分层 canvas 歧义） ----
  private bindEvents(): void {
    this.container.addEventListener('mousedown', this.onNativeMouseDown);
    this.container.addEventListener('wheel', this.onNativeWheel, { passive: false });
    this.chart.on('click', this.onChartClick as never);
  }

  private onChartClick = (params: unknown): void => {
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    const p = params as { seriesId?: string; data?: Record<string, unknown> };
    if (p.seriesId === 'nets') {
      const d = p.data as unknown as NetDatum | undefined;
      const g = d ? this.segById.get(d.segId) : undefined;
      if (g) state.pickSegment(g);
    } else if (p.seriesId === 'curveMarkers') {
      const d = p.data as unknown as { curveId?: string };
      if (d?.curveId) state.selectCurve(d.curveId);
    } else if (p.seriesId === 'zoneMarkers') {
      const d = p.data as unknown as { zoneId?: 'start-platform' | 'push' | 'runout' };
      if (d?.zoneId) state.selectZone(d.zoneId);
    }
  };

  private eventPos(ev: MouseEvent | WheelEvent): { px: number; py: number } {
    const rect = this.container.getBoundingClientRect();
    return { px: ev.clientX - rect.left, py: ev.clientY - rect.top };
  }

  private hitPost(px: number, py: number): PostPoint | null {
    let best: PostPoint | null = null;
    let bestD = 11 * 11;
    for (const pp of this.postPoints) {
      const xy = this.chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [pp.x, pp.y]) as [number, number];
      const dx = xy[0] - px;
      const dy = xy[1] - py;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) {
        bestD = d2;
        best = pp;
      }
    }
    return best;
  }

  private onNativeMouseDown = (ev: MouseEvent): void => {
    if (ev.button !== 0) return;
    if (this.tweenRaf) {
      cancelAnimationFrame(this.tweenRaf);
      this.tweenRaf = 0;
    }
    const { px, py } = this.eventPos(ev);
    const post = this.hitPost(px, py);
    if (post) {
      state.beginDrag(post.id);
      this.hiddenSegIds = new Set(
        state.layout.segments.filter((g) => g.postA === post.id || g.postB === post.id).map((g) => g.id),
      );
      this.render();
      this.drag = { postId: post.id, startX: px, startY: py, moved: false, raf: 0, px, py };
      window.addEventListener('mousemove', this.onWindowMove);
      window.addEventListener('mouseup', this.onWindowUp);
      this.overlay.style.display = 'block';
      ev.preventDefault();
    } else {
      this.pan = { startX: px, startY: py, cx: this.view.cx, cy: this.view.cy, moved: false };
      window.addEventListener('mousemove', this.onWindowMove);
      window.addEventListener('mouseup', this.onWindowUp);
      this.container.style.cursor = 'grabbing';
    }
  };

  private onNativeWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    const { px, py } = this.eventPos(ev);
    const factor = Math.exp(-ev.deltaY * 0.0014);
    this.zoomAt(px, py, factor);
    this.debouncedLabelRefresh();
  };

  private onWindowMove = (ev: MouseEvent): void => {
    const rect = this.container.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    if (this.drag) {
      if (Math.hypot(px - this.drag.startX, py - this.drag.startY) > 4) this.drag.moved = true;
      this.drag.px = px;
      this.drag.py = py;
      if (!this.drag.raf) {
        this.drag.raf = requestAnimationFrame(() => {
          if (!this.drag) return;
          this.drag.raf = 0;
          this.updateDragFrame();
        });
      }
    } else if (this.pan) {
      const dx = px - this.pan.startX;
      const dy = py - this.pan.startY;
      if (Math.hypot(dx, dy) > 4) this.pan.moved = true;
      this.view.cx = this.pan.cx - dx / this.view.k;
      this.view.cy = this.pan.cy + dy / this.view.k;
      this.applyView();
    }
  };

  private updateDragFrame(): void {
    if (!this.drag) return;
    const xy = this.chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [this.drag.px, this.drag.py]) as [number, number];
    const { s } = projectToCenter(state.track, xy[0], xy[1]);
    state.dragPostTo(this.drag.postId, s);
    this.drawDragOverlay();
  }

  private drawDragOverlay(): void {
    const ctx = this.octx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const post = state.layout.posts.find((p) => p.id === this.drag?.postId);
    if (!post) return;
    const adjacent = state.layout.segments.filter((g) => g.postA === post.id || g.postB === post.id);
    const toPx = (x: number, y: number) => this.chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [x, y]) as [number, number];

    ctx.lineCap = 'round';
    for (const g of adjacent) {
      const [a, b] = segmentCoords(state.track, g);
      const pa = toPx(a.x, a.y);
      const pb = toPx(b.x, b.y);
      ctx.strokeStyle = 'rgba(255,213,74,0.30)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();
      ctx.strokeStyle = FOCUS_AMBER;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.stroke();
    }

    const pp0 = netPointAt(state.track, post.s, post.side);
    const pp = toPx(pp0.x, pp0.y);
    ctx.beginPath();
    ctx.arc(pp[0], pp[1], 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#f59e0b';
    ctx.stroke();

    // 信息胶囊
    const text = state.dragInfo || '';
    if (text) {
      ctx.font = `600 12px ${FONT}`;
      const tw = ctx.measureText(text).width;
      let bx = pp[0] + 14;
      let by = pp[1] - 30;
      if (bx + tw + 20 > this.cssW) bx = pp[0] - tw - 30;
      if (by < 4) by = pp[1] + 14;
      ctx.fillStyle = 'rgba(2,6,23,0.92)';
      ctx.strokeStyle = 'rgba(245,158,11,0.7)';
      ctx.lineWidth = 1;
      this.roundRect(ctx, bx, by, tw + 18, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, bx + 9, by + 12);
    }
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private onWindowUp = (): void => {
    window.removeEventListener('mousemove', this.onWindowMove);
    window.removeEventListener('mouseup', this.onWindowUp);
    if (this.drag) {
      const moved = this.drag.moved;
      const postId = this.drag.postId;
      if (this.drag.raf) cancelAnimationFrame(this.drag.raf);
      this.drag = null;
      this.octx.setTransform(1, 0, 0, 1, 0, 0);
      this.octx.clearRect(0, 0, this.overlay.width, this.overlay.height);
      this.overlay.style.display = 'none';
      this.hiddenSegIds.clear();
      state.endDrag(); // → version++ → scheduleRender 全量提交
      this.suppressClick = moved;
      if (!moved) {
        const g = state.layout.segments.find((q) => q.postA === postId || q.postB === postId);
        if (g) state.pickSegment(g);
      }
    } else if (this.pan) {
      const moved = this.pan.moved;
      this.pan = null;
      this.container.style.cursor = '';
      this.suppressClick = moved;
      if (moved) this.scheduleRender();
    }
  };

  fitAll(): void {
    state.focusAll();
  }

  zoomButton(factor: number): void {
    this.zoomBy(factor);
  }

  destroy(): void {
    cancelAnimationFrame(this.tweenRaf);
    if (this.renderRaf) cancelAnimationFrame(this.renderRaf);
    if (this.drag?.raf) cancelAnimationFrame(this.drag.raf);
    window.clearTimeout(this.labelRefreshTimer);
    window.removeEventListener('mousemove', this.onWindowMove);
    window.removeEventListener('mouseup', this.onWindowUp);
    this.container.removeEventListener('mousedown', this.onNativeMouseDown);
    this.container.removeEventListener('wheel', this.onNativeWheel);
    this.ro.disconnect();
    this.chart.dispose();
  }
}
