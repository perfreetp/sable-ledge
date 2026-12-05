import type { P2, BathPoint, Isobath, SubBottomPoint } from '../types';

/** 可复现随机数 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 解析式海底:缓坡 + 蜿蜒沟槽 + 局部浅丘 + 微地形 */
export function seaDepth(x: number, z: number): number {
  const channelZ = 120 * Math.sin(x / 260) + 60 * Math.sin(x / 90);
  const dCh = z - channelZ;
  let depth = 24 + 0.012 * x + 0.004 * z;
  depth += 9 * Math.exp(-(dCh * dCh) / (2 * 55 * 55));          // 沟槽(更深)
  depth -= 3.5 * Math.exp(-((x - 260) ** 2 + (z + 180) ** 2) / (2 * 90 * 90)); // 浅丘
  depth += 1.1 * Math.sin(x / 45) * Math.cos(z / 60);           // 波状微地形
  return depth;
}

/** 沉积层界面厚度(海底面以下) */
export function sedimentThickness(x: number, z: number): number {
  const channelZ = 120 * Math.sin(x / 260) + 60 * Math.sin(x / 90);
  const dCh = z - channelZ;
  return Math.max(0.5,
    2.0 + 1.2 * Math.sin(x / 300) * Math.cos(z / 250) +
    5 * Math.exp(-(dCh * dCh) / (2 * 70 * 70))); // 沟槽内沉积加厚
}

/** 示例调查区边界:圆角矩形 */
export function sampleBoundary(): P2[] {
  const pts: P2[] = [];
  const hx = 600, hz = 450, r = 140;
  const corners: [number, number, number][] = [
    [hx - r, hz - r, 0], [-(hx - r), hz - r, Math.PI / 2],
    [-(hx - r), -(hz - r), Math.PI], [hx - r, -(hz - r), Math.PI * 1.5],
  ];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= 8; i++) {
      const a = a0 + (i / 8) * Math.PI / 2;
      pts.push({ x: cx + r * Math.cos(a), z: cz + r * Math.sin(a) });
    }
  }
  return pts;
}

/**
 * 示例多波束水深点:主测线 12 条(南北向)+ 检查线 3 条(东西向)。
 * 检查线带系统性偏差,用于演示测线交叉冲突。
 */
export function sampleBathPoints(): { points: BathPoint[]; lineRank: Map<string, number> } {
  const rnd = mulberry32(20261206);
  const points: BathPoint[] = [];
  const lineRank = new Map<string, number>();
  let id = 0;
  for (let i = 0; i < 12; i++) {
    const x = -550 + i * 100;
    const lineId = 'M' + String(i + 1).padStart(2, '0');
    lineRank.set(lineId, 1); // 主测线优先级高
    for (let z = -430; z <= 430; z += 8) {
      points.push({
        id: id++, x, z,
        depth: seaDepth(x, z) + (rnd() - 0.5) * 0.3,
        lineId, suppressed: false,
      });
    }
  }
  const crossZ = [-250, 50, 300];
  for (let j = 0; j < crossZ.length; j++) {
    const lineId = 'X' + (j + 1);
    lineRank.set(lineId, 2); // 检查线优先级低
    for (let x = -560; x <= 560; x += 8) {
      points.push({
        id: id++, x, z: crossZ[j],
        depth: seaDepth(x, crossZ[j]) + 0.45 + (rnd() - 0.5) * 0.3, // 系统偏差 → 交叉处打架
        lineId, suppressed: false,
      });
    }
  }
  return { points, lineRank };
}

/** 等深线:对解析海底做 marching squares 提取并串链 */
export function sampleIsobaths(step = 4): Isobath[] {
  const x0 = -620, x1 = 620, z0 = -470, z1 = 470, dx = 20, dz = 20;
  const nx = Math.round((x1 - x0) / dx), nz = Math.round((z1 - z0) / dz);
  const g: number[][] = [];
  let mn = Infinity, mx = -Infinity;
  for (let j = 0; j <= nz; j++) {
    g[j] = [];
    for (let i = 0; i <= nx; i++) {
      const d = seaDepth(x0 + i * dx, z0 + j * dz);
      g[j][i] = d;
      if (d < mn) mn = d;
      if (d > mx) mx = d;
    }
  }
  const out: Isobath[] = [];
  for (let level = Math.ceil(mn / step) * step; level <= mx; level += step) {
    const segs: [P2, P2][] = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * dx, z = z0 + j * dz;
      const v = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]; // SW SE NE NW
      const pts: P2[] = [];
      const lerp = (a: P2, b: P2, va: number, vb: number): P2 => {
        const t = (level - va) / (vb - va);
        return { x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) };
      };
      const corners: P2[] = [{ x, z }, { x: x + dx, z }, { x: x + dx, z: z + dz }, { x, z: z + dz }];
      for (let e = 0; e < 4; e++) {
        const e2 = (e + 1) % 4;
        if ((v[e] < level) !== (v[e2] < level)) pts.push(lerp(corners[e], corners[e2], v[e], v[e2]));
      }
      if (pts.length === 2) segs.push([pts[0], pts[1]]);
      else if (pts.length === 4) { segs.push([pts[0], pts[1]]); segs.push([pts[2], pts[3]]); }
    }
    // 串链
    const q = (p: P2) => Math.round(p.x * 10) / 10 + ',' + Math.round(p.z * 10) / 10;
    const byEnd = new Map<string, number[]>();
    segs.forEach((s, i) => {
      for (const e of [0, 1] as const) {
        const k = q(s[e]);
        let arr = byEnd.get(k);
        if (!arr) { arr = []; byEnd.set(k, arr); }
        arr.push(i);
      }
    });
    const used = new Array(segs.length).fill(false);
    for (let s0 = 0; s0 < segs.length; s0++) {
      if (used[s0]) continue;
      used[s0] = true;
      const chain: P2[] = [segs[s0][0], segs[s0][1]];
      for (const dir of [1, 0] as const) { // 先向后再向前延伸
        let extended = true;
        while (extended) {
          extended = false;
          const endPt = dir === 1 ? chain[chain.length - 1] : chain[0];
          const cands = byEnd.get(q(endPt)) ?? [];
          for (const ci of cands) {
            if (used[ci]) continue;
            const [a, b] = segs[ci];
            const next = q(a) === q(endPt) ? b : a;
            used[ci] = true;
            if (dir === 1) chain.push(next); else chain.unshift(next);
            extended = true;
            break;
          }
        }
      }
      if (chain.length >= 3) out.push({ depth: level, pts: chain });
    }
  }
  return out;
}

/** 示例浅地层剖面解释点 */
export function sampleSubBottom(): SubBottomPoint[] {
  const rnd = mulberry32(77);
  const out: SubBottomPoint[] = [];
  for (const z of [-350, -150, 50, 250, 400]) {
    for (let x = -540; x <= 540; x += 120) {
      out.push({ x, z, thickness: sedimentThickness(x, z) + (rnd() - 0.5) * 0.4 });
    }
  }
  return out;
}
