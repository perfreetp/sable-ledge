/**
 * 分层流速流向场。
 *
 * 数据语义：浮标阵列 / 数值模拟给出三个深度层的流速与流向，这里把它们
 * “挂到海底地形面”上 —— 流向由水深梯度的切向构造（严格沿等深线），
 * 各层叠加小的 Ekman 式偏角与独立速度倍率；速度大小来自图层配置
 * （表层最快、中层次之、底层近底最慢），从而颗粒在三层上能分出快慢。
 */

import type { LayerId } from '../core/types';
import { rotateXZ } from '../core/math';
import { TerrainField } from './terrain';

export interface BuoyLayerObs {
  layer: LayerId;
  speed: number; // m/s
  dirDeg: number; // 度，0°=+x(东)，90°=+z(南)
}

export interface BuoyStation {
  id: string;
  name: string;
  x: number;
  z: number;
  depth: number;
  obs: BuoyLayerObs[];
}

/** 合成“浮标 + 数值模式”观测数据集（与地形特征位置对应） */
export function createBuoyStations(terrain: TerrainField): BuoyStation[] {
  const defs: Array<Omit<BuoyStation, 'depth'>> = [
    {
      id: 'B-01',
      name: '陆架北段浮标',
      x: -330,
      z: 250,
      obs: [
        { layer: 'surface', speed: 0.46, dirDeg: 318 },
        { layer: 'mid', speed: 0.27, dirDeg: 322 },
        { layer: 'bottom', speed: 0.11, dirDeg: 305 },
      ],
    },
    {
      id: 'B-02',
      name: '海山西侧浮标',
      x: -268,
      z: 120,
      obs: [
        { layer: 'surface', speed: 0.52, dirDeg: 286 },
        { layer: 'mid', speed: 0.31, dirDeg: 292 },
        { layer: 'bottom', speed: 0.14, dirDeg: 272 },
      ],
    },
    {
      id: 'B-03',
      name: '海槽中段浮标',
      x: 176,
      z: -96,
      obs: [
        { layer: 'surface', speed: 0.40, dirDeg: 198 },
        { layer: 'mid', speed: 0.24, dirDeg: 205 },
        { layer: 'bottom', speed: 0.09, dirDeg: 214 },
      ],
    },
  ];
  return defs.map((d) => ({ ...d, depth: terrain.sample(d.x, d.z) }));
}

/** 各层相对等深线切向的偏角（弧度，示意层间流向差异） */
const LAYER_VEER: Record<LayerId, number> = {
  surface: 0.1,
  mid: 0,
  bottom: -0.18,
};

export const LAYER_ORDER: LayerId[] = ['surface', 'mid', 'bottom'];

export class CurrentField {
  /** 每层在网格节点上的单位流向（x、z 分量），长度 nx*nz */
  readonly dirX: Record<LayerId, Float32Array>;
  readonly dirZ: Record<LayerId, Float32Array>;

  constructor(private readonly terrain: TerrainField) {
    const n = terrain.nx * terrain.nz;
    this.dirX = {
      surface: new Float32Array(n),
      mid: new Float32Array(n),
      bottom: new Float32Array(n),
    };
    this.dirZ = {
      surface: new Float32Array(n),
      mid: new Float32Array(n),
      bottom: new Float32Array(n),
    };
    this.build();
  }

  private build(): void {
    const t = this.terrain;
    for (let iz = 0; iz < t.nz; iz++) {
      for (let ix = 0; ix < t.nx; ix++) {
        const i = iz * t.nx + ix;
        // 网格中心差分梯度
        const ixL = Math.max(0, ix - 1);
        const ixR = Math.min(t.nx - 1, ix + 1);
        const izD = Math.max(0, iz - 1);
        const izU = Math.min(t.nz - 1, iz + 1);
        const gx =
          (t.depth[iz * t.nx + ixR] - t.depth[iz * t.nx + ixL]) /
          ((ixR - ixL) * t.cellX || 1);
        const gz =
          (t.depth[izU * t.nx + ix] - t.depth[izD * t.nx + ix]) /
          ((izU - izD) * t.cellZ || 1);

        // 等深线切向：t = (∂D/∂z, -∂D/∂x)（流函数 ψ=D 的 convention）
        // 区域背景下 g=(+,+) → t=(+, -)，即从源区指向海槽的对角方向。
        let tx = gz;
        let tz = -gx;
        const m = Math.hypot(tx, tz);
        if (m < 1e-6) {
          tx = 0.7071;
          tz = -0.7071;
        } else {
          tx /= m;
          tz /= m;
        }

        for (const id of LAYER_ORDER) {
          const [rx, rz] = rotateXZ(tx, tz, LAYER_VEER[id]);
          this.dirX[id][i] = rx;
          this.dirZ[id][i] = rz;
        }
      }
    }
  }

  /** 双线性采样某层流向并归一化 */
  sample(layer: LayerId, x: number, z: number, out: { dx: number; dz: number }): void {
    const t = this.terrain;
    const fx = (x - -600) / t.cellX;
    const fz = (z - -450) / t.cellZ;
    const ix = Math.max(0, Math.min(t.nx - 2, Math.floor(fx)));
    const iz = Math.max(0, Math.min(t.nz - 2, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - ix));
    const tz = Math.max(0, Math.min(1, fz - iz));
    const i00 = iz * t.nx + ix;
    const i10 = i00 + 1;
    const i01 = i00 + t.nx;
    const i11 = i01 + 1;
    const dxArr = this.dirX[layer];
    const dzArr = this.dirZ[layer];
    let dx =
      (dxArr[i00] * (1 - tx) + dxArr[i10] * tx) * (1 - tz) +
      (dxArr[i01] * (1 - tx) + dxArr[i11] * tx) * tz;
    let dz =
      (dzArr[i00] * (1 - tx) + dzArr[i10] * tx) * (1 - tz) +
      (dzArr[i01] * (1 - tx) + dzArr[i11] * tx) * tz;
    const m = Math.hypot(dx, dz);
    if (m > 1e-6) {
      dx /= m;
      dz /= m;
    } else {
      dx = 0.7071;
      dz = -0.7071;
    }
    out.dx = dx;
    out.dz = dz;
  }

  /** 在网格节点上取流向（箭头 glyph 用） */
  sampleNode(layer: LayerId, ix: number, iz: number, out: { dx: number; dz: number }): void {
    const i = iz * this.terrain.nx + ix;
    out.dx = this.dirX[layer][i];
    out.dz = this.dirZ[layer][i];
  }
}
