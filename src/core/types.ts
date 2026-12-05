/**
 * 全局共享类型定义 —— 模拟核心、Babylon 场景与 Web Components UI 之间的契约。
 */

/** 深度层标识：表层 / 中层 / 底层（近底） */
export type LayerId = 'surface' | 'mid' | 'bottom';

/** 相机模式：自由轨道 / 俯视全域 / 跟随颗粒 */
export type CameraMode = 'orbit' | 'top' | 'follow';

/** 曲线上的一个控制点：f = 帧号，v = 该帧取值 */
export interface CurvePoint {
  f: number;
  v: number;
}

/** 时间轴上的关键叙事节点（导出汇报 / 科普短片的配文标记） */
export interface KeyMarker {
  id: string;
  frame: number;
  note: string;
}

/** 框选的区域密度管理区（世界坐标 XZ 矩形，单位米） */
export interface DensityRegion {
  id: string;
  name: string;
  xmin: number;
  xmax: number;
  zmin: number;
  zmax: number;
  /** 区域设定密度（颗 / 平方米，由 ± 按钮按 10 步进调整） */
  density: number;
  color: string;
}

/** 分层流速流向配置（数据来自浮标观测 / 数值模拟，可视化时按帧缩放） */
export interface LayerConfig {
  id: LayerId;
  name: string;
  color: string;
  /** 深度层说明 */
  depthLabel: string;
  /** 动画中每帧的基础迁移速度（场景米 / 帧，30fps 时间轴） */
  baseSpeed: number;
  /** 用户拖动的层速度倍率 */
  speedScale: number;
  /** 颗粒是否可见 */
  particlesVisible: boolean;
  /** 等深线流向箭头是否可见 */
  glyphsVisible: boolean;
  /** 地形坡度驱因子（底层最强、表层最弱） */
  creepFactor: number;
  /** 颗粒在水柱中的垂直位置模式 */
  yMode: 'surface' | 'mid' | 'bottom';
  /** 浮标 / 模式给出的实测流速（m/s，仅数据展示） */
  observedSpeed: number;
  /** 观测流向角（度，0° = +x 东，90° = +z 南） */
  observedDir: number;
  /** 数据来源站点 */
  station: string;
}

/** 实时统计（HUD） */
export interface SimStats {
  frame: number;
  totalFrames: number;
  active: number;
  byLayer: [number, number, number];
  regionCounts: Record<string, number>;
  densityValue: number;
  velocityMul: number;
  avgSpeed: number;
  followLabel: string;
}

/** 区域密度增减事件（在某一帧发生，供确定性重放 / 拖动预览） */
export interface RegionEvent {
  id: string;
  frame: number;
  regionId: string;
  /** +1 加密（注入代表颗粒）/ -1 疏减（移除区内颗粒） */
  delta: 1 | -1;
  /** 本次增减的代表颗粒数 */
  amount: number;
}

/** 应用完整状态（store 中的单一状态树） */
export interface AppState {
  projectName: string;
  frame: number;
  totalFrames: number;
  fps: number;
  playing: boolean;
  loop: boolean;
  inFrame: number;
  outFrame: number;
  densityCurve: CurvePoint[];
  velocityCurve: CurvePoint[];
  layers: LayerConfig[];
  showContours: boolean;
  showWater: boolean;
  showBuoys: boolean;
  boxSelectMode: boolean;
  cameraMode: CameraMode;
  markers: KeyMarker[];
  regions: DensityRegion[];
  selectedRegionId: string | null;
  stats: SimStats;
  recording: boolean;
}

/** UI 命令（组件 → 控制器） */
export type Command =
  | { type: 'seek'; frame: number }
  | { type: 'play-toggle' }
  | { type: 'step'; dir: 1 | -1 }
  | { type: 'first-frame' }
  | { type: 'last-frame' }
  | { type: 'set-in' }
  | { type: 'set-out' }
  | { type: 'range-drag'; which: 'in' | 'out'; frame: number }
  | { type: 'toggle-loop' }
  | { type: 'curve-change'; id: 'density' | 'velocity'; points: CurvePoint[] }
  | { type: 'curve-reset'; id: 'density' | 'velocity' }
  | { type: 'layer-particles'; id: LayerId }
  | { type: 'layer-glyphs'; id: LayerId }
  | { type: 'layer-speed'; id: LayerId; value: number }
  | { type: 'toggle-contours' }
  | { type: 'toggle-water' }
  | { type: 'toggle-buoys' }
  | { type: 'box-mode'; on?: boolean }
  | { type: 'region-select'; id: string | null }
  | { type: 'region-density'; id: string; delta: 1 | -1 }
  | { type: 'region-delete'; id: string }
  | { type: 'marker-add'; note: string }
  | { type: 'marker-edit'; id: string; note: string }
  | { type: 'marker-delete'; id: string }
  | { type: 'marker-seek'; id: string }
  | { type: 'camera'; mode: CameraMode }
  | { type: 'export-json' }
  | { type: 'export-report' }
  | { type: 'export-video' }
  | { type: 'export-png' };
