import type { AppState, CurvePoint, KeyMarker, LayerConfig } from './types';

/** 时间轴总帧数与播放帧率（240 帧 @30fps = 8 秒短片） */
export const TOTAL_FRAMES = 240;
export const FPS = 30;

/**
 * 密度关键帧曲线（颗 / 平方米）。
 * 题目示例：第 40 帧加密到每平方米 80 颗，之后随输运扩散缓降。
 */
export const DEFAULT_DENSITY_CURVE: CurvePoint[] = [
  { f: 0, v: 8 },
  { f: 20, v: 22 },
  { f: 40, v: 80 },
  { f: 58, v: 64 },
  { f: 90, v: 34 },
  { f: 150, v: 16 },
  { f: 240, v: 8 },
];

/**
 * 速度倍率曲线（控制点）。
 * 题目示例：第 40 帧抬到 1.4 倍，随后缓降。
 */
export const DEFAULT_VELOCITY_CURVE: CurvePoint[] = [
  { f: 0, v: 1.0 },
  { f: 40, v: 1.4 },
  { f: 80, v: 1.08 },
  { f: 140, v: 0.86 },
  { f: 200, v: 0.78 },
  { f: 240, v: 0.72 },
];

/** 分层流配置：颜色与颗粒 / 箭头一致；baseSpeed 为每帧场景米数 */
export const DEFAULT_LAYERS: LayerConfig[] = [
  {
    id: 'surface',
    name: '表层流',
    color: '#38bdf8',
    depthLabel: '水深 0–12 m',
    baseSpeed: 3.7,
    speedScale: 1,
    particlesVisible: true,
    glyphsVisible: true,
    creepFactor: 0.35,
    yMode: 'surface',
    observedSpeed: 0.46,
    observedDir: 318,
    station: '浮标 B-01（表层 ADCP）',
  },
  {
    id: 'mid',
    name: '中层流',
    color: '#f59e0b',
    depthLabel: '水深 40–90 m',
    baseSpeed: 2.55,
    speedScale: 1,
    particlesVisible: true,
    glyphsVisible: true,
    creepFactor: 1.0,
    yMode: 'mid',
    observedSpeed: 0.27,
    observedDir: 322,
    station: '浮标 B-02（中层 ADCP）',
  },
  {
    id: 'bottom',
    name: '底层流',
    color: '#e8eef7',
    depthLabel: '近底 2–6 m',
    baseSpeed: 1.45,
    speedScale: 1,
    particlesVisible: true,
    glyphsVisible: true,
    creepFactor: 1.9,
    yMode: 'bottom',
    observedSpeed: 0.11,
    observedDir: 305,
    station: '浮标 B-03（底边界层）',
  },
];

/** 导出前标记的关键叙事节点（配一句简短说明，供汇报 / 科普使用） */
export const DEFAULT_MARKERS: KeyMarker[] = [
  {
    id: 'mk-0',
    frame: 0,
    note: '源区起撒：陆架源区释放分层示踪颗粒，表层、中层、底层流沿等深线启动。',
  },
  {
    id: 'mk-40',
    frame: 40,
    note: '第 40 帧密度加密至 80 颗/m²，速度曲线抬升 1.4 倍，颗粒群进入快速输运段。',
  },
  {
    id: 'mk-110',
    frame: 110,
    note: '绕隆起：颗粒沿闭合等深线绕行海山，中层与底层流速差使快慢分层清晰可见。',
  },
  {
    id: 'mk-185',
    frame: 185,
    note: '凹槽汇聚：地形坡降与沿槽流把颗粒导入蜿蜒海槽，区内密度显著升高。',
  },
  {
    id: 'mk-235',
    frame: 235,
    note: '俯视全景：颗粒形成沿陆坡延展的条带状扩散范围，完整搬运路径可追溯。',
  },
];

export function createInitialState(): AppState {
  return {
    projectName: '南海北部陆坡—海槽 分层搬运示意（浮标+数值合成场）',
    frame: 0,
    totalFrames: TOTAL_FRAMES,
    fps: FPS,
    playing: false,
    loop: true,
    inFrame: 0,
    outFrame: TOTAL_FRAMES,
    densityCurve: DEFAULT_DENSITY_CURVE.map((p) => ({ ...p })),
    velocityCurve: DEFAULT_VELOCITY_CURVE.map((p) => ({ ...p })),
    layers: DEFAULT_LAYERS.map((l) => ({ ...l })),
    showContours: true,
    showWater: true,
    showBuoys: true,
    boxSelectMode: false,
    cameraMode: 'orbit',
    markers: DEFAULT_MARKERS.map((m) => ({ ...m })),
    regions: [],
    selectedRegionId: null,
    recording: false,
    stats: {
      frame: 0,
      totalFrames: TOTAL_FRAMES,
      active: 0,
      byLayer: [0, 0, 0],
      regionCounts: {},
      densityValue: DEFAULT_DENSITY_CURVE[0].v,
      velocityMul: DEFAULT_VELOCITY_CURVE[0].v,
      avgSpeed: 0,
      followLabel: '',
    },
  };
}

let uid = 0;
export function nextId(prefix: string): string {
  uid += 1;
  return `${prefix}-${Date.now().toString(36)}-${uid}`;
}
