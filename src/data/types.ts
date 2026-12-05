// 云州市线网 —— 数据模型类型定义（全部为确定性生成的演示数据）

export type LngLat = [number, number];

/** 最小 GeoJSON 几何类型（避免依赖全局 GeoJSON 命名空间） */
export type GeoGeometry =
  | { type: 'Point'; coordinates: LngLat }
  | { type: 'LineString'; coordinates: LngLat[] }
  | { type: 'Polygon'; coordinates: LngLat[][] };

export type RoadLevel = 'express' | 'arterial' | 'secondary' | 'local';

export interface District {
  id: string;
  name: string;          // 不含“片区”后缀，如“云城中心”
  label: string;         // 完整标签，如“云城中心片区”
  polygon: LngLat[];     // 闭合多边形（首尾不重复）
  center: LngLat;
  areaKm2: number;
  pop: number;           // 片区常住人口（人）
}

export interface Road {
  id: string;
  name: string;
  level: RoadLevel;
  path: LngLat[];
  lengthM: number;
}

export type StationKind = 'bus' | 'metro';

export interface Station {
  id: string;
  name: string;
  kind: StationKind;
  /** 标注层级：1=枢纽/地铁/骨干换乘（全市可见） 2=主要公交站 3=普通站（放大露出） */
  labelTier: 1 | 2 | 3;
  coord: LngLat;
  districtId: string;
  roadName?: string;
  /** 换乘枢纽 */
  transfer?: boolean;
  /** 规划线路站点 */
  planned?: boolean;
  /** 途经线路 id */
  lineIds: string[];
}

export type RouteKind = 'bus' | 'metro';
/** 线路层级：1=骨干（快线/地铁） 2=干线 3=支线/微循环 */
export type RouteTier = 1 | 2 | 3;

export interface TransitRoute {
  id: string;
  name: string;          // 如 “101路” / “地铁1号线”
  code: string;          // 搜索用编码，如 “101” / “M1”
  kind: RouteKind;
  tier: RouteTier;
  color: string;
  path: LngLat[];
  lengthM: number;
  stationIds: string[];
  districtIds: string[];
  planned?: boolean;
  /** 地铁线路品牌色序号 */
  metroNo?: number;
}

export interface PopCell {
  id: string;
  polygon: LngLat[];
  center: LngLat;
  /** 人口密度 人/km² */
  density: number;
  pop: number;
  districtId: string;
}

export interface WaterFeature {
  id: string;
  kind: 'river' | 'lake';
  geometry: GeoGeometry;
  name?: string;
}

export interface CityMeta {
  cityName: string;
  seed: number;
  generatedAt: string;
  bounds: { west: number; south: number; east: number; north: number };
  counts: {
    districts: number;
    roads: number;
    stations: number;
    busStations: number;
    metroStations: number;
    routes: number;
    busRoutes: number;
    metroRoutes: number;
    popCells: number;
  };
}

export interface CityData {
  meta: CityMeta;
  districts: District[];
  roads: Road[];
  stations: Station[];
  routes: TransitRoute[];
  popCells: PopCell[];
  water: WaterFeature[];
  stationById: Map<string, Station>;
  routeById: Map<string, TransitRoute>;
}

// ---- 应用状态（持久化 + 评审链接编码） ----

export type PageId = 'overview' | 'district' | 'layers' | 'compare';

export type LayerKey = 'bus' | 'metro' | 'catchment' | 'population' | 'roads' | 'labels';

export type LabelDensity = 'auto' | 'sparse' | 'dense';
export type NetworkScope = 'auto' | 'backbone' | 'all';
export type WalkRadius = 300 | 500 | 800 | 1000;

export interface CameraState {
  center: LngLat;
  zoom: number;
  bearing: number;
  pitch: number;
}

export interface AppState {
  version: 1;
  page: PageId;
  layers: Record<LayerKey, boolean>;
  settings: {
    walkRadiusM: WalkRadius;
    labelDensity: LabelDensity;
    networkScope: NetworkScope;
    showPlannedMetro: boolean;
    compareLink: boolean;
  };
  selection: {
    lineId: string | null;
    stationId: string | null;
  };
  compare: { a: string; b: string };
  cameras: Partial<Record<'overview' | 'detail' | 'settings' | 'compareA' | 'compareB', CameraState>>;
}

export interface DistrictMetrics {
  districtId: string;
  areaKm2: number;
  networkLengthKm: number;
  busLengthKm: number;
  metroLengthKm: number;
  densityKmPerKm2: number;
  stationCount: number;
  busStationCount: number;
  metroStationCount: number;
  hubCount: number;
  routeCount: number;
  pop: number;
  popCoverageRatio: number;   // 步行半径覆盖人口比例
  areaCoverageRatio: number;  // 步行半径覆盖面积比例
}
