// 核心领域类型：网格、水位情景、判读栅格、斑块与叠加碎片

export interface GridSpec {
  cols: number;
  rows: number;
  /** 单元边长（米，本地工程坐标，正方形网格） */
  cell: number;
  /** 网格原点世界坐标（左上角，Pixi 世界 y 向下） */
  x0: number;
  y0: number;
}

export type ScenarioId = 'low' | 'eco' | 'high';

export interface WaterScenario {
  id: ScenarioId;
  name: string;
  /** 水位（米，与床面高程同一高程基准） */
  level: number;
  short: string;
}

/** 底质判读类别编码 */
export const SUBSTRATE_CLASSES = [
  { code: 0, name: '淤泥', color: '#54483e', score: 0.95 },
  { code: 1, name: '粉质黏土', color: '#86745f', score: 0.85 },
  { code: 2, name: '沙质淤泥', color: '#b09878', score: 0.7 },
  { code: 3, name: '砂', color: '#e2d09a', score: 0.45 },
  { code: 4, name: '砾石', color: '#9aa1a8', score: 0.22 },
  { code: 5, name: '卵石', color: '#7c8590', score: 0.12 },
  { code: 6, name: '黏土/壤土', color: '#6e5f4e', score: 0.8 },
] as const;

export interface PatchPolygon {
  id: string;
  name: string;
  /** 推荐种植物种（密度表引用） */
  species: string;
  /** 外环顶点 [x, y]，本地工程坐标（米） */
  ring: Array<[number, number]>;
}

export interface SoundingPoint {
  x: number;
  y: number;
  /** 多波束测得的床面高程（米） */
  z: number;
}

/** 斑块多边形与单个网格求交后的碎片（几何与等级无关，可一次构建反复复用） */
export interface Fragment {
  /** 所属网格单元线性索引 j*cols+i */
  cell: number;
  /** 裁剪后的多边形顶点 */
  poly: Array<[number, number]>;
  /** 交集面积（平方米，精确多边形面积） */
  area: number;
}

export interface PatchStat {
  id: string;
  name: string;
  species: string;
  total: number;
  /** 各适宜等级内面积 [不适宜, 较低, 适宜, 最适宜] */
  byGrade: [number, number, number, number];
  nodata: number;
  unsuitable: number;
  unsuitablePct: number;
}

export interface StatsSnapshot {
  /** 当前水位情景下全部淹没网格的各等级面积（m²） */
  gridByGrade: [number, number, number, number];
  waterCells: number;
  /** 所有斑块内各等级叠加面积（m²） */
  patchByGrade: [number, number, number, number];
  patchNodata: number;
  patchTotal: number;
  perPatch: PatchStat[];
}

/** 完整场景数据（构建一次，交互中只更新随水位变化的字段） */
export interface SceneData {
  spec: GridSpec;
  scenarios: WaterScenario[];
  soundings: SoundingPoint[];
  /** IDW 插值得到的床面高程（每单元） */
  bed: Float32Array;
  /** 当前情景水深 = 水位 - 床面（每单元，米） */
  depth: Float32Array;
  /** 流速判读栅格（生态基准，m/s） */
  velocity: Float32Array;
  /** 底质判读类别编码（SUBSTRATE_CLASSES 下标） */
  substrate: Uint8Array;
  /** 综合适宜得分 0..100；非淹没单元为 -1 */
  score: Float32Array;
  /** 适宜等级 0..3；非淹没单元为 -1 */
  grade: Int8Array;
  patches: PatchPolygon[];
  fragments: Map<string, Fragment[]>;
  /** 河道中心线 / 半宽函数（供定位与数据说明） */
  centerY: (x: number) => number;
  halfW: (x: number) => number;
  /** 主深槽位置（校核案例锚点） */
  poolAnchor: { x: number; y: number };
  upstreamAnchor: { x: number; y: number };
}
