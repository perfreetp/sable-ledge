// 示范河段模型：河心线（缓弯）、典型横断面地形、航道边界、取水口保护范围
// 坐标约定：平面为工程米坐标 (x, y)；断面局部坐标 u 沿法向，+u 指向左岸。
// 高程 z 与水位同一基准（m）。

import type { CrossSection, Intake, TerrainNode, Vec } from '../types';

export const RIVER_LENGTH = 640; // 河段总长(m)
export const CHANNEL_SETBACK = 2.0; // 种植边界相对航道边线的退让距离(m)

/** 河心线解析曲线：沿 x 方向的缓弯，s 近似桩号（沿河长度参数） */
export function centerlinePoint(s: number): Vec {
  const x = s;
  const y = 22 * Math.sin(s / 105) + 7 * Math.sin(s / 37 + 1.2);
  return { x, y };
}

/** 河心线单位切向量与左法向量（+n 指向左岸） */
export function centerlineFrame(s: number): { p: Vec; t: Vec; n: Vec } {
  const dy = (22 / 105) * Math.cos(s / 105) + (7 / 37) * Math.cos(s / 37 + 1.2);
  const len = Math.hypot(1, dy);
  const t = { x: 1 / len, y: dy / len };
  const n = { x: -t.y, y: t.x }; // 流向左侧法向
  return { p: centerlinePoint(s), t, n };
}

/** 断面局部 (s, u) → 平面坐标 */
export function localToPlan(s: number, u: number): Vec {
  const { p, n } = centerlineFrame(s);
  return { x: p.x + n.x * u, y: p.y + n.y * u };
}

/** 航道半宽沿程插值（控制点） */
const CHANNEL_HALF_CONTROL: { s: number; half: number }[] = [
  { s: 0, half: 8.5 },
  { s: 120, half: 9.6 },
  { s: 240, half: 10.2 },
  { s: 280, half: 10.1 },
  { s: 330, half: 9.8 },
  { s: 420, half: 9.4 },
  { s: 505, half: 9.0 },
  { s: 640, half: 8.6 },
];

export function channelHalfWidth(s: number): number {
  const c = CHANNEL_HALF_CONTROL;
  if (s <= c[0].s) return c[0].half;
  if (s >= c[c.length - 1].s) return c[c.length - 1].half;
  for (let i = 0; i < c.length - 1; i++) {
    if (s >= c[i].s && s <= c[i + 1].s) {
      const f = (s - c[i].s) / (c[i + 1].s - c[i].s);
      return c[i].half + (c[i + 1].half - c[i].half) * f;
    }
  }
  return c[0].half;
}

/** 航道避让边界半宽（航道边线 + 种植退让） */
export function channelAvoidHalf(s: number): number {
  return channelHalfWidth(s) + CHANNEL_SETBACK;
}

// ---- 典型横断面地形控制点（u 升序，z 为高程 m）----
// CS-03 为典型横断面：右岸（u<0）设陡坎/护岸段 (-13.6,1.0)→(-16.0,2.6)，
// 坡度 0.667；默认苦草适生水深 0.6–1.4m、设计水位 2.60m 时，
// 适生高程带 z∈[1.2,2.0] 在该陡坎上的水平宽度恰为 1.20m（窄斑叙事）。

const TERRAIN_CS01: TerrainNode[] = [
  { u: -40, z: 4.0 }, { u: -30, z: 3.6 }, { u: -22, z: 3.0 },
  { u: -16, z: 2.4 }, { u: -10, z: 1.6 }, { u: -5, z: 0.9 }, { u: 0, z: 0.5 },
  { u: 5, z: 0.8 }, { u: 10, z: 1.5 }, { u: 16, z: 2.3 }, { u: 22, z: 3.0 },
  { u: 30, z: 3.6 }, { u: 40, z: 4.0 },
];

const TERRAIN_CS02: TerrainNode[] = [
  { u: -42, z: 4.1 }, { u: -32, z: 3.7 }, { u: -24, z: 3.1 },
  { u: -18, z: 2.5 }, { u: -12, z: 1.7 }, { u: -6, z: 0.9 },
  { u: -2, z: 0.35 }, { u: 0, z: 0.15 }, { u: 2, z: 0.3 },
  { u: 6, z: 0.7 }, { u: 10, z: 1.2 }, { u: 14, z: 1.9 },
  { u: 17, z: 2.5 }, { u: 20, z: 2.9 }, { u: 26, z: 3.5 },
  { u: 34, z: 4.0 }, { u: 42, z: 4.2 },
];

const TERRAIN_CS03: TerrainNode[] = [
  { u: -42, z: 4.3 }, { u: -34, z: 4.0 }, { u: -26, z: 3.5 },
  { u: -20, z: 3.0 }, { u: -16.0, z: 2.6 }, { u: -13.6, z: 1.0 }, // 陡坎顶端→坡脚
  { u: -10, z: 0.8 }, { u: -5, z: 0.5 }, { u: 0, z: 0.35 },
  { u: 5, z: 0.45 }, { u: 10, z: 0.8 }, { u: 14, z: 1.3 },
  { u: 18, z: 2.0 }, { u: 22, z: 2.7 }, { u: 28, z: 3.4 },
  { u: 36, z: 4.0 }, { u: 42, z: 4.2 },
];

const TERRAIN_CS04: TerrainNode[] = [
  { u: -44, z: 4.2 }, { u: -34, z: 3.9 }, { u: -26, z: 3.3 },
  { u: -21, z: 2.7 }, { u: -17, z: 2.2 }, { u: -12, z: 1.4 },
  { u: -7, z: 0.8 }, { u: 0, z: 0.4 }, { u: 7, z: 0.7 },
  { u: 12, z: 1.3 }, { u: 17, z: 2.1 }, { u: 21, z: 2.7 },
  { u: 26, z: 3.3 }, { u: 34, z: 3.9 }, { u: 44, z: 4.2 },
];

const TERRAIN_CS05: TerrainNode[] = [
  { u: -42, z: 4.1 }, { u: -32, z: 3.7 }, { u: -24, z: 3.0 },
  { u: -18, z: 2.4 }, { u: -12, z: 1.6 }, { u: -6, z: 0.9 },
  { u: 0, z: 0.4 }, { u: 6, z: 0.6 }, { u: 10, z: 0.9 },
  { u: 13, z: 1.0 }, { u: 15.4, z: 2.6 }, // 左岸陡坎：坡脚(13,1.0)→顶端(15.4,2.6)
  { u: 19, z: 3.2 }, { u: 26, z: 3.8 }, { u: 36, z: 4.2 }, { u: 42, z: 4.3 },
];

function makeSection(
  id: string,
  name: string,
  station: number,
  terrain: TerrainNode[],
  note: string,
  typical = false,
): CrossSection {
  const { p, t, n } = centerlineFrame(station);
  return { id, name, station, typical, center: p, tangent: t, normal: n, terrain, note };
}

export const SECTIONS: CrossSection[] = [
  makeSection('CS-01', 'CS-01 上游顺直断面', 70, TERRAIN_CS01, '两岸缓坡，滩地开阔', false),
  makeSection('CS-02', 'CS-02 深潭断面', 175, TERRAIN_CS02, '河槽较深，右岸坡缓', false),
  makeSection('CS-03', 'CS-03 典型横断面（陡坎护岸）', 280, TERRAIN_CS03, '右岸为陡坎护岸，适生带狭窄；下游 50m 为东岸取水口', true),
  makeSection('CS-04', 'CS-04 宽浅断面', 405, TERRAIN_CS04, '河宽水浅，两岸缓滩', false),
  makeSection('CS-05', 'CS-05 下游陡岸断面', 530, TERRAIN_CS05, '左岸陡岸，邻近下游泵站取水口', false),
];

/** 取水口保护范围（圆心为取水口平面位置，半径为保护半径） */
export const INTAKES: Intake[] = [
  {
    id: 'IN-01',
    name: '东岸取水口',
    station: 330,
    side: -1,
    u: -18.5,
    radius: 15,
    point: localToPlan(330, -18.5),
  },
  {
    id: 'IN-02',
    name: '下游泵站取水口',
    station: 505,
    side: 1,
    u: 17.5,
    radius: 12,
    point: localToPlan(505, 17.5),
  },
];

/** 航道左右边线（沿程采样，平面坐标），用于绘制航道走廊 */
export function channelEdgePoints(side: 1 | -1, ds = 4): Vec[] {
  const pts: Vec[] = [];
  for (let s = 0; s <= RIVER_LENGTH; s += ds) {
    pts.push(localToPlan(s, side * channelHalfWidth(s)));
  }
  return pts;
}

/** 航道避让边界线（含退让），用于绘制退让控制线 */
export function channelAvoidEdgePoints(side: 1 | -1, ds = 4): Vec[] {
  const pts: Vec[] = [];
  for (let s = 0; s <= RIVER_LENGTH; s += ds) {
    pts.push(localToPlan(s, side * channelAvoidHalf(s)));
  }
  return pts;
}
