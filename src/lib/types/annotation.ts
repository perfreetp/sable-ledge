import type { Box2, Vec2 } from './geometry';
import type { Mm } from '../units/mm';
import type { DimensionKind } from '../units/format';

export type LeaderSide = 'top' | 'bottom' | 'left' | 'right';
export type RoutingStatus = 'ok' | 'rerouted' | 'degenerate' | 'movedToSide';

/** 文字标签的占位盒（毫米域） */
export interface LabelBox {
  id: string;
  box: Box2;
  text: string;
  /** 引线在器械/弧上的附着锚点 */
  anchor: Vec2;
  /** 落位优先级，小者先排布 */
  priority: number;
}

/** 一条引出线：锚点 → 正交拐点 → 标签盒 */
export interface Leader {
  id: string;
  anchor: Vec2;
  elbowPoints: Vec2[];
  labelBoxId: string;
  side: LeaderSide;
  status: RoutingStatus;
  /** 路由过程中碰到的障碍 id（用于调试/复核） */
  obstacleHits: string[];
}

/** 尺寸标注（带尺寸界线、尺寸线、数值） */
export interface Dimension {
  id: string;
  from: Vec2;
  to: Vec2;
  /** 尺寸线相对被测对象的垂直偏移 mm */
  offset: Mm;
  text: string;
  orientation: 'horizontal' | 'vertical';
  kind: DimensionKind;
}

/** 一个视口的全部标注产物 */
export interface AnnotationSet {
  labels: LabelBox[];
  leaders: Leader[];
  dimensions: Dimension[];
}
