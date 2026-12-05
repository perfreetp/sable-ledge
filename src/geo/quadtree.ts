import type { P2, ClipRect } from '../types';
import { pointInPolygon, polygonBounds, SpatialHash } from './spatial';

export interface BuiltMesh {
  positions: Float32Array;  // xyz 连续存放,y=-水深(未光滑基准面)
  indices: Uint32Array;
  xs: Float32Array;
  zs: Float32Array;
  baseY: Float32Array;      // 未光滑的 y,光滑滑杆以此为基准
  vertexCount: number;
  triangleCount: number;
  minY: number;
  maxY: number;
}

interface QNode {
  x0: number; z0: number;   // 左下角
  size: number;
  level: number;
  children: QNode[] | null;
  keep: boolean;
}

/**
 * 自适应四叉树网格:
 *  - 坡度大(陡坡/沟槽)或特征点(等深线顶点、水深点)密集处自动加密;
 *  - 平缓稀疏区保持大单元;
 *  - 限制相邻叶子层级差 ≤1,并在较细邻居边上插入中点,扇形三角化,保证无裂缝。
 */
export function buildAdaptiveMesh(opts: {
  boundary: P2[];
  sampleDepth: (x: number, z: number) => number; // 水深,正值
  featurePoints: P2[];
  minCell: number;
  clip: ClipRect | null;
}): BuiltMesh {
  const { boundary, sampleDepth, minCell, clip } = opts;
  const bb = polygonBounds(boundary);
  const dim = Math.max(bb.x1 - bb.x0, bb.z1 - bb.z0);
  const coarse = dim / 6; // 最粗单元
  const maxLevel = Math.max(1, Math.ceil(Math.log2(coarse / minCell)));
  const featHash = new SpatialHash<P2>(Math.max(minCell * 2, 30));
  featHash.addAll(opts.featurePoints);

  const inBoundary = (x: number, z: number) => pointInPolygon(x, z, boundary);
  const nodeIntersects = (n: QNode): boolean => {
    const cx = n.x0 + n.size / 2, cz = n.z0 + n.size / 2;
    if (inBoundary(cx, cz)) return true;
    if (inBoundary(n.x0, n.z0) || inBoundary(n.x0 + n.size, n.z0) ||
        inBoundary(n.x0, n.z0 + n.size) || inBoundary(n.x0 + n.size, n.z0 + n.size)) return true;
    return false;
  };
  const inClip = (x: number, z: number) =>
    !clip || (x >= clip.x0 && x <= clip.x1 && z >= clip.z0 && z <= clip.z1);

  function importance(n: QNode): number {
    const s = n.size;
    const d0 = sampleDepth(n.x0, n.z0), d1 = sampleDepth(n.x0 + s, n.z0);
    const d2 = sampleDepth(n.x0, n.z0 + s), d3 = sampleDepth(n.x0 + s, n.z0 + s);
    const d4 = sampleDepth(n.x0 + s / 2, n.z0 + s / 2);
    const mn = Math.min(d0, d1, d2, d3, d4), mx = Math.max(d0, d1, d2, d3, d4);
    const slope = (mx - mn) / (s * 1.4142);
    const slopeScore = slope / 0.05; // 5% 坡度记 1 分:陡坡/沟槽处持续加密
    // 数据密度:单元明显大于目标分辨率且内部有足够实测/等深线点时加密
    const cnt = featHash.countRect(n.x0, n.z0, n.x0 + s, n.z0 + s);
    const densityScore = cnt >= 4 && s > minCell * 4 ? 1.2 : 0;
    return Math.max(slopeScore, densityScore);
  }

  function makeNode(x0: number, z0: number, size: number, level: number): QNode {
    const n: QNode = { x0, z0, size, level, children: null, keep: false };
    n.keep = nodeIntersects(n);
    // 前两级强制细分保证基础分辨率,之后按重要性自适应
    if (n.keep && level < maxLevel && (level < 2 || importance(n) > 1)) {
      const h = size / 2;
      n.children = [
        makeNode(x0, z0, h, level + 1),
        makeNode(x0 + h, z0, h, level + 1),
        makeNode(x0, z0 + h, h, level + 1),
        makeNode(x0 + h, z0 + h, h, level + 1),
      ];
    }
    return n;
  }

  // 根节点:覆盖边界外包框的粗格网
  const roots: QNode[] = [];
  for (let x = bb.x0; x < bb.x1 - 1e-9; x += coarse)
    for (let z = bb.z0; z < bb.z1 - 1e-9; z += coarse)
      roots.push(makeNode(x, z, coarse, 0));

  function leafAt(x: number, z: number): QNode | null {
    for (const r of roots) {
      if (x < r.x0 || x >= r.x0 + r.size || z < r.z0 || z >= r.z0 + r.size) continue;
      let n = r;
      while (n.children) {
        const h = n.size / 2;
        const ix = x >= n.x0 + h ? 1 : 0;
        const iz = z >= n.z0 + h ? 1 : 0;
        n = n.children[iz * 2 + ix];
      }
      return n;
    }
    return null;
  }

  function subdivide(n: QNode): void {
    if (n.children || n.level >= maxLevel) return;
    const h = n.size / 2;
    n.children = [
      makeNode(n.x0, n.z0, h, n.level + 1),
      makeNode(n.x0 + h, n.z0, h, n.level + 1),
      makeNode(n.x0, n.z0 + h, h, n.level + 1),
      makeNode(n.x0 + h, n.z0 + h, h, n.level + 1),
    ];
  }

  function collectLeaves(ns: QNode[], out: QNode[]): void {
    for (const n of ns) {
      if (n.children) collectLeaves(n.children, out);
      else out.push(n);
    }
  }

  // 限制相邻层级差 ≤1
  for (let iter = 0; iter < 12; iter++) {
    let changed = false;
    const leaves: QNode[] = [];
    collectLeaves(roots, leaves);
    for (const n of leaves) {
      if (!n.keep) continue;
      const eps = n.size * 0.01;
      const mids: [number, number][] = [
        [n.x0 + n.size / 2, n.z0 - eps], [n.x0 + n.size + eps, n.z0 + n.size / 2],
        [n.x0 + n.size / 2, n.z0 + n.size + eps], [n.x0 - eps, n.z0 + n.size / 2],
      ];
      for (const [mx, mz] of mids) {
        const m = leafAt(mx, mz);
        if (m && m.keep && m.level < n.level - 1) { subdivide(m); changed = true; }
      }
    }
    if (!changed) break;
  }

  // 三角化(带裂缝缝合:邻居更细的边插入中点)
  const positions: number[] = [];
  const indices: number[] = [];
  const vid = new Map<string, number>();
  const q = (v: number) => Math.round(v * 1e4) / 1e4;

  function vert(x: number, z: number): number {
    const k = q(x) + ',' + q(z);
    let i = vid.get(k);
    if (i === undefined) {
      i = positions.length / 3;
      vid.set(k, i);
      positions.push(x, -sampleDepth(x, z), z);
    }
    return i;
  }

  const leaves: QNode[] = [];
  collectLeaves(roots, leaves);
  for (const n of leaves) {
    if (!n.keep) continue;
    const cx = n.x0 + n.size / 2, cz = n.z0 + n.size / 2;
    if (!inClip(cx, cz)) continue;
    const s = n.size, x0 = n.x0, z0 = n.z0, x1 = x0 + s, z1 = z0 + s;
    const eps = s * 0.01;
    const finerAcross = (mx: number, mz: number): boolean => {
      const m = leafAt(mx, mz);
      return !!m && m.keep && m.level === n.level + 1;
    };
    // 边界顶点,顺序 SW → (S中点) → SE → (E中点) → NE → (N中点) → NW → (W中点)
    const ring: number[] = [vert(x0, z0)];
    if (finerAcross(cx, z0 - eps)) ring.push(vert(cx, z0));
    ring.push(vert(x1, z0));
    if (finerAcross(x1 + eps, cz)) ring.push(vert(x1, cz));
    ring.push(vert(x1, z1));
    if (finerAcross(cx, z1 + eps)) ring.push(vert(cx, z1));
    ring.push(vert(x0, z1));
    if (finerAcross(x0 - eps, cz)) ring.push(vert(x0, cz));
    const c = vert(cx, cz);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      indices.push(c, b, a); // 保证法线朝 +y
    }
  }

  const vcount = positions.length / 3;
  const xs = new Float32Array(vcount);
  const zs = new Float32Array(vcount);
  const baseY = new Float32Array(vcount);
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < vcount; i++) {
    xs[i] = positions[i * 3];
    baseY[i] = positions[i * 3 + 1];
    zs[i] = positions[i * 3 + 2];
    if (baseY[i] < minY) minY = baseY[i];
    if (baseY[i] > maxY) maxY = baseY[i];
  }
  return {
    positions: new Float32Array(positions),
    indices: new Uint32Array(indices),
    xs, zs, baseY,
    vertexCount: vcount,
    triangleCount: indices.length / 3,
    minY, maxY,
  };
}
