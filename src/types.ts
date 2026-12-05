// 领域模型类型定义：断面地形、品种适生参数、避让要素、平面斑块

export interface Vec {
  x: number;
  y: number;
}

/** 断面地形控制点：u = 沿断面法向的横向偏移(m，+u 指向左岸)；z = 高程(m，与水位同一基准) */
export interface TerrainNode {
  u: number;
  z: number;
}

export interface CrossSection {
  id: string;
  name: string;
  /** 桩号，沿河中心线弧长(m) */
  station: number;
  /** 是否为典型横断面 */
  typical?: boolean;
  /** 断面中点（河心线）平面坐标(m) */
  center: Vec;
  /** 流向单位切向量 */
  tangent: Vec;
  /** 断面法向单位向量（+u → 左岸） */
  normal: Vec;
  /** 地形线控制点，按 u 升序 */
  terrain: TerrainNode[];
  /** 地形/护岸说明 */
  note: string;
}

export interface Species {
  id: string;
  name: string;
  latin: string;
  /** 斑块/色带颜色 */
  color: string;
  /** 适生水深下限(m) */
  depthMin: number;
  /** 适生水深上限(m) */
  depthMax: number;
  /** 种植密度：株/m² */
  density: number;
  /** 平面/断面图层是否可见 */
  visible: boolean;
}

export interface Intake {
  id: string;
  name: string;
  /** 取水口所在桩号(m) */
  station: number;
  /** 所在岸别：1 左岸(+u)，-1 右岸(-u) */
  side: 1 | -1;
  /** 取水口在断面上的横向位置（带符号 u, m） */
  u: number;
  /** 保护范围半径(m) */
  radius: number;
  /** 平面坐标 */
  point: Vec;
}

export interface ChannelDef {
  /** 航道半宽沿程控制点（桩号 → 半宽 m） */
  halfWidths: { s: number; half: number }[];
  /** 种植边界相对航道边线的退让距离(m) */
  setback: number;
}

/** 适生带在某断面上的一段（u 为带符号横向区间，u0 < u1） */
export interface DepthRun {
  /** 所属岸别（按区间中点符号） */
  side: 1 | -1 | 0;
  u0: number;
  u1: number;
  /** 区间宽度(m) */
  width: number;
  /** 深边界高程（对应水深上限） */
  zDeep: number;
  /** 浅边界高程（对应水深下限） */
  zShallow: number;
}

export interface Patch {
  id: string;
  speciesId: string;
  side: 1 | -1;
  /** 斑块沿程起止桩号(m) */
  stationStart: number;
  stationEnd: number;
  /** 闭合多边形顶点（平面米坐标，顺序沿边界） */
  points: Vec[];
  /** 面积(m²) */
  area: number;
  /** 是否被设计师手工改过边界 */
  edited?: boolean;
  seed: number;
}

export type VacancyKind = 'intake' | 'channel';

export interface Vacancy {
  id: string;
  kind: VacancyKind;
  /** 留空原因文案 */
  reason: string;
  /** 关联桩号 */
  station: number;
  side: 1 | -1 | 0;
  /** 标注锚点（平面坐标） */
  point: Vec;
  /** 留空沿程长度(m) */
  gapLength: number;
  featureId?: string;
}

export interface ContourLine {
  /** 等深线水深(m) */
  depth: number;
  points: Vec[];
}

export interface PlanResult {
  patches: Patch[];
  vacancies: Vacancy[];
  contours: ContourLine[];
  /** 各品种在各断面的适生带（随参数实时计算，这里仅缓存生成时刻） */
  bandSummary: Record<string, DepthRun[]>;
}

export type ViewKey = 'section' | 'plan';
