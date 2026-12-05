// 演示场景生成：蜿蜒河段 + 深槽/浅滩地形 + 多波束测点 + IDW 插值网格
// 同时生成水深/流速/底质三张判读栅格与 6 个沉水植物斑块。
// 所有数据为确定性合成数据，用于系统功能演示与校核流程验证。

import type { PatchPolygon, SceneData, SoundingPoint, WaterScenario } from './types';
import { SUBSTRATE_CLASSES } from './types';
import { mulberry32, makeValueNoise2D, clamp } from './rng';
import { KdTree, idwInterpolate } from './kdtree';
import { buildPatchFragments } from './overlay';
import { recomputeAll } from './pipeline';
import { DEFAULT_BREAKS } from './suitability';

// ---------- 网格与坐标基准（本地工程坐标，单位米） ----------
export const COLS = 320;
export const ROWS = 70;
export const CELL = 4;
export const X0 = 0;
export const Y0 = 0;
export const WORLD_W = COLS * CELL; // 1280 m
export const WORLD_H = ROWS * CELL; // 280 m

/** 水位线沿程比降与水位站位置（水位情景值为该站高程） */
export const GAUGE_X = 640;
export const WSE_SLOPE = 0.0046;

export const SCENARIOS: WaterScenario[] = [
  { id: 'low', name: '枯水期水位', level: 11.2, short: '枯水' },
  { id: 'eco', name: '生态水位', level: 12.06, short: '生态' },
  { id: 'high', name: '汛期高水位', level: 12.85, short: '高水位' },
];
export const ECO_LEVEL = 12.06;

/** 主深槽校核锚点（深槽段：淤泥、流速约 0.15 m/s） */
export const POOL_X = 772;
/** 上游对照段锚点 */
export const UPSTREAM_X = 210;

export function wseAt(x: number, scenario: WaterScenario): number {
  return scenario.level - (x - GAUGE_X) * WSE_SLOPE;
}
/** 生态基准水面线 */
export function wseEcoAt(x: number): number {
  return ECO_LEVEL - (x - GAUGE_X) * WSE_SLOPE;
}

// ---------- 河道平面形态 ----------
export function centerY(x: number): number {
  return 150 + 40 * Math.sin(x / 150 + 0.6) + 14 * Math.sin(x / 53 + 1.3);
}
export function halfW(x: number): number {
  return 52 + 12 * Math.sin(x / 210 + 0.7) + 6 * Math.sin(x / 77 + 0.2);
}

function gauss1(x: number, x0: number, sx: number): number {
  return Math.exp(-((x - x0) * (x - x0)) / (2 * sx * sx));
}
function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

const noiseBed = makeValueNoise2D(101);
const noiseSub = makeValueNoise2D(202);
const noiseVel = makeValueNoise2D(303);

/**
 * 生态水位下的地形深度模型：
 * 正值=水下深度；负值=岸滩抬升高度。u 为相对河宽的无量纲偏距。
 */
export function ecoDepthModel(x: number, y: number): number {
  const u = (y - centerY(x)) / halfW(x);
  const cross = Math.max(0, 1 - u * u);
  // 深槽-浅滩沿程序列（riffle-pool）
  let thalweg = 2.75 + 0.85 * Math.sin(x / 118 + 0.5) + 0.45 * Math.sin(x / 43 + 2.2);
  let d = thalweg * Math.pow(cross, 0.62);
  // 主深槽：二维高斯深潭（校核案例核心）
  d += 2.05 * Math.exp(-(((x - POOL_X) ** 2) / (2 * 64 * 64) + (u * u) / (2 * 0.42 * 0.42)));
  // 上游缓流浅台地（对照布置段：水深适宜、细颗粒沉积）
  d -= 2.15 * gauss1(x, 160, 70) * Math.exp(-(u * u) / (2 * 1.0 * 1.0));
  // 中游浅滩（砂质、高流速）
  d -= 1.7 * Math.exp(-(((x - 330) ** 2) / (2 * 44 * 44) + (u * u) / (2 * 0.9 * 0.9)));
  // 下游浅滩
  d -= 1.0 * Math.exp(-(((x - 1062) ** 2) / (2 * 48 * 48) + (u * u) / (2 * 0.8 * 0.8)));
  // 床面微地形
  d += (noiseBed(x * 0.05, y * 0.05) - 0.5) * 0.22;

  if (Math.abs(u) <= 1.02) return clamp(d, 0.05, 5.2);
  // 岸滩：出河槽后抬升
  const bank = 0.15 + 2.4 * smoothstep(1.02, 1.9, Math.abs(u)) + (noiseBed(x * 0.03 + 9, y * 0.03) - 0.5) * 0.5;
  return -bank;
}

/** 床面高程真值（测点以此加噪声生成） */
export function modelBedZ(x: number, y: number): number {
  return wseEcoAt(x) - ecoDepthModel(x, y);
}

/** 流速判读场（生态基准，m/s）：深槽缓流(≈0.15)、浅滩急流(>1)、岸边减速 */
export function velocityModel(x: number, y: number, _dEco: number): number {
  const u = (y - centerY(x)) / halfW(x);
  const cross = Math.max(0, 1 - u * u);
  let v = 0.34 + 0.1 * Math.sin(x / 90 + 0.7);
  // 主深槽阻尼（深槽段流速约 0.11–0.2）
  v -= 0.21 * gauss1(x, POOL_X, 82);
  // 浅滩急流
  v += 0.88 * gauss1(x, 330, 40) * Math.exp(-(u * u) / (2 * 0.85 * 0.85));
  v += 0.55 * gauss1(x, 1062, 46) * Math.exp(-(u * u) / (2 * 0.85 * 0.85));
  // 断面分布：岸侧因阻力减速
  v *= 0.42 + 0.58 * Math.sqrt(cross);
  v += (noiseVel(x * 0.08, y * 0.08) - 0.5) * 0.04;
  return clamp(v, 0.02, 1.8);
}

/** 底质判读类别模型 */
export function substrateModel(x: number, y: number, dEco: number): number {
  const u = (y - centerY(x)) / halfW(x);
  const au = Math.abs(u);
  const n = noiseSub(x * 0.045 + 3, y * 0.045);
  // 主深槽段强制为淤泥（校核案例给定判读结论）
  const poolDist = Math.hypot(x - POOL_X, y - centerY(POOL_X));
  if (poolDist < 30) return 0; // 淤泥
  if (au > 1.05) return n > 0.45 ? 6 : 1; // 岸滩 黏土/壤土 或 粉质黏土
  // 上游缓流浅台地：沉积型细颗粒（适宜对照段底质）
  const bench = gauss1(x, 160, 70) * Math.exp(-(u * u) / (2 * 1.0 * 1.0));
  if (bench > 0.35 && dEco > 0.7) return n > 0.42 ? 0 : 1; // 淤泥 / 粉质黏土
  // 浅滩核心：砂，夹杂砾石
  const shoal1 = gauss1(x, 330, 40) * Math.exp(-(u * u) / (2 * 0.7 * 0.7));
  const shoal2 = gauss1(x, 1062, 44) * Math.exp(-(u * u) / (2 * 0.7 * 0.7));
  if (shoal1 > 0.45 || shoal2 > 0.4) return n > 0.72 ? 4 : 3; // 砾石 / 砂
  if (shoal1 > 0.2 || shoal2 > 0.18) return n > 0.55 ? 3 : 2; // 砂 / 沙质淤泥
  // 深水缓流 -> 细颗粒；浅水 -> 较粗
  if (dEco > 2.3) return n > 0.55 ? 1 : 0; // 粉质黏土 / 淤泥
  if (dEco > 1.3) return n > 0.5 ? 2 : 1; // 沙质淤泥 / 粉质黏土
  if (au > 0.75) return n > 0.5 ? 2 : 1; // 近岸
  return n > 0.6 ? 2 : n > 0.3 ? 1 : 0;
}

// ---------- 演示斑块（不规则多边形，局部米制坐标） ----------
function blobRing(cx: number, cy: number, rx: number, ry: number, seed: number, n = 20, irregular = 0.16): Array<[number, number]> {
  const rng = mulberry32(seed);
  const ring: Array<[number, number]> = [];
  const phase = rng() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const wobble = 1 + (rng() - 0.5) * 2 * irregular + 0.08 * Math.sin(3 * a + phase);
    ring.push([cx + Math.cos(a) * rx * wobble, cy + Math.sin(a) * ry * wobble]);
  }
  return ring;
}

export function buildDemoPatches(): PatchPolygon[] {
  const cyP = centerY(POOL_X);
  const hwP = halfW(POOL_X);
  const cyUp = centerY(160);
  const hwUp = halfW(160);
  return [
    {
      id: 'SC-01',
      name: '深槽左岸斑块',
      species: '苦草群落',
      ring: blobRing(718, cyP - 0.5 * hwP, 42, 18, 11),
    },
    {
      id: 'SC-02',
      name: '深槽右岸斑块',
      species: '黑藻群落',
      ring: blobRing(826, cyP + 0.5 * hwP, 42, 18, 23),
    },
    {
      id: 'UP-01',
      name: '上游弯段斑块',
      species: '苦草+马来眼子菜',
      ring: blobRing(160, cyUp + 0.05 * hwUp, 42, 22, 37),
    },
    {
      id: 'UP-02',
      name: '上游近岸小斑块',
      species: '苦草群落',
      ring: blobRing(118, centerY(118) + 0.55 * halfW(118), 30, 15, 41),
    },
    {
      id: 'RF-01',
      name: '中游浅滩斑块',
      species: '穗花狐尾藻',
      ring: blobRing(330, centerY(330), 40, 22, 53),
    },
    {
      id: 'DN-01',
      name: '下游河段斑块',
      species: '黑藻+苦草',
      ring: blobRing(1085, centerY(1085) - 0.22 * halfW(1085), 52, 24, 67),
    },
  ];
}

// ---------- 多波束测点生成 ----------
function generateSoundings(): SoundingPoint[] {
  const rng = mulberry32(20261206);
  const pts: SoundingPoint[] = [];
  // 沿航测线（x 方向站位）+ 横向条带扫测
  for (let x = 12; x < WORLD_W - 10; x += 5.5) {
    const nAcross = 13;
    for (let k = 0; k < nAcross; k++) {
      const u = -0.97 + (1.94 * k) / (nAcross - 1) + (rng() - 0.5) * 0.05;
      const xx = x + (rng() - 0.5) * 2.2;
      const yy = centerY(xx) + u * halfW(xx) + (rng() - 0.5) * 1.6;
      const z = modelBedZ(xx, yy) + (rng() - 0.5) * 0.1;
      pts.push({ x: xx, y: yy, z });
    }
  }
  // 补充随机测点（加密 + 少量空白条带感）
  for (let i = 0; i < 1600; i++) {
    const x = 10 + rng() * (WORLD_W - 20);
    const u = (rng() * 2 - 1) * 0.98;
    const y = centerY(x) + u * halfW(x);
    pts.push({ x, y, z: modelBedZ(x, y) + (rng() - 0.5) * 0.12 });
  }
  return pts;
}

// ---------- 场景构建 ----------
let cachedScene: SceneData | null = null;

export function buildScene(): SceneData {
  if (cachedScene) return cachedScene;

  const soundings = generateSoundings();
  const tree = new KdTree(soundings.map((p) => ({ x: p.x, y: p.y, z: p.z })));

  const n = COLS * ROWS;
  const bed = new Float32Array(n);
  const velocity = new Float32Array(n);
  const substrate = new Uint8Array(n);
  const depth = new Float32Array(n);
  const score = new Float32Array(n);
  const grade = new Int8Array(n);

  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const k = j * COLS + i;
      const cx = X0 + (i + 0.5) * CELL;
      const cy = Y0 + (j + 0.5) * CELL;
      const u = (cy - centerY(cx)) / halfW(cx);
      const modelD = ecoDepthModel(cx, cy);

      // 水下河槽：多波束测点 IDW 插值；岸滩：采用岸滩地形模型
      if (Math.abs(u) <= 1.05) {
        bed[k] = idwInterpolate(tree, cx, cy, 12, 2.0);
      } else {
        bed[k] = modelBedZ(cx, cy);
      }
      velocity[k] = velocityModel(cx, cy, modelD);
      substrate[k] = substrateModel(cx, cy, modelD);
    }
  }

  const patches = buildDemoPatches();
  const fragments = buildPatchFragments(patches, CELL, X0, Y0, COLS, ROWS);

  const scene: SceneData = {
    spec: { cols: COLS, rows: ROWS, cell: CELL, x0: X0, y0: Y0 },
    scenarios: SCENARIOS,
    soundings,
    bed,
    depth,
    velocity,
    substrate,
    score,
    grade,
    patches,
    fragments,
    centerY,
    halfW,
    poolAnchor: { x: POOL_X, y: centerY(POOL_X) },
    upstreamAnchor: { x: UPSTREAM_X, y: centerY(UPSTREAM_X) },
  };

  recomputeAll(scene, 'eco', DEFAULT_BREAKS);
  cachedScene = scene;
  return scene;
}

/** 用外部导入的斑块替换场景斑块并重建碎片 */
export function replacePatches(scene: SceneData, patches: PatchPolygon[]): void {
  scene.patches = patches;
  scene.fragments = buildPatchFragments(patches, scene.spec.cell, scene.spec.x0, scene.spec.y0, scene.spec.cols, scene.spec.rows);
}

export function substrateName(code: number): string {
  return SUBSTRATE_CLASSES[code]?.name ?? '未知';
}
