// 生境适宜性合成模型：三张判读栅格 -> 加权得分 -> 断点分级

import type { ScenarioId } from './types';
import { SUBSTRATE_CLASSES } from './types';
import { clamp } from './rng';

/** 四个适宜等级（与色带分段、红框校核一致） */
export const GRADE_META = [
  { key: 'unsuitable', name: '不适宜', color: '#e04436', rgb: [224, 68, 54] as const },
  { key: 'low', name: '较低适宜', color: '#f59e32', rgb: [245, 158, 50] as const },
  { key: 'good', name: '适宜', color: '#9ccb3f', rgb: [156, 203, 63] as const },
  { key: 'best', name: '最适宜', color: '#179a55', rgb: [23, 154, 85] as const },
] as const;

/** 色带断点（得分 0..100）：b0 = 不适宜/较低 界，b1 = 较低/适宜 界，b2 = 适宜/最适宜 界 */
export type Breaks = [number, number, number];
export const DEFAULT_BREAKS: Breaks = [28, 52, 74];
/** 案例复现：设计师向右拖拽“不适宜”断点收紧阈值后的断点（深槽两侧斑块翻红） */
export const STORY_BREAKS: Breaks = [48, 60, 78];
export const MIN_BREAK_GAP = 8;

/** 权重：水深（光限制）主导，流速/底质为辅 */
export const WEIGHTS = { depth: 0.7, velocity: 0.15, substrate: 0.15 } as const;

/** 分段线性采样 */
function piecewise(x: number, anchors: ReadonlyArray<readonly [number, number]>): number {
  if (x <= anchors[0][0]) return anchors[0][1];
  for (let i = 0; i < anchors.length - 1; i++) {
    const [x0, y0] = anchors[i];
    const [x1, y1] = anchors[i + 1];
    if (x <= x1) {
      const t = (x - x0) / (x1 - x0);
      return y0 + (y1 - y0) * t;
    }
  }
  return anchors[anchors.length - 1][1];
}

/** 水深适宜度 0..1：沉水植物适宜 0.7–1.6m；过深因光限制骤降，过浅易干涸 */
export function depthScore(d: number): number {
  return clamp(
    piecewise(d, [
      [-0.2, 0],
      [0, 0],
      [0.3, 0.5],
      [0.7, 0.95],
      [1.6, 1],
      [2.0, 0.78],
      [2.4, 0.45],
      [2.8, 0.2],
      [3.3, 0.07],
      [4.0, 0.03],
      [4.6, 0.02],
      [12, 0.02],
    ]),
    0,
    1,
  );
}

/** 流速适宜度 0..1：0.05–0.5 m/s 为沉水植物理想区间；0.15 m/s 近最优 */
export function velocityScore(v: number): number {
  return clamp(
    piecewise(v, [
      [-0.1, 0.5],
      [0, 0.55],
      [0.05, 0.9],
      [0.15, 1],
      [0.5, 1],
      [0.8, 0.72],
      [1.1, 0.42],
      [1.5, 0.12],
      [1.9, 0],
      [4, 0],
    ]),
    0,
    1,
  );
}

export function substrateScore(code: number): number {
  const c = SUBSTRATE_CLASSES[code];
  return c ? c.score : 0.3;
}

/** 综合适宜得分 0..100 */
export function compositeScore(depth: number, velocity: number, substrateCode: number): number {
  const s =
    WEIGHTS.depth * depthScore(depth) +
    WEIGHTS.velocity * velocityScore(velocity) +
    WEIGHTS.substrate * substrateScore(substrateCode);
  return clamp(Math.round(s * 1000) / 10, 0, 100);
}

/** 按断点把得分映射为等级 0..3 */
export function gradeOf(score: number, b: Breaks): 0 | 1 | 2 | 3 {
  if (score < b[0]) return 0;
  if (score < b[1]) return 1;
  if (score < b[2]) return 2;
  return 3;
}

/** 约束断点顺序与最小间距，返回修正后的三元组 */
export function normalizeBreaks(input: Breaks | number[]): Breaks {
  const [a, b, c] = input.map((v) => clamp(Math.round(v), 0, 100));
  const b0 = clamp(a, 0, 100 - MIN_BREAK_GAP * 2);
  const b1 = clamp(b, b0 + MIN_BREAK_GAP, 100 - MIN_BREAK_GAP);
  const b2 = clamp(c, b1 + MIN_BREAK_GAP, 100);
  return [b0, b1, b2];
}

/** 水位情景 -> 水位相对生态基准的偏移（米） */
export const SCENARIO_OFFSET: Record<ScenarioId, number> = {
  low: -0.86,
  eco: 0,
  high: 0.79,
};

// ---------- 色带工具 ----------

export interface RampStop {
  t: number; // 0..1
  rgb: [number, number, number];
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex(rgb: ReadonlyArray<number>): string {
  return '#' + rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
}

/** 底质类别 -> RGB（与 types.SUBSTRATE_CLASSES 色板一致），供栅格着色 */
export const SUBSTRATE_COLORS: ReadonlyArray<readonly [number, number, number]> = SUBSTRATE_CLASSES.map((c) => hexToRgb(c.color));

/** 多段色带采样，t 自动夹到 0..1 */
export function sampleRamp(stops: RampStop[], t: number): [number, number, number] {
  const x = clamp(t, 0, 1);
  if (x <= stops[0].t) return stops[0].rgb;
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i];
    const b = stops[i + 1];
    if (x <= b.t) {
      const k = (x - a.t) / (b.t - a.t || 1);
      return [
        a.rgb[0] + (b.rgb[0] - a.rgb[0]) * k,
        a.rgb[1] + (b.rgb[1] - a.rgb[1]) * k,
        a.rgb[2] + (b.rgb[2] - a.rgb[2]) * k,
      ];
    }
  }
  return stops[stops.length - 1].rgb;
}

export function rampCss(stops: RampStop[], direction: 'right' | 'top' = 'right'): string {
  const parts = stops.map((s) => `${rgbToHex(s.rgb)} ${(s.t * 100).toFixed(1)}%`);
  return `linear-gradient(${direction === 'right' ? '90deg' : '0deg'}, ${parts.join(', ')})`;
}

/** 水深色带（浅 -> 深） */
export const DEPTH_RAMP: RampStop[] = [
  { t: 0, rgb: [238, 232, 200] },
  { t: 0.12, rgb: [196, 226, 224] },
  { t: 0.3, rgb: [126, 196, 214] },
  { t: 0.55, rgb: [46, 134, 193] },
  { t: 0.8, rgb: [20, 78, 140] },
  { t: 1, rgb: [9, 42, 86] },
];

/** 流速色带（慢 -> 快） */
export const VELOCITY_RAMP: RampStop[] = [
  { t: 0, rgb: [239, 247, 251] },
  { t: 0.18, rgb: [173, 216, 230] },
  { t: 0.4, rgb: [74, 144, 196] },
  { t: 0.62, rgb: [46, 109, 140] },
  { t: 0.8, rgb: [230, 126, 34] },
  { t: 1, rgb: [192, 57, 43] },
];

/** 地形（床面/水深）色带：深槽蓝 -> 浅滩青黄 -> 岸滩绿 */
export const TERRAIN_RAMP: RampStop[] = [
  { t: 0, rgb: [8, 38, 74] }, // 深槽
  { t: 0.22, rgb: [14, 74, 128] },
  { t: 0.42, rgb: [30, 122, 170] },
  { t: 0.6, rgb: [96, 184, 205] }, // 浅水
  { t: 0.72, rgb: [226, 214, 168] }, // 浅滩/沙
  { t: 0.82, rgb: [176, 184, 122] }, // 岸滩
  { t: 1, rgb: [104, 138, 82] }, // 陆域
];
