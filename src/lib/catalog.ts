// 防护网产品目录、规范基准、合规逐项比对、施工放样导出

import {
  type EnergyClass,
  type LayoutModel,
  type Segment,
  type TrackModel,
  type CurveInfo,
  type ZoneInfo,
  stationLabel,
  segmentCoords,
} from './domain';

export interface NetProduct {
  id: string;
  name: string;
  height: number; // 网高（米，自网底基准面起）
  energy: EnergyClass; // 吸能等级
  color: string; // 网段着色（按等级）
  postSpacing: number; // 产品配套最大柱距（米）
  note: string;
}

export const ENERGY_ORDER: EnergyClass[] = ['E1', 'E2', 'E3', 'E4', 'E5'];

export const ENERGY_META: Record<EnergyClass, { label: string; color: string; desc: string }> = {
  E1: { label: 'E1 轻型', color: '#5b8def', desc: '低速直道 / 临时隔离' },
  E2: { label: 'E2 标准', color: '#22c3a6', desc: '常规直道标配' },
  E3: { label: 'E3 加强', color: '#f5a623', desc: '弯道外侧 / 落地区' },
  E4: { label: 'E4 高吸能', color: '#ef5b5b', desc: '急弯 / 出发台高落差' },
  E5: { label: 'E5 特级', color: '#b06bff', desc: '极限工况 / 特殊区段' },
};

export const PRODUCTS: NetProduct[] = [
  { id: 'P12-E1', name: 'NW-120 轻型网', height: 1.2, energy: 'E1', color: ENERGY_META.E1.color, postSpacing: 4, note: '网高1.2m · E1' },
  { id: 'P15-E2', name: 'NW-150 标准网', height: 1.5, energy: 'E2', color: ENERGY_META.E2.color, postSpacing: 4, note: '网高1.5m · E2' },
  { id: 'P18-E2', name: 'NW-180 加高网', height: 1.8, energy: 'E2', color: ENERGY_META.E2.color, postSpacing: 4, note: '网高1.8m · E2' },
  { id: 'P20-E3', name: 'NW-200 加强网', height: 2.0, energy: 'E3', color: ENERGY_META.E3.color, postSpacing: 2, note: '网高2.0m · E3' },
  { id: 'P25-E4', name: 'NW-250 高吸能网', height: 2.5, energy: 'E4', color: ENERGY_META.E4.color, postSpacing: 2, note: '网高2.5m · E4' },
  { id: 'P30-E4', name: 'NW-300 高台网', height: 3.0, energy: 'E4', color: ENERGY_META.E4.color, postSpacing: 2, note: '网高3.0m · E4（台面起算）' },
  { id: 'P30-E5', name: 'NW-300 特级网', height: 3.0, energy: 'E5', color: ENERGY_META.E5.color, postSpacing: 2, note: '网高3.0m · E5' },
];

export function productById(id: string): NetProduct {
  return PRODUCTS.find((p) => p.id === id) ?? PRODUCTS[1];
}

export function energyRank(e: EnergyClass): number {
  return ENERGY_ORDER.indexOf(e);
}

// ---------------------------------------------------------------------------
// 规范基准（内置示例值，可按项目规范替换）
// ---------------------------------------------------------------------------

export interface SpecItem {
  key: string;
  label: string;
  actual: string;
  required: string;
  pass: boolean;
  detail?: string;
}

export interface SectionReport {
  title: string;
  rangeLabel: string;
  kind: 'curve' | 'zone';
  segCount: number;
  postCount: number;
  heightMin: number;
  heightMax: number;
  energyMax: EnergyClass;
  spacingMax: number;
  clearanceMin: number;
  items: SpecItem[];
  passCount: number;
  failCount: number;
}

function segmentsOfRange(layout: LayoutModel, s0: number, s1: number): Segment[] {
  return layout.segments.filter((g) => g.s1 > s0 + 1e-6 && g.s0 < s1 - 1e-6);
}

function postsOfRange(layout: LayoutModel, s0: number, s1: number, side?: string): number {
  return layout.posts.filter((p) => p.s >= s0 - 0.01 && p.s <= s1 + 0.01 && (!side || p.side === side)).length;
}

/** 弯道合规逐项比对 */
export function evaluateCurve(track: TrackModel, layout: LayoutModel, curve: CurveInfo): SectionReport {
  const segs = segmentsOfRange(layout, curve.s0, curve.s1);
  const outer = segs.filter((g) => g.side === curve.outerSide);
  const inner = segs.filter((g) => g.side !== curve.outerSide);
  const posts = postsOfRange(layout, curve.s0, curve.s1);
  const products = segs.map((g) => productById(g.productId));
  const hMin = Math.min(...products.map((p) => p.height));
  const hMax = Math.max(...products.map((p) => p.height));
  const eMaxRank = Math.max(...products.map((p) => energyRank(p.energy)));
  const eMax = ENERGY_ORDER[eMaxRank];
  const spMax = Math.max(...segs.map((g) => g.spacing));
  const clMin = Math.min(...segs.map((g) => g.clearance));
  const tight = curve.radius < 55;

  // 规范要求：弯道外侧网高 ≥ 2.0m（R<55 急弯 ≥2.5m）；吸能 ≥ E3（急弯 ≥ E4）；
  // 外侧柱距 ≤2m；内侧 ≤4m；净空 ≥1.0m。
  const reqOuterH = tight ? 2.5 : 2.0;
  const reqOuterE: EnergyClass = tight ? 'E4' : 'E3';
  const outerHMin = Math.min(...outer.map((g) => productById(g.productId).height));
  const outerEMax = ENERGY_ORDER[Math.max(...outer.map((g) => energyRank(productById(g.productId).energy)))];
  const outerSpMax = Math.max(...outer.map((g) => g.spacing));
  const innerSpMax = inner.length ? Math.max(...inner.map((g) => g.spacing)) : 0;

  const items: SpecItem[] = [
    {
      key: 'outer-height',
      label: '弯道外侧网高',
      actual: `${outerHMin.toFixed(1)} m`,
      required: `≥ ${reqOuterH.toFixed(1)} m${tight ? '（R<55 急弯加严）' : ''}`,
      pass: outerHMin + 1e-9 >= reqOuterH,
    },
    {
      key: 'outer-energy',
      label: '外侧吸能等级',
      actual: ENERGY_META[outerEMax].label,
      required: `≥ ${ENERGY_META[reqOuterE].label}`,
      pass: energyRank(outerEMax) >= energyRank(reqOuterE),
    },
    {
      key: 'outer-spacing',
      label: '外侧立柱间距',
      actual: `${outerSpMax.toFixed(2)} m`,
      required: '≤ 2.0 m（4m 加密一档）',
      pass: outerSpMax <= 2.05,
    },
    {
      key: 'inner-spacing',
      label: '内侧立柱间距',
      actual: `${innerSpMax.toFixed(2)} m`,
      required: '≤ 4.0 m',
      pass: innerSpMax <= 4.05,
    },
    {
      key: 'clearance',
      label: '侧向净空',
      actual: `${clMin.toFixed(2)} m`,
      required: '≥ 1.0 m',
      pass: clMin >= 1.0 - 1e-6,
      detail: segs.some((g) => g.violation) ? '存在净空不足网段，见下方告警列表' : undefined,
    },
    {
      key: 'count',
      label: '该弯网段 / 立柱',
      actual: `${segs.length} 段 / ${posts} 根`,
      required: `桩号 ${stationLabel(curve.s0)}–${stationLabel(curve.s1)}`,
      pass: segs.length > 0 && posts > 0,
    },
  ];

  return {
    title: curve.name,
    rangeLabel: `${stationLabel(curve.s0)} ~ ${stationLabel(curve.s1)} · R=${curve.radius}m · ${curve.angleDeg}°`,
    kind: 'curve',
    segCount: segs.length,
    postCount: posts,
    heightMin: hMin,
    heightMax: hMax,
    energyMax: eMax,
    spacingMax: spMax,
    clearanceMin: clMin,
    items,
    passCount: items.filter((i) => i.pass).length,
    failCount: items.filter((i) => !i.pass).length,
  };
}

/** 出发台 / 助滑道 / 落地区 区段比对（功能8） */
export function evaluateZone(track: TrackModel, layout: LayoutModel, zone: ZoneInfo): SectionReport {
  const segs = segmentsOfRange(layout, zone.s0, zone.s1);
  const posts = postsOfRange(layout, zone.s0, zone.s1);
  const products = segs.map((g) => productById(g.productId));
  const hMin = Math.min(...products.map((p) => p.height));
  const hMax = Math.max(...products.map((p) => p.height));
  const eMax = ENERGY_ORDER[Math.max(...products.map((p) => energyRank(p.energy)))];
  const spMax = Math.max(...segs.map((g) => g.spacing));
  const clMin = Math.min(...segs.map((g) => g.clearance));
  const platform = zone.id === 'start-platform';
  const runout = zone.id === 'runout';

  const reqH = platform ? 3.0 : runout ? 2.0 : 1.8;
  const reqE: EnergyClass = platform ? 'E4' : runout ? 'E3' : 'E2';
  const reqSp = platform || runout ? 1.0 : 2.0; // 落地区再收一档到 1m；出发台/助滑道 2m
  const basis = platform ? '网高自台面起算' : '网高自冰面起算';

  const items: SpecItem[] = [
    {
      key: 'height',
      label: platform ? '台面到起点段网高' : '区段网高',
      actual: `${hMin.toFixed(1)}–${hMax.toFixed(1)} m`,
      required: `≥ ${reqH.toFixed(1)} m（${basis}）`,
      pass: hMin + 1e-9 >= reqH,
    },
    {
      key: 'energy',
      label: '吸能等级',
      actual: ENERGY_META[eMax].label,
      required: `≥ ${ENERGY_META[reqE].label}`,
      pass: energyRank(eMax) >= energyRank(reqE),
    },
    {
      key: 'spacing',
      label: '立柱间距',
      actual: `${spMax.toFixed(2)} m`,
      required: `≤ ${reqSp.toFixed(1)} m${runout ? '（落地区再收一档）' : platform ? '（出发台单独排布）' : '（助滑道单独排布）'}`,
      pass: spMax <= reqSp + 0.05,
    },
    {
      key: 'clearance',
      label: '侧向净空',
      actual: `${clMin.toFixed(2)} m`,
      required: '≥ 1.0 m',
      pass: clMin >= 1.0 - 1e-6,
    },
    {
      key: 'count',
      label: '网段 / 立柱',
      actual: `${segs.length} 段 / ${posts} 根`,
      required: `${stationLabel(zone.s0)} ~ ${stationLabel(zone.s1)}`,
      pass: segs.length > 0 && posts > 0,
    },
  ];

  return {
    title: zone.name,
    rangeLabel: `${stationLabel(zone.s0)} ~ ${stationLabel(zone.s1)}`,
    kind: 'zone',
    segCount: segs.length,
    postCount: posts,
    heightMin: hMin,
    heightMax: hMax,
    energyMax: eMax,
    spacingMax: spMax,
    clearanceMin: clMin,
    items,
    passCount: items.filter((i) => i.pass).length,
    failCount: items.filter((i) => !i.pass).length,
  };
}

/** 全赛道净空不足网段（按桩号排序） */
export function violationSegments(layout: LayoutModel): Segment[] {
  return layout.segments
    .filter((g) => g.violation)
    .slice()
    .sort((a, b) => a.s0 - b.s0 || (a.side === 'L' ? -1 : 1));
}

// ---------------------------------------------------------------------------
// 施工放样导出（功能9）
// ---------------------------------------------------------------------------

function csvEscape(v: string | number): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildStakeoutCSV(track: TrackModel, layout: LayoutModel): string {
  const lines: string[] = [];
  lines.push('# 赛道防护网施工放样表');
  lines.push(`# 赛道: ${track.name}  总长: ${track.totalLength.toFixed(1)}m  导出时间: ${new Date().toLocaleString('zh-CN')}`);
  lines.push('# 坐标为赛道平面施工坐标(x,y,米)，桩号 K{公里}+{米}');
  lines.push('');
  lines.push('== 网段表（按桩号分段）==');
  lines.push(
    [
      '网段编号',
      '侧别',
      '起点桩号',
      '终点桩号',
      '起点里程m',
      '终点里程m',
      '起点X',
      '起点Y',
      '终点X',
      '终点Y',
      '网高m',
      '吸能等级',
      '产品编号',
      '柱距m',
      '档位',
      '净空m',
      '净空判定',
      '所属区段',
      '网底标高',
      '网顶标高',
    ]
      .map(csvEscape)
      .join(','),
  );

  const sectionName = (g: Segment): string => {
    if (g.curveId) {
      const c = track.curves.find((q) => q.id === g.curveId);
      return c ? c.name : g.region;
    }
    const z = track.zones.find((z2) => g.s0 >= z2.s0 - 1e-6 && g.s0 <= z2.s1 + 1e-6);
    return z ? z.name : '直道';
  };

  const ordered = layout.segments.slice().sort((a, b) => a.s0 - b.s0 || a.side.localeCompare(b.side));
  for (const g of ordered) {
    const [p0, p1] = segmentCoords(track, g);
    const prod = productById(g.productId);
    lines.push(
      [
        g.id,
        g.side === 'L' ? '左侧' : '右侧',
        stationLabel(g.s0),
        stationLabel(g.s1),
        g.s0.toFixed(2),
        g.s1.toFixed(2),
        p0.x.toFixed(3),
        p0.y.toFixed(3),
        p1.x.toFixed(3),
        p1.y.toFixed(3),
        prod.height.toFixed(1),
        prod.energy,
        prod.id,
        g.spacing.toFixed(2),
        g.density === 4 ? '常规4m' : g.density === 2 ? '加密2m' : '落地区1m',
        g.clearance.toFixed(2),
        g.violation ? '净空不足' : '合格',
        sectionName(g),
        g.baseElev.toFixed(2),
        g.topElev.toFixed(2),
      ]
        .map(csvEscape)
        .join(','),
    );
  }

  lines.push('');
  lines.push('== 立柱放样表（按桩号分段）==');
  lines.push(
    ['立柱编号', '侧别', '桩号', '里程m', 'X', 'Y', '所属桩号段', '加密档位']
      .map(csvEscape)
      .join(','),
  );
  const postOrdered = layout.posts.slice().sort((a, b) => a.s - b.s || a.side.localeCompare(b.side));
  for (const p of postOrdered) {
    const c = segmentCoords(track, { s0: p.s, s1: p.s, side: p.side } as Segment);
    const pt = c[0];
    // 该柱两侧网段的最小档位
    const around = layout.segments.filter((g) => g.side === p.side && (g.postA === p.id || g.postB === p.id));
    const dens = around.some((g) => g.density === 1) ? '落地区1m' : around.some((g) => g.density === 2) ? '加密2m' : '常规4m';
    const sec = (() => {
      const cv = track.curves.find((q) => p.s >= q.s0 && p.s <= q.s1);
      if (cv) return cv.name;
      const z = track.zones.find((z2) => p.s >= z2.s0 && p.s <= z2.s1);
      return z ? z.name : '直道';
    })();
    lines.push(
      [p.id, p.side === 'L' ? '左侧' : '右侧', stationLabel(p.s), p.s.toFixed(2), pt.x.toFixed(3), pt.y.toFixed(3), sec, dens]
        .map(csvEscape)
        .join(','),
    );
  }
  return lines.join('\r\n');
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob(['﻿' + text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
