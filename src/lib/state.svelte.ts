// 全局应用状态（Svelte 5 runes store，.svelte.ts 内可直接使用 $state）
import {
  buildTrackModel,
  createLayout,
  movePostInLayout,
  applyProductToSegments,
  segmentCoords,
  stationLabel,
  parseStation,
  type PresetId,
  type TrackModel,
  type LayoutModel,
  type Segment,
  type CurveInfo,
  type ZoneKind,
  type ZoneInfo,
} from './domain';
import {
  PRODUCTS,
  evaluateCurve,
  evaluateZone,
  violationSegments,
  buildStakeoutCSV,
  downloadText,
  productById,
  type SectionReport,
} from './catalog';

export type Selection =
  | { type: 'curve'; id: string }
  | { type: 'zone'; id: ZoneKind }
  | { type: 'segment'; id: string }
  | null;

export interface FocusRequest {
  nonce: number;
  cx: number;
  cy: number;
  span: number; // 期望视口长边对应的世界米数
  segId?: string;
}

export interface Toast {
  id: number;
  text: string;
  kind: 'ok' | 'warn';
}

class AppState {
  preset = $state<PresetId>('standard');
  track = $state<TrackModel>(buildTrackModel('standard'));
  layout = $state<LayoutModel>(createLayout(this.track));
  version = $state(0); // 结构/数据整体重绘 tick
  productId = $state<string>('P20-E3');
  applyScope = $state<'all' | 'section' | 'range'>('all');
  rangeFrom = $state('K0+000');
  rangeTo = $state('K0+200');

  showBuffer = $state(true);
  bufferWidth = $state(9);
  showPosts = $state(true);
  showLabels = $state(true);
  showCenterline = $state(true);

  selection = $state<Selection>({ type: 'curve', id: 'C01' });
  highlightSegId = $state<string | null>(null);
  focus = $state<FocusRequest | null>(null);
  draggingPostId = $state<string | null>(null);
  dragInfo = $state('');
  toast = $state<Toast | null>(null);
  exportOpen = $state(false);

  private toastSeq = 0;
  private focusSeq = 0;

  // ---- 派生数据 ----
  get violations(): Segment[] {
    return violationSegments(this.layout);
  }

  get segmentCount(): number {
    return this.layout.segments.length;
  }

  get postCount(): number {
    return this.layout.posts.length;
  }

  get violationCount(): number {
    return this.layout.segments.reduce((n, g) => n + (g.violation ? 1 : 0), 0);
  }

  get selectedCurve(): CurveInfo | null {
    if (this.selection?.type !== 'curve') return null;
    return this.track.curves.find((c) => c.id === this.selection!.id) ?? null;
  }

  get selectedZone(): ZoneInfo | null {
    if (this.selection?.type !== 'zone') return null;
    return this.track.zones.find((z) => z.id === this.selection!.id) ?? null;
  }

  get report(): SectionReport | null {
    const c = this.selectedCurve;
    if (c) return evaluateCurve(this.track, this.layout, c);
    const z = this.selectedZone;
    if (z) return evaluateZone(this.track, this.layout, z);
    if (this.selection?.type === 'segment') {
      const seg = this.layout.segments.find((g) => g.id === this.selection!.id);
      if (seg?.curveId) {
        const cv = this.track.curves.find((q) => q.id === seg.curveId);
        if (cv) return evaluateCurve(this.track, this.layout, cv);
      }
      const z2 = this.track.zones.find((zz) => seg && seg.s0 >= zz.s0 && seg.s0 <= zz.s1);
      if (z2) return evaluateZone(this.track, this.layout, z2);
    }
    return null;
  }

  get currentProduct() {
    return productById(this.productId);
  }

  /** 选中的独立网段（点击直道告警 / 网段且不归属弯道或特殊区段时） */
  get selectedSegment(): Segment | null {
    if (this.selection?.type === 'segment') {
      return this.layout.segments.find((g) => g.id === this.selection!.id) ?? null;
    }
    return null;
  }

  showToast(text: string, kind: 'ok' | 'warn' = 'ok'): void {
    const id = ++this.toastSeq;
    this.toast = { id, text, kind };
    window.setTimeout(() => {
      if (this.toast?.id === id) this.toast = null;
    }, 3200);
  }

  bump(): void {
    this.version++;
  }

  // ---- 赛道预设 ----
  switchPreset(p: PresetId): void {
    if (p === this.preset) return;
    this.preset = p;
    this.track = buildTrackModel(p);
    this.layout = createLayout(this.track);
    this.highlightSegId = null;
    this.draggingPostId = null;
    this.selection = { type: 'curve', id: this.track.curves[0]?.id ?? '' };
    this.rangeFrom = stationLabel(0);
    this.rangeTo = stationLabel(Math.min(200, this.track.totalLength));
    this.bump();
    this.focusAll();
    this.showToast(`已载入${this.track.name}：${this.layout.segments.length} 个网段、${this.layout.posts.length} 根立柱`);
  }

  resetLayout(): void {
    this.layout = createLayout(this.track);
    this.highlightSegId = null;
    this.bump();
    this.showToast('已按规则重新生成全部网段与立柱');
  }

  // ---- 功能2：产品批量套用 ----
  applyProduct(): void {
    const product = this.currentProduct;
    let scope: { kind: 'all' } | { kind: 'range'; s0: number; s1: number };
    let scopeLabel = '整条赛道';
    if (this.applyScope === 'all') {
      scope = { kind: 'all' };
    } else if (this.applyScope === 'section') {
      const r = this.sectionRange();
      if (!r) {
        this.showToast('请先在图上点选一个弯道或区段', 'warn');
        return;
      }
      scope = { kind: 'range', s0: r.s0, s1: r.s1 };
      scopeLabel = r.label;
    } else {
      const s0 = parseStation(this.rangeFrom);
      const s1 = parseStation(this.rangeTo);
      if (s0 === null || s1 === null || s1 <= s0) {
        this.showToast('桩号范围格式不正确，示例：K0+100 ~ K0+300', 'warn');
        return;
      }
      scope = { kind: 'range', s0: Math.max(0, s0), s1: Math.min(this.track.totalLength, s1) };
      scopeLabel = `${stationLabel(scope.s0)}~${stationLabel(scope.s1)}`;
    }
    const n = applyProductToSegments(this.layout, product.id, scope);
    this.bump();
    this.showToast(`已将「${product.name}」（网高${product.height}m / ${product.energy}）套用到 ${scopeLabel} 的 ${n} 个网段`);
  }

  sectionRange(): { s0: number; s1: number; label: string } | null {
    const c = this.selectedCurve;
    if (c) return { s0: c.s0, s1: c.s1, label: c.name };
    const z = this.selectedZone;
    if (z) return { s0: z.s0, s1: z.s1, label: z.name };
    if (this.selection?.type === 'segment') {
      const seg = this.layout.segments.find((g) => g.id === this.selection!.id);
      if (seg) return { s0: seg.s0, s1: seg.s1, label: `网段 ${seg.id}` };
    }
    return null;
  }

  // ---- 选择与定位 ----
  selectCurve(id: string, locate = true): void {
    this.selection = { type: 'curve', id };
    this.highlightSegId = null;
    this.bump();
    if (locate) {
      const c = this.track.curves.find((q) => q.id === id);
      if (c) this.focusSection(c.s0, c.s1, 1.5);
    }
  }

  selectZone(id: ZoneKind, locate = true): void {
    this.selection = { type: 'zone', id };
    this.highlightSegId = null;
    this.bump();
    if (locate) {
      const z = this.track.zones.find((q) => q.id === id);
      if (z) this.focusSection(z.s0, z.s1, 1.6);
    }
  }

  /** 点击图上网段：定位高亮并联动右侧报告 */
  pickSegment(seg: Segment): void {
    this.highlightSegId = seg.id;
    if (seg.curveId) {
      this.selection = { type: 'curve', id: seg.curveId };
    } else {
      const z = this.track.zones.find((zz) => seg.s0 >= zz.s0 && seg.s0 <= zz.s1);
      this.selection = z ? { type: 'zone', id: z.id } : { type: 'segment', id: seg.id };
    }
    this.bump();
    this.focusSegment(seg);
  }

  /** 功能7：告警列表点击 → 图上定位 */
  locateViolation(seg: Segment): void {
    this.highlightSegId = seg.id;
    if (seg.curveId) this.selection = { type: 'curve', id: seg.curveId };
    else {
      const z = this.track.zones.find((zz) => seg.s0 >= zz.s0 && seg.s0 <= zz.s1);
      this.selection = z ? { type: 'zone', id: z.id } : { type: 'segment', id: seg.id };
    }
    this.bump();
    this.focusSegment(seg);
  }

  focusSegment(seg: Segment): void {
    const [p0, p1] = segmentCoords(this.track, seg);
    const cx = (p0.x + p1.x) / 2;
    const cy = (p0.y + p1.y) / 2;
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    this.focus = { nonce: ++this.focusSeq, cx, cy, span: Math.max(46, len * 6 + 26), segId: seg.id };
  }

  focusSection(s0: number, s1: number, padFactor = 1.4): void {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of this.track.samples) {
      if (p.s < s0 - 2 || p.s > s1 + 2) continue;
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const pad = 10;
    minX -= pad;
    maxX += pad;
    minY -= pad;
    maxY += pad;
    const w = maxX - minX;
    const h = maxY - minY;
    this.focus = {
      nonce: ++this.focusSeq,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      span: Math.max(w, h) * padFactor,
    };
  }

  focusAll(): void {
    const b = this.track.bounds;
    this.focus = {
      nonce: ++this.focusSeq,
      cx: (b.minX + b.maxX) / 2,
      cy: (b.minY + b.maxY) / 2,
      span: Math.max(b.maxX - b.minX, b.maxY - b.minY) * 1.02,
    };
  }

  // ---- 功能4：拖立柱 ----
  beginDrag(postId: string): void {
    this.draggingPostId = postId;
    const p = this.layout.posts.find((q) => q.id === postId);
    this.dragInfo = p ? `拖动立柱 ${postId}（${p.side === 'L' ? '左' : '右'}侧 · ${stationLabel(p.s)}）` : '';
  }

  dragPostTo(postId: string, s: number): void {
    movePostInLayout(this.layout, this.track, postId, s);
    const p = this.layout.posts.find((q) => q.id === postId);
    if (p) this.dragInfo = `立柱 ${postId} → ${stationLabel(p.s)}（相邻网段已重排）`;
  }

  endDrag(): void {
    if (this.draggingPostId) {
      this.draggingPostId = null;
      this.dragInfo = '';
      this.bump();
    }
  }

  // ---- 功能9：导出 ----
  exportCSV(): void {
    const csv = buildStakeoutCSV(this.track, this.layout);
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    downloadText(`防护网施工放样_${this.preset}_${stamp}.csv`, csv);
    this.showToast('已导出 CSV：含网段表 + 立柱放样表（按桩号排序，含施工坐标）');
  }

  exportJSON(): void {
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const data = {
      exportedAt: new Date().toISOString(),
      track: {
        name: this.track.name,
        totalLength: this.track.totalLength,
        curves: this.track.curves,
        zones: this.track.zones,
        constraints: this.track.constraints,
      },
      products: PRODUCTS,
      posts: this.layout.posts,
      segments: this.layout.segments,
    };
    downloadText(`防护网排布数据_${this.preset}_${stamp}.json`, JSON.stringify(data, null, 2), 'application/json;charset=utf-8');
    this.showToast('已导出完整 JSON 排布数据');
  }
}

export const state = new AppState();
