/**
 * 海底地形场（水深 D，单位米，D 越大越深；三维中地形高度 y = -D）。
 *
 * 构成：
 *  - 区域陆坡：D 随 x、z 线性变化，区域等深线走向决定背景沿岸流方向（+x / -z 对角）；
 *  - 隆起（海山）：浅化高斯丘，闭合等深线，颗粒绕行；
 *  - 凹槽（蜿蜒海槽）：沿 z 延展的深化高斯带且中心线摆动，颗粒汇聚；
 *  - 低频平滑噪声：让等深线自然弯曲。
 *
 * 网格同时供：地形网格顶点、流场梯度、等深线 marching squares、颗粒采样使用，
 * 保证“流向贴着等深线走”在同一套数据上成立。
 */

export const DOMAIN = {
  xmin: -600,
  xmax: 600,
  zmin: -450,
  zmax: 450,
} as const;

export const GRID = {
  nx: 161, // x 方向顶点数（格距 7.5 m）
  nz: 121, // z 方向顶点数（格距 7.5 m）
} as const;

/** 设定源区（陆架北段，位于海山来流方向上游） */
export const SOURCE_ZONE = {
  cx: -280,
  cz: 300,
  hx: 85,
  hz: 55,
} as const;

/** 水深下限（浅于该值视为搁浅边界，颗粒滑行避让） */
export const MIN_WATER_DEPTH = 10;

export interface ContourSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  level: number;
}

/** 地形特征参数（导出报告时记录） */
export const TERRAIN_META = {
  domainMeters: '1200 × 900',
  gridSpacingMeters: 7.5,
  regionalSlope: 'D = 95 + 0.070·x + 0.075·z（m）',
  rise: '海山隆起中心 (-150, 150)， relief ≈ 62 m，σ = 95 m',
  secondaryRise: '次级隆起中心 (70, -250)，relief ≈ 34 m',
  channel: '蜿蜒海槽中心线 x_c(z)=200+55·sin((z-20)/170)，加深 ≈ 82 m，σx = 46 m',
  source: '源区中心 (-280, 300)，范围 170 × 110 m',
};

export function depthAtWorld(x: number, z: number): number {
  // 区域陆坡：等深线 0.070x + 0.075z = const，其切向为 (0.075, -0.070)
  let d = 95 + 0.07 * x + 0.075 * z;

  // 主隆起（海山）—— 浅化
  const r1x = (x + 150) / 95;
  const r1z = (z - 150) / 95;
  d -= 62 * Math.exp(-(r1x * r1x + r1z * r1z) / 2);

  // 次级隆起
  const r2x = (x - 70) / 70;
  const r2z = (z + 250) / 60;
  d -= 34 * Math.exp(-(r2x * r2x + r2z * r2z) / 2);

  // 蜿蜒凹槽（海槽）—— 深化，沿 z 方向拉长，中心线摆动
  const xc = 200 + 55 * Math.sin((z - 20) / 170);
  const along = 0.85 + 0.15 * Math.cos(z / 260);
  d += 82 * Math.exp(-((x - xc) * (x - xc)) / (2 * 46 * 46)) * along;

  // 平滑地形噪声
  d +=
    5 * Math.sin(x / 53 + 1.2) * Math.cos(z / 47 - 0.4) +
    2.6 * Math.sin(x / 23 + 0.7) * Math.sin(z / 31);

  return d < 7 ? 7 : d > 320 ? 320 : d;
}

/** 水深配色（浅滩暖沙 → 青绿陆架 → 蓝绿斜坡 → 深蓝海槽），返回 0..1 RGB */
export function depthColor(d: number): [number, number, number] {
  const stops: Array<[number, [number, number, number]]> = [
    [7, [0.92, 0.84, 0.63]], // #ebd6a1 浅滩沙
    [22, [0.64, 0.84, 0.78]], // #a3d6c7 浅海青绿
    [45, [0.38, 0.68, 0.82]], // #61aed1
    [90, [0.20, 0.48, 0.70]], // #337bb3
    [150, [0.11, 0.32, 0.54]], // #1c528a
    [220, [0.07, 0.22, 0.41]], // #123869
    [320, [0.045, 0.14, 0.28]], // #0b2447
  ];
  if (d <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    const [d0, c0] = stops[i];
    const [d1, c1] = stops[i + 1];
    if (d >= d0 && d <= d1) {
      const t = (d - d0) / (d1 - d0);
      return [
        c0[0] + (c1[0] - c0[0]) * t,
        c0[1] + (c1[1] - c0[1]) * t,
        c0[2] + (c1[2] - c0[2]) * t,
      ];
    }
  }
  return stops[stops.length - 1][1];
}

export class TerrainField {
  readonly nx = GRID.nx;
  readonly nz = GRID.nz;
  readonly cellX = (DOMAIN.xmax - DOMAIN.xmin) / (GRID.nx - 1);
  readonly cellZ = (DOMAIN.zmax - DOMAIN.zmin) / (GRID.nz - 1);
  /** 行优先：index = iz * nx + ix */
  readonly depth: Float32Array;

  constructor() {
    this.depth = new Float32Array(this.nx * this.nz);
    for (let iz = 0; iz < this.nz; iz++) {
      const z = this.zAt(iz);
      for (let ix = 0; ix < this.nx; ix++) {
        const x = this.xAt(ix);
        this.depth[iz * this.nx + ix] = depthAtWorld(x, z);
      }
    }
  }

  xAt(ix: number): number {
    return DOMAIN.xmin + ix * this.cellX;
  }

  zAt(iz: number): number {
    return DOMAIN.zmin + iz * this.cellZ;
  }

  inDomain(x: number, z: number, margin = 0): boolean {
    return (
      x >= DOMAIN.xmin + margin &&
      x <= DOMAIN.xmax - margin &&
      z >= DOMAIN.zmin + margin &&
      z <= DOMAIN.zmax - margin
    );
  }

  /** 双线性插值水深 */
  sample(x: number, z: number): number {
    const fx = (x - DOMAIN.xmin) / this.cellX;
    const fz = (z - DOMAIN.zmin) / this.cellZ;
    const ix = Math.max(0, Math.min(this.nx - 2, Math.floor(fx)));
    const iz = Math.max(0, Math.min(this.nz - 2, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - ix));
    const tz = Math.max(0, Math.min(1, fz - iz));
    const i00 = iz * this.nx + ix;
    const d00 = this.depth[i00];
    const d10 = this.depth[i00 + 1];
    const d01 = this.depth[i00 + this.nx];
    const d11 = this.depth[i00 + this.nx + 1];
    const a = d00 + (d10 - d00) * tx;
    const b = d01 + (d11 - d01) * tx;
    return a + (b - a) * tz;
  }

  /** 地形高度（三维 y 坐标） */
  yAt(x: number, z: number): number {
    return -this.sample(x, z);
  }

  /**
   * 水深梯度 ∇D = (∂D/∂x, ∂D/∂z)，指向更深方向（下坡）。
   * 用网格中心差分，边界退化为单侧。
   */
  gradient(x: number, z: number, out: { gx: number; gz: number }): void {
    const fx = (x - DOMAIN.xmin) / this.cellX;
    const fz = (z - DOMAIN.zmin) / this.cellZ;
    const ix = Math.max(1, Math.min(this.nx - 2, Math.round(fx)));
    const iz = Math.max(1, Math.min(this.nz - 2, Math.round(fz)));
    const i = iz * this.nx + ix;
    const gx =
      (this.depth[i + 1] - this.depth[i - 1]) / (2 * this.cellX);
    const gz =
      (this.depth[i + this.nx] - this.depth[i - this.nx]) /
      (2 * this.cellZ);
    out.gx = gx;
    out.gz = gz;
  }

  /**
   * Marching Squares 提取指定深度层的等深线段。
   * 角点编号：P0=(ix,iz) P1=(ix+1,iz) P2=(ix+1,iz+1) P3=(ix,iz+1)
   * 边编号：e0=P0-P1（z0） e1=P1-P2（x1） e2=P2-P3（z1） e3=P3-P0（x0）
   */
  contours(levels: number[]): ContourSegment[] {
    const segments: ContourSegment[] = [];
    // 16 种角点高低组合对应的边配对表
    const TABLE: Array<Array<[number, number]>> = [
      [], // 0000
      [[0, 3]], // 0001 P0 高
      [[0, 1]], // 0010 P1 高
      [[1, 3]], // 0011 P0,P1
      [[1, 2]], // 0100 P2 高
      [[0, 3], [1, 2]], // 0101 鞍点 P0,P2
      [[0, 2]], // 0110 P1,P2
      [[2, 3]], // 0111 P0,P1,P2
      [[2, 3]], // 1000 P3 高
      [[0, 2]], // 1001 P0,P3
      [[0, 1], [2, 3]], // 1010 鞍点 P1,P3
      [[1, 2]], // 1011 P0,P1,P3
      [[1, 3]], // 1100 P2,P3
      [[0, 1]], // 1101 P0,P2,P3
      [[0, 3]], // 1110 P1,P2,P3
      [], // 1111
    ];

    for (const level of levels) {
      for (let iz = 0; iz < this.nz - 1; iz++) {
        const z0 = this.zAt(iz);
        const z1 = this.zAt(iz + 1);
        for (let ix = 0; ix < this.nx - 1; ix++) {
          const x0 = this.xAt(ix);
          const x1 = this.xAt(ix + 1);
          const i00 = iz * this.nx + ix;
          const v0 = this.depth[i00];
          const v1 = this.depth[i00 + 1];
          const v2 = this.depth[i00 + this.nx + 1];
          const v3 = this.depth[i00 + this.nx];

          const h0 = v0 >= level ? 1 : 0;
          const h1 = v1 >= level ? 1 : 0;
          const h2 = v2 >= level ? 1 : 0;
          const h3 = v3 >= level ? 1 : 0;
          const caseIdx = h0 | (h1 << 1) | (h2 << 2) | (h3 << 3);
          const pairs = TABLE[caseIdx];
          if (pairs.length === 0) continue;

          // 计算四条边上的交点（懒计算缓存）
          const pts: Array<[number, number] | null> = [null, null, null, null];
          const edgePoint = (e: number): [number, number] => {
            if (pts[e]) return pts[e]!;
            let px = 0;
            let pz = 0;
            if (e === 0) {
              const t = (level - v0) / (v1 - v0);
              px = x0 + t * (x1 - x0);
              pz = z0;
            } else if (e === 1) {
              const t = (level - v1) / (v2 - v1);
              px = x1;
              pz = z0 + t * (z1 - z0);
            } else if (e === 2) {
              const t = (level - v2) / (v3 - v2);
              px = x1 + t * (x0 - x1);
              pz = z1;
            } else {
              const t = (level - v3) / (v0 - v3);
              px = x0;
              pz = z1 + t * (z0 - z1);
            }
            pts[e] = [px, pz];
            return [px, pz];
          };

          for (const [ea, eb] of pairs) {
            const [ax, az] = edgePoint(ea);
            const [bx, bz] = edgePoint(eb);
            segments.push({ x1: ax, z1: az, x2: bx, z2: bz, level });
          }
        }
      }
    }
    return segments;
  }
}
