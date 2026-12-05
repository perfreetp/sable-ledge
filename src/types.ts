/** 共享数据类型。坐标约定:x=东向,z=北向,y=向上(=-水深,水深为正值向下)。 */

export interface P2 { x: number; z: number }

/** 多波束改正后水深点 */
export interface BathPoint {
  id: number;
  x: number;
  z: number;
  depth: number;      // 水深,正值,单位 m
  lineId: string;     // 测线号
  suppressed: boolean; // 冲突取舍后被压制
}

/** 等深线 */
export interface Isobath {
  depth: number;      // 该线水深值
  pts: P2[];
}

/** 浅地层剖面解释的沉积层界面点(thickness = 界面距海底面的厚度) */
export interface SubBottomPoint {
  x: number;
  z: number;
  thickness: number;  // m,正值
}

export interface ClipRect { x0: number; z0: number; x1: number; z1: number }

/** 可调参数(最终随地形面一起交付) */
export interface Params {
  minCell: number;        // 自适应网格最小单元尺寸 m(网格密度)
  smooth: number;         // 光滑程度 0..1
  devThreshold: number;   // 偏差报警阈值 m
  sedimentScale: number;  // 沉积层显示厚度比例
  vertExagg: number;      // 垂向夸张(仅显示)
}

export interface DeviationStats { max: number; mean: number; rms: number; overCount: number; pointCount: number }

export interface ConflictPair {
  a: BathPoint;
  b: BathPoint;
  dz: number;          // 水深差
  keep: BathPoint;     // 按测线优先级保留的一方
  drop: BathPoint;
}
