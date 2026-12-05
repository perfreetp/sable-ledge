// 赛道几何与防护网排布领域模型
// 坐标：平面施工坐标，x 向右、y 向上（米）；桩号 s 沿中心线弧长累加。

export type PresetId = 'standard' | 'stress';
export type Side = 'L' | 'R';
export type EnergyClass = 'E1' | 'E2' | 'E3' | 'E4' | 'E5';
export type RegionKind =
  | 'start-platform'
  | 'push'
  | 'straight'
  | 'curve-inner'
  | 'curve-outer'
  | 'runout';
export type ZoneKind = 'start-platform' | 'push' | 'runout';

export interface Vec {
  x: number;
  y: number;
}

export interface CenterSample extends Vec {
  s: number; // 桩号（米）
  h: number; // 航向角（弧度，相对 +x）
}

export interface CurveInfo {
  id: string;
  name: string;
  s0: number;
  s1: number;
  radius: number;
  angleDeg: number;
  dir: 1 | -1; // +1 左弯（圆心在左侧），-1 右弯
  outerSide: Side; // 弯道外侧所在侧
  length: number;
}

export interface ZoneInfo {
  id: ZoneKind;
  name: string;
  s0: number;
  s1: number;
}

export interface Constraint {
  id: string;
  s0: number;
  s1: number;
  side: Side;
  offset: number; // 该侧防护网被迫收窄到的距中心线偏移（米）
  reason: string;
}

export interface TrackBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface TrackModel {
  preset: PresetId;
  name: string;
  totalLength: number;
  samples: CenterSample[];
  curves: CurveInfo[];
  zones: ZoneInfo[];
  constraints: Constraint[];
  elev0: number;
  grade: number; // 冰面纵坡（米/米，下降为正）
  bounds: TrackBounds;
}

export interface Post {
  id: string;
  side: Side;
  s: number;
}

export interface Segment {
  id: string;
  side: Side;
  s0: number;
  s1: number;
  postA: string;
  postB: string;
  region: RegionKind;
  curveId: string | null;
  spacing: number; // 实际柱距（米）
  density: 1 | 2 | 4; // 规则档位：4 常规 / 2 加密 / 1 落地区
  densified: boolean;
  productId: string;
  clearance: number; // 侧向净空（网面到赛道边缘，米）
  violation: boolean;
  constraintId: string | null;
  baseElev: number; // 网底基准标高
  topElev: number; // 网顶标高
}

export interface LayoutModel {
  posts: Post[];
  segments: Segment[];
}

export const CLEAR_MIN = 1.0; // 规范最小侧向净空（米，内置基准）
export const NET_OFFSET = 3.4; // 常规网面距中心线偏移
const DS = 1; // 中心线采样步长（米）

const round3 = (v: number) => Math.round(v * 1000) / 1000;
const round2 = (v: number) => Math.round(v * 100) / 100;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function stationLabel(s: number): string {
  const m = Math.max(0, s);
  const k = Math.floor(m / 1000);
  const r = m - k * 1000;
  return `K${k}+${r.toFixed(0).padStart(3, '0')}`;
}

/** 解析 “K0+120” / “120” / “K1+234.5” 为米 */
export function parseStation(text: string): number | null {
  const t = text.trim().replace(/[，,\s]/g, '').toUpperCase();
  if (!t) return null;
  const m = t.match(/^K?(\d+)\+(\d+(?:\.\d+)?)$/);
  if (m) return Number(m[1]) * 1000 + Number(m[2]);
  const n = Number(t.replace(/^K/, ''));
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------------------
// 赛道生成
// ---------------------------------------------------------------------------

type RecipeEl =
  | { kind: 'straight'; len: number; zone?: ZoneKind }
  | { kind: 'arc'; radius: number; deg: number; dir: 1 | -1; name: string };

function standardRecipe(): RecipeEl[] {
  return [
    { kind: 'straight', len: 12, zone: 'start-platform' },
    { kind: 'straight', len: 33, zone: 'push' },
    { kind: 'straight', len: 55 },
    { kind: 'arc', radius: 110, deg: 70, dir: 1, name: '1号弯' },
    { kind: 'straight', len: 35 },
    { kind: 'arc', radius: 85, deg: 90, dir: -1, name: '2号弯' },
    { kind: 'straight', len: 28 },
    { kind: 'arc', radius: 55, deg: 180, dir: 1, name: '3号螺旋弯' },
    { kind: 'straight', len: 22 },
    { kind: 'arc', radius: 48, deg: 120, dir: -1, name: '4号弯' },
    { kind: 'straight', len: 32 },
    { kind: 'arc', radius: 70, deg: 80, dir: 1, name: '5号弯' },
    { kind: 'straight', len: 28 },
    { kind: 'arc', radius: 40, deg: 150, dir: -1, name: '6号急弯' },
    { kind: 'straight', len: 38 },
    { kind: 'arc', radius: 95, deg: 60, dir: 1, name: '7号弯' },
    { kind: 'straight', len: 55 },
    { kind: 'straight', len: 180, zone: 'runout' },
  ];
}

function stressRecipe(): RecipeEl[] {
  const els: RecipeEl[] = [
    { kind: 'straight', len: 12, zone: 'start-platform' },
    { kind: 'straight', len: 33, zone: 'push' },
  ];
  // 每个模块为一组航向归零的 S 形蛇形：+60 / -120 / +60，净转角 0，
  // 整体持续向 +x 推进，形成约 25km 的长距离蜿蜒赛道（用于万段性能验证）。
  const MODULES = 24;
  for (let m = 0; m < MODULES; m++) {
    const tag = String(m + 1).padStart(2, '0');
    els.push({ kind: 'straight', len: 200 });
    els.push({ kind: 'arc', radius: 100, deg: 60, dir: 1, name: `压力区${tag}-A弯` });
    els.push({ kind: 'straight', len: 100 });
    els.push({ kind: 'arc', radius: 100, deg: 120, dir: -1, name: `压力区${tag}-B弯` });
    els.push({ kind: 'straight', len: 100 });
    els.push({ kind: 'arc', radius: 100, deg: 60, dir: 1, name: `压力区${tag}-C弯` });
    els.push({ kind: 'straight', len: 200 });
  }
  els.push({ kind: 'straight', len: 80 });
  els.push({ kind: 'straight', len: 200, zone: 'runout' });
  return els;
}

function buildTrack(preset: PresetId): TrackModel {
  const recipe = preset === 'standard' ? standardRecipe() : stressRecipe();
  const samples: CenterSample[] = [];
  const curves: CurveInfo[] = [];
  const zones: ZoneInfo[] = [];

  let x = 0;
  let y = 0;
  let h = 0;
  let s = 0;

  const pushSample = (sx: number, sy: number, ss: number, sh: number) => {
    const last = samples[samples.length - 1];
    if (last && Math.abs(last.s - ss) < 1e-7) return;
    samples.push({ x: sx, y: sy, s: round3(ss), h: sh });
  };

  pushSample(0, 0, 0, 0);

  for (const el of recipe) {
    if (el.kind === 'straight') {
      const n = Math.max(1, Math.ceil(el.len / DS));
      const hx = Math.cos(h);
      const hy = Math.sin(h);
      const z = el.zone;
      const zoneS0 = s;
      for (let i = 1; i <= n; i++) {
        const d = (el.len * i) / n;
        pushSample(x + hx * d, y + hy * d, s + d, h);
      }
      x += hx * el.len;
      y += hy * el.len;
      s += el.len;
      if (z) {
        const names: Record<ZoneKind, string> = {
          'start-platform': '出发台',
          push: '助滑道',
          runout: '落地区',
        };
        zones.push({ id: z, name: names[z], s0: round3(zoneS0), s1: round3(s) });
      }
    } else {
      const R = el.radius;
      const theta = (el.deg * Math.PI) / 180 * el.dir;
      const L = R * Math.abs(theta);
      const s0 = s;
      // 圆心 = 起点 + R*dir*左法向
      const nLx = -Math.sin(h);
      const nLy = Math.cos(h);
      const cx = x + R * el.dir * nLx;
      const cy = y + R * el.dir * nLy;
      const v0x = x - cx;
      const v0y = y - cy;
      const n = Math.max(1, Math.ceil(L / DS));
      for (let i = 1; i <= n; i++) {
        const t = (theta * i) / n;
        const ct = Math.cos(t);
        const st = Math.sin(t);
        const rx = v0x * ct - v0y * st;
        const ry = v0x * st + v0y * ct;
        pushSample(cx + rx, cy + ry, s + (L * i) / n, h + t);
      }
      // 推进到弧终点状态
      const endT = theta;
      const ct = Math.cos(endT);
      const st = Math.sin(endT);
      x = cx + (v0x * ct - v0y * st);
      y = cy + (v0x * st + v0y * ct);
      h = h + endT;
      s += L;
      curves.push({
        id: `C${String(curves.length + 1).padStart(2, '0')}`,
        name: el.name,
        s0: round3(s0),
        s1: round3(s),
        radius: R,
        angleDeg: el.deg,
        dir: el.dir,
        outerSide: el.dir === 1 ? 'R' : 'L',
        length: round3(L),
      });
    }
  }

  const constraints: Constraint[] =
    preset === 'standard'
      ? [
          { id: 'X1', s0: 240, s1: 262, side: 'L', offset: 2.3, reason: '外侧紧邻挡墙，网位收窄' },
          { id: 'X2', s0: 606, s1: 622, side: 'R', offset: 2.5, reason: '桥涵段走廊受限' },
          { id: 'X3', s0: 995, s1: 1020, side: 'L', offset: 2.4, reason: '傍山边坡侧场地收窄' },
          { id: 'X4', s0: 1252, s1: 1282, side: 'R', offset: 2.6, reason: '落地区附属设备占位' },
        ]
      : [
          { id: 'X1', s0: 1500, s1: 1560, side: 'R', offset: 2.4, reason: '压力段检修通道受限' },
          { id: 'X2', s0: 4200, s1: 4260, side: 'L', offset: 2.5, reason: '压力段挡墙收窄' },
          { id: 'X3', s0: 7800, s1: 7850, side: 'R', offset: 2.3, reason: '压力段桥涵受限' },
          { id: 'X4', s0: 12000, s1: 12060, side: 'L', offset: 2.5, reason: '压力段边坡收窄' },
          { id: 'X5', s0: 15600, s1: 15660, side: 'R', offset: 2.4, reason: '压力段设备占位' },
        ];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of samples) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const pad = 12;
  const bounds: TrackBounds = {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad + 8,
    maxY: maxY + pad + 8,
  };

  return {
    preset,
    name: preset === 'standard' ? '标准雪车赛道（约1.4km）' : '万段性能压测赛道（约18km）',
    totalLength: round3(s),
    samples,
    curves,
    zones,
    constraints,
    elev0: 1000,
    grade: preset === 'standard' ? 0.085 : 0.02,
    bounds,
  };
}

export function buildTrackModel(preset: PresetId): TrackModel {
  return buildTrack(preset);
}

// ---------------------------------------------------------------------------
// 几何查询
// ---------------------------------------------------------------------------

export function pointAtS(track: TrackModel, s: number): CenterSample {
  const S = track.samples;
  if (s <= S[0].s) return { ...S[0], s };
  const last = S[S.length - 1];
  if (s >= last.s) return { ...last, s };
  let lo = 0;
  let hi = S.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (S[mid].s <= s) lo = mid;
    else hi = mid;
  }
  const a = S[lo];
  const b = S[hi];
  const t = (s - a.s) / (b.s - a.s || 1);
  return {
    s,
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    h: a.h + (b.h - a.h) * t,
  };
}

export function elevAt(track: TrackModel, s: number): number {
  return track.elev0 - track.grade * s;
}

/** 出发台台面标高（台面近似水平，高于冰面起点 0.9m） */
export function deckElevAt(track: TrackModel, s: number): number {
  return elevAt(track, 0) + 0.9;
}

export function zoneAt(track: TrackModel, s: number): ZoneInfo | undefined {
  return track.zones.find((z) => s >= z.s0 - 1e-6 && s <= z.s1 + 1e-6);
}

export function curveAt(track: TrackModel, s: number): CurveInfo | undefined {
  return track.curves.find((c) => s >= c.s0 - 1e-6 && s <= c.s1 + 1e-6);
}

export function constraintAt(track: TrackModel, s: number, side: Side): Constraint | undefined {
  return track.constraints.find((c) => c.side === side && s >= c.s0 - 1e-6 && s <= c.s1 + 1e-6);
}

/** 网面距中心线的横向偏移（米） */
export function netOffsetAt(track: TrackModel, s: number, side: Side): number {
  const con = constraintAt(track, s, side);
  if (con) return con.offset;
  const z = zoneAt(track, s);
  if (z?.id === 'start-platform') return 5.4;
  if (z?.id === 'push') return 3.2;
  return NET_OFFSET;
}

/** 赛道边缘（冰面+护墙）距中心线偏移 */
export function edgeOffsetAt(track: TrackModel, s: number): number {
  const z = zoneAt(track, s);
  if (z?.id === 'start-platform') return 4.0;
  if (z?.id === 'push') return 2.15;
  return 1.85;
}

export function netPointAt(track: TrackModel, s: number, side: Side): Vec {
  const c = pointAtS(track, s);
  const d = netOffsetAt(track, s, side);
  const sign = side === 'L' ? 1 : -1;
  // 左法向 nL = (-sin h, cos h)
  return {
    x: c.x + sign * d * -Math.sin(c.h),
    y: c.y + sign * d * Math.cos(c.h),
  };
}

/** 把平面点投影到中心线折线，返回最近桩号 */
export function projectToCenter(track: TrackModel, x: number, y: number): { s: number; dist: number } {
  const S = track.samples;
  let bestS = 0;
  let bestD2 = Infinity;
  for (let i = 0; i < S.length - 1; i++) {
    const a = S[i];
    const b = S[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    let t = ((x - a.x) * dx + (y - a.y) * dy) / l2;
    t = clamp(t, 0, 1);
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    const d2 = (x - px) * (x - px) + (y - py) * (y - py);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestS = a.s + (b.s - a.s) * t;
    }
  }
  return { s: bestS, dist: Math.sqrt(bestD2) };
}

// ---------------------------------------------------------------------------
// 排布规则与网段/立柱生成
// ---------------------------------------------------------------------------

interface Rule {
  region: RegionKind;
  curveId: string | null;
  step: 1 | 2 | 4;
  constraintId: string | null;
}

export function ruleAt(track: TrackModel, s: number, side: Side): Rule {
  const zone = zoneAt(track, s);
  const curve = curveAt(track, s);
  const con = constraintAt(track, s, side);
  const constraintId = con?.id ?? null;
  if (zone?.id === 'runout') return { region: 'runout', curveId: curve?.id ?? null, step: 1, constraintId };
  if (zone?.id === 'start-platform') return { region: 'start-platform', curveId: null, step: 2, constraintId };
  if (zone?.id === 'push') return { region: 'push', curveId: null, step: 2, constraintId };
  if (curve) {
    const outer = curve.outerSide === side;
    return {
      region: outer ? 'curve-outer' : 'curve-inner',
      curveId: curve.id,
      step: outer ? 2 : 4,
      constraintId,
    };
  }
  return { region: 'straight', curveId: null, step: 4, constraintId };
}

export function recommendedProductId(rule: Rule, track: TrackModel): string {
  switch (rule.region) {
    case 'start-platform':
      return 'P30-E4'; // 台面侧 3.0m / E4，网高自台面起算
    case 'push':
      return 'P18-E2';
    case 'runout':
      return 'P20-E3';
    case 'curve-outer': {
      const c = track.curves.find((q) => q.id === rule.curveId);
      return c && c.radius < 55 ? 'P25-E4' : 'P20-E3';
    }
    case 'curve-inner':
      return 'P15-E2';
    default:
      return 'P15-E2';
  }
}

export function clearanceAt(track: TrackModel, s: number, side: Side): number {
  return netOffsetAt(track, s, side) - edgeOffsetAt(track, s);
}

export function createLayout(track: TrackModel): LayoutModel {
  const posts: Post[] = [];
  const segments: Segment[] = [];
  let segSeq = 0;
  const postSeq: Record<Side, number> = { L: 0, R: 0 };
  const productHeight = (id: string) => PRODUCT_HEIGHT[id] ?? 1.5;

  for (const side of ['L', 'R'] as Side[]) {
    const boundSet = new Set<number>([0, track.totalLength]);
    for (const z of track.zones) {
      boundSet.add(z.s0);
      boundSet.add(z.s1);
    }
    for (const c of track.curves) {
      boundSet.add(c.s0);
      boundSet.add(c.s1);
    }
    for (const c of track.constraints.filter((q) => q.side === side)) {
      boundSet.add(c.s0);
      boundSet.add(c.s1);
    }
    const bounds = [...boundSet]
      .sort((a, b) => a - b)
      .filter((v, i, arr) => i === 0 || Math.abs(v - arr[i - 1]) > 1e-6);

    const sidePosts: Post[] = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const a = bounds[i];
      const b = bounds[i + 1];
      if (b - a < 1e-6) continue;
      const mid = (a + b) / 2;
      const rule = ruleAt(track, mid, side);
      // 每个规则区间内按档距等分，保证实际柱距不超过规则值且边界有立柱
      const n = Math.max(1, Math.round((b - a) / rule.step));
      const d = (b - a) / n;
      for (let k = 0; k <= n; k++) {
        const s = round3(a + k * d);
        const last = sidePosts[sidePosts.length - 1];
        if (last && Math.abs(last.s - s) < 1e-6) continue;
        const post: Post = { id: `P${side}${String(++postSeq[side]).padStart(4, '0')}`, side, s };
        sidePosts.push(post);
        posts.push(post);
      }
    }

    for (let i = 0; i < sidePosts.length - 1; i++) {
      const p0 = sidePosts[i];
      const p1 = sidePosts[i + 1];
      const s0 = p0.s;
      const s1 = p1.s;
      const mid = (s0 + s1) / 2;
      const rule = ruleAt(track, mid, side);
      const productId = recommendedProductId(rule, track);
      const cl = clearanceAt(track, mid, side);
      const baseElev = rule.region === 'start-platform' ? deckElevAt(track, mid) : elevAt(track, mid);
      segments.push({
        id: `N${String(++segSeq).padStart(5, '0')}`,
        side,
        s0,
        s1,
        postA: p0.id,
        postB: p1.id,
        region: rule.region,
        curveId: rule.curveId,
        spacing: round2(s1 - s0),
        density: rule.step,
        densified: rule.step < 4,
        productId,
        clearance: round2(cl),
        violation: cl < CLEAR_MIN - 1e-6,
        constraintId: rule.constraintId,
        baseElev: round2(baseElev),
        topElev: round2(baseElev + productHeight(productId)),
      });
    }
  }
  return { posts, segments };
}

// 产品高度表（与 catalog.ts 的 PRODUCTS 保持一致，这里避免循环依赖）
import { PRODUCTS } from './catalog';
const PRODUCT_HEIGHT: Record<string, number> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p.height]));

/** 拖拽立柱：更新柱位并重排相邻网段 */
export function movePostInLayout(layout: LayoutModel, track: TrackModel, postId: string, newS: number): void {
  const post = layout.posts.find((p) => p.id === postId);
  if (!post) return;
  const sameSide = layout.posts.filter((p) => p.side === post.side).sort((a, b) => a.s - b.s);
  const idx = sameSide.findIndex((p) => p.id === postId);
  const prev = sameSide[idx - 1];
  const next = sameSide[idx + 1];
  const lo = prev ? prev.s + 0.25 : 0;
  const hi = next ? next.s - 0.25 : track.totalLength;
  post.s = round3(clamp(newS, lo, hi));

  const byId = new Map(layout.posts.map((p) => [p.id, p]));
  for (const seg of layout.segments) {
    if (seg.postA !== postId && seg.postB !== postId) continue;
    const a = byId.get(seg.postA)!;
    const b = byId.get(seg.postB)!;
    seg.s0 = a.s;
    seg.s1 = b.s;
    seg.spacing = round2(Math.abs(b.s - a.s));
    const mid = (seg.s0 + seg.s1) / 2;
    const rule = ruleAt(track, mid, seg.side);
    seg.region = rule.region;
    seg.curveId = rule.curveId;
    seg.constraintId = rule.constraintId;
    const cl = clearanceAt(track, mid, seg.side);
    seg.clearance = round2(cl);
    seg.violation = cl < CLEAR_MIN - 1e-6;
    seg.baseElev = round2(rule.region === 'start-platform' ? deckElevAt(track, mid) : elevAt(track, mid));
    const h = PRODUCT_HEIGHT[seg.productId] ?? 1.5;
    seg.topElev = round2(seg.baseElev + h);
  }
}

/** 批量套用产品到与桩号区间相交的网段 */
export function applyProductToSegments(
  layout: LayoutModel,
  productId: string,
  scope: { kind: 'all' } | { kind: 'range'; s0: number; s1: number } | { kind: 'station'; ids: Set<string> },
): number {
  const product = PRODUCTS.find((p) => p.id === productId);
  if (!product) return 0;
  let count = 0;
  for (const seg of layout.segments) {
    let hit = false;
    if (scope.kind === 'all') hit = true;
    else if (scope.kind === 'range') hit = seg.s1 > scope.s0 + 1e-6 && seg.s0 < scope.s1 - 1e-6;
    else hit = scope.ids.has(seg.id);
    if (!hit) continue;
    seg.productId = productId;
    seg.topElev = round2(seg.baseElev + product.height);
    count++;
  }
  return count;
}

/** 取网段两端的网面坐标 */
export function segmentCoords(track: TrackModel, seg: Segment): [Vec, Vec] {
  return [netPointAt(track, seg.s0, seg.side), netPointAt(track, seg.s1, seg.side)];
}

/** 落地区缓冲带多边形（两侧各铺 bufferWidth 米，自赛道边缘向外） */
export function bufferBandPolygon(track: TrackModel, bufferWidth: number): Vec[] {
  const run = track.zones.find((z) => z.id === 'runout');
  if (!run) return [];
  const left: Vec[] = [];
  const right: Vec[] = [];
  const steps = Math.max(2, Math.ceil((run.s1 - run.s0) / 4));
  for (let i = 0; i <= steps; i++) {
    const s = run.s0 + ((run.s1 - run.s0) * i) / steps;
    const c = pointAtS(track, s);
    const outerL = edgeOffsetAt(track, s) + bufferWidth;
    const outerR = edgeOffsetAt(track, s) + bufferWidth;
    const sign = 1;
    left.push({ x: c.x + sign * outerL * -Math.sin(c.h), y: c.y + sign * outerL * Math.cos(c.h) });
    right.push({
      x: c.x + -1 * outerR * -Math.sin(c.h),
      y: c.y + -1 * outerR * Math.cos(c.h),
    });
  }
  return [...left, ...right.reverse()];
}
