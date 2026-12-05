import type { Mm } from '../units/mm';

/** 二维点，坐标单位为真实毫米 */
export interface Vec2 {
  x: Mm;
  y: Mm;
}

/** 轴对齐包围盒（AABB），毫米 */
export interface Box2 {
  min: Vec2;
  max: Vec2;
}

/** 圆弧规格（毫米域）。角度为度，0° 指向 +x，逆时针为正（数学约定） */
export interface ArcSpec {
  center: Vec2;
  radius: Mm;
  startDeg: number;
  endDeg: number;
}

/** 采样折线：相邻点首尾相连表示一条路径 */
export interface Polyline {
  points: Vec2[];
}

/** 场地动线走廊：中心线 + 单侧半宽（毫米），整体为一条带宽度的通道 */
export interface Corridor {
  id: string;
  centerline: Polyline;
  halfWidth: Mm;
}
