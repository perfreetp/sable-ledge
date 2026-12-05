import type { Box2, Polyline, Vec2, ArcSpec } from './geometry';
import type { Mm } from '../units/mm';
import type { LineStyleName } from '../geometry/line-styles';
import type { AnnotationSet } from './annotation';
import type { Conflict } from './conflicts';

/** 一条带线型的折线路径（毫米域） */
export interface PathDto {
  id: string;
  points: Vec2[];
  closed?: boolean;
  lineStyle?: LineStyleName;
  strokeColor?: string;
  strokeWidth?: number;
  fillColor?: string;
  /** 语义角色，渲染器据此分层/着色 */
  role:
    | 'footprint'
    | 'tube'
    | 'hole'
    | 'beam'
    | 'safety-zone'
    | 'level-mark'
    | 'hook'
    | 'corridor'
    | 'envelope'
    | 'dimension'
    | 'leader'
    | 'conflict';
}

/** 圆弧 DTO */
export interface ArcDto extends ArcSpec {
  id: string;
  lineStyle?: LineStyleName;
  strokeColor?: string;
  strokeWidth?: number;
  role: PathDto['role'];
}

/** 文字 DTO（毫米域锚点） */
export interface TextDto {
  id: string;
  point: Vec2;
  content: string;
  fontSizeMm: number;
  justification?: 'left' | 'center' | 'right';
  fillColor?: string;
  role: 'label' | 'dimension-text' | 'viewport-title';
}

/** 圆 DTO（孔位、立柱截面） */
export interface CircleDto {
  id: string;
  center: Vec2;
  radius: Mm;
  strokeColor?: string;
  fillColor?: string;
  role: 'hole' | 'tube-round';
}

/** 人因包络：同一关节的内/外边界弧带 + 凸包 */
export interface EnvelopeBandDto {
  id: string;
  joint: 'shoulder' | 'elbow' | 'knee' | 'hip' | 'hand';
  inner: Polyline;
  outer: Polyline;
  convexHull: Polyline;
  color: string;
}

/** 单条人体姿态/轨迹（下蹲过程某关节的折线） */
export interface BodyTraceDto {
  id: string;
  stature: Mm;
  joint: EnvelopeBandDto['joint'];
  polyline: Polyline;
  color: string;
}

/** 一个视口渲染所需的全部几何（纯数据） */
export interface ViewGeometry {
  paths: PathDto[];
  arcs: ArcDto[];
  circles: CircleDto[];
  texts: TextDto[];
  envelopes: EnvelopeBandDto[];
  traces: BodyTraceDto[];
  /** 视口内容的毫米域总包围盒，用于 fit */
  contentBounds: Box2 | null;
}

/** 俯视/侧立面共用的视图模型 */
export interface ViewModel {
  geometry: ViewGeometry;
  annotations: AnnotationSet;
  conflicts: Conflict[];
}
