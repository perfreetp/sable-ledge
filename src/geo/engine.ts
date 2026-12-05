// 程序化铺斑引擎（纯函数，不依赖 DOM/Paper）：
// 1) 由断面地形线 + 设计水位 + 品种适生水深区间求适生带（高程区间→地形交点）
// 2) 适生带沿河段放样为带状可铺区域，边界沿等深线
// 3) 航道边界退让 + 取水口保护圆裁切，自动断开并记录留空原因
// 4) 按品种分斑（确定性随机长度/斑隙）
// 5) 平面斑块与指定断面求交，回算种植覆盖宽度与密度核算

import type {
  ContourLine,
  CrossSection,
  DepthRun,
  Patch,
  Species,
  Vacancy,
  Vec,
} from '../types';
import {
  CHANNEL_SETBACK,
  INTAKES,
  SECTIONS,
  channelAvoidHalf,
  localToPlan,
} from './river';

// ---------- 确定性随机 ----------
export function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 断面地形 ----------
/** 线性插值地形高程（u 超出控制点范围时取端点高程） */
export function terrainZ(sec: CrossSection, u: number): number {
  const t = sec.terrain;
  if (u <= t[0].u) return t[0].z;
  if (u >= t[t.length - 1].u) return t[t.length - 1].z;
  for (let i = 0; i < t.length - 1; i++) {
    const a = t[i];
    const b = t[i + 1];
    if (u >= a.u && u <= b.u) {
      const f = (u - a.u) / (b.u - a.u);
      return a.z + (b.z - a.z) * f;
    }
  }
  return t[0].z;
}

function insideBand(z: number, zLo: number, zHi: number): boolean {
  return z >= zLo - 1e-9 && z <= zHi + 1e-9;
}

/** 求某品种在某断面上的全部适生带段（地形高程落在 [H-dMax, H-dMin] 的 u 区间） */
export function runsAtSection(sec: CrossSection, sp: Species, level: number): DepthRun[] {
  const zLo = level - sp.depthMax; // 深边界高程
  const zHi = level - sp.depthMin; // 浅边界高程
  const U_MIN = -46;
  const U_MAX = 46;
  const STEP = 0.2;
  const n = Math.round((U_MAX - U_MIN) / STEP);
  const us: number[] = [];
  const ins: boolean[] = [];
  for (let i = 0; i <= n; i++) {
    const u = U_MIN + i * STEP;
    us.push(u);
    ins.push(insideBand(terrainZ(sec, u), zLo, zHi));
  }
  const runs: DepthRun[] = [];
  const bisectRoot = (uA: number, stateA: boolean, uB: number): number => {
    let lo = uA;
    let hi = uB;
    const insideLo = stateA;
    for (let k = 0; k < 26; k++) {
      const mid = (lo + hi) / 2;
      const im = insideBand(terrainZ(sec, mid), zLo, zHi);
      if (im === insideLo) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  let i = 0;
  while (i <= n) {
    if (!ins[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 <= n && ins[j + 1]) j++;
    let u0 = us[i];
    let u1 = us[j];
    if (i > 0) u0 = bisectRoot(us[i - 1], ins[i - 1], us[i]);
    if (j < n) u1 = bisectRoot(us[j], ins[j], us[j + 1]);
    if (u1 - u0 > 0.05) {
      const mid = (u0 + u1) / 2;
      runs.push({
        side: mid > 0.2 ? 1 : mid < -0.2 ? -1 : 0,
        u0,
        u1,
        width: u1 - u0,
        zDeep: zLo,
        zShallow: zHi,
      });
    }
    i = j + 1;
  }
  // 跨越河心的深水区段在 u=0 处拆成左右两岸两段，便于按岸放样与避让
  const split: DepthRun[] = [];
  for (const r of runs) {
    if (r.u0 < -0.05 && r.u1 > 0.05) {
      split.push({ ...r, side: -1, u0: r.u0, u1: 0, width: -r.u0 });
      split.push({ ...r, side: 1, u0: 0, u1: r.u1, width: r.u1 });
    } else {
      split.push(r);
    }
  }
  return split;
}

export interface ToeMark {
  side: 1 | -1;
  u: number;
  z: number;
  slope: number;
}

/**
 * 坡脚识别：从河心向岸遍历地形折线段，取坡度最陡的岸坡段的河侧端点为坡脚；
 * 平缓断面（最大岸坡 < 0.18）返回空（无明显坡脚）。
 */
export function findSlopeToes(sec: CrossSection): ToeMark[] {
  const toes: ToeMark[] = [];
  for (const side of [1, -1] as const) {
    const nodes = sec.terrain
      .map((nd) => ({ v: side * nd.u, z: nd.z, u: nd.u }))
      .filter((nd) => nd.v >= -1e-6)
      .sort((a, b) => a.v - b.v);
    let best: { slope: number; toe: ToeMark } | null = null;
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dv = b.v - a.v;
      if (dv <= 1e-6) continue;
      const slope = (b.z - a.z) / dv; // 向岸抬升坡度
      if (slope >= 0.18 && (!best || slope > best.slope)) {
        best = { slope, toe: { side, u: a.u, z: a.z, slope } };
      }
    }
    if (best) toes.push(best.toe);
  }
  return toes;
}

// ---------- 等深线 ----------
/** 按设计水位生成指定水深的等深线（跨断面连接同侧交点） */
export function buildContours(level: number, depths = [0.5, 1.0, 1.5, 2.0, 2.5]): ContourLine[] {
  const lines: ContourLine[] = [];
  for (const d of depths) {
    const zTarget = level - d;
    for (const side of [1, -1] as const) {
      const pts: Vec[] = [];
      for (const sec of SECTIONS) {
        const roots: number[] = [];
        const t = sec.terrain;
        for (let i = 0; i < t.length - 1; i++) {
          const a = t[i];
          const b = t[i + 1];
          if ((a.z - zTarget) * (b.z - zTarget) <= 0 && Math.abs(b.z - a.z) > 1e-9) {
            const f = (zTarget - a.z) / (b.z - a.z);
            roots.push(a.u + f * (b.u - a.u));
          }
        }
        const sideRoots = roots
          .filter((u) => (side === 1 ? u > 0.3 : u < -0.3))
          .sort((a, b) => (side === 1 ? a - b : b - a));
        if (sideRoots.length > 0) {
          // 取最靠近河心的交点作为该岸等深线（单坡地形即唯一交点）
          const u = side === 1 ? Math.min(...sideRoots) : Math.max(...sideRoots);
          pts.push(localToPlan(sec.station, u));
        }
      }
      if (pts.length >= 2) lines.push({ depth: d, points: pts });
    }
  }
  return lines;
}

// ---------- 平面铺斑 ----------
interface SamplePiece {
  s: number;
  a: number; // 区间小端 u
  b: number; // 区间大端 u
}

interface Track {
  samples: SamplePiece[];
}

function shoelaceArea(pts: Vec[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a / 2);
}

/** 区间减法：从 [a,b] 中减去 [c,d]，返回剩余段 */
function subtractInterval(a: number, b: number, c: number, d: number): [number, number][] {
  if (d <= a || c >= b) return [[a, b]];
  const out: [number, number][] = [];
  if (c > a + 1e-6) out.push([a, Math.min(c, b)]);
  if (d < b - 1e-6) out.push([Math.max(d, a), b]);
  return out;
}

interface RibbonResult {
  patches: Patch[];
  intakeBreakStations: number[];
  channelClipCount: number;
}

/** 单个品种 × 单岸的带状放样 + 避让 + 分斑 */
function buildSpeciesSideRibbon(
  sp: Species,
  side: 1 | -1,
  level: number,
  ribbons: Patch[],
): RibbonResult {
  // 1) 各典型断面上该品种该岸的适生区间锚点
  const anchors: { s: number; u0: number; u1: number }[] = [];
  for (const sec of SECTIONS) {
    const runs = runsAtSection(sec, sp, level).filter((r) => r.side === side);
    if (runs.length > 0) {
      // 同一岸若有多段（复杂地形），取最宽一段
      const r = runs.sort((x, y) => y.width - x.width)[0];
      anchors.push({ s: sec.station, u0: r.u0, u1: r.u1 });
    }
  }
  const result: RibbonResult = { patches: [], intakeBreakStations: [], channelClipCount: 0 };
  if (anchors.length < 2) return result;

  // 全部锚点构成一条放样带（相邻典型断面间距 105/125m，线性插值即沿等深线放样；
  // 若某中间断面该品种不适生则无锚点，跨距插值仍可表达带状过渡）
  const groups: typeof anchors[] = [anchors];

  const rng = mulberry32(hashSeed(`${sp.id}|${side}`));

  for (let gi = 0; gi < groups.length; gi++) {
    const grp = groups[gi];
    const sStart = grp[0].s;
    const sEnd = grp[grp.length - 1].s;

    const boundsAt = (s: number): [number, number] => {
      if (s <= grp[0].s) return [grp[0].u0, grp[0].u1];
      if (s >= grp[grp.length - 1].s) return [grp[grp.length - 1].u0, grp[grp.length - 1].u1];
      for (let i = 0; i < grp.length - 1; i++) {
        if (s >= grp[i].s && s <= grp[i + 1].s) {
          const f = (s - grp[i].s) / (grp[i + 1].s - grp[i].s);
          return [
            grp[i].u0 + (grp[i + 1].u0 - grp[i].u0) * f,
            grp[i].u1 + (grp[i + 1].u1 - grp[i].u1) * f,
          ];
        }
      }
      return [grp[0].u0, grp[0].u1];
    };

    // 2) 纵向密采样，逐点施加航道退让与取水口圆裁切
    const DS = 2;
    const samples: SamplePiece[] = [];
    const sValues: number[] = [];
    for (let s = sStart; s <= sEnd + 1e-6; s += DS) sValues.push(Math.min(s, sEnd));
    if (sValues[sValues.length - 1] < sEnd - 1e-6) sValues.push(sEnd);

    for (const s of sValues) {
      let [lo, hi] = boundsAt(s);
      // 航道边界 + 退让
      const lim = channelAvoidHalf(s);
      let clipped = false;
      if (side === 1) {
        if (lo < lim) {
          lo = Math.max(lo, lim);
          clipped = true;
        }
      } else {
        if (hi > -lim) {
          hi = Math.min(hi, -lim);
          clipped = true;
        }
      }
      if (clipped && hi - lo > 0.05) result.channelClipCount++;
      if (hi - lo <= 0.05) continue;

      let pieces: [number, number][] = [[lo, hi]];
      for (const intake of INTAKES) {
        const ds = s - intake.station;
        if (Math.abs(ds) >= intake.radius) continue;
        const du = Math.sqrt(Math.max(0, intake.radius * intake.radius - ds * ds));
        const cLo = intake.u - du;
        const cHi = intake.u + du;
        const next: [number, number][] = [];
        for (const [a, b] of pieces) next.push(...subtractInterval(a, b, cLo, cHi));
        pieces = next;
        if (pieces.length === 0) {
          result.intakeBreakStations.push(s);
          break;
        }
      }
      for (const [a, b] of pieces) {
        if (b - a > 0.05) samples.push({ s, a, b });
      }
    }

    // 3) 把采样片段按区间连续性聚成 track（裁切可能把一条带切成上下游两段）
    const tracks: Track[] = [];
    for (const smp of samples) {
      let placed = false;
      // 找与上一样本匹配的 track
      for (const tr of tracks) {
        const last = tr.samples[tr.samples.length - 1];
        if (Math.abs(last.s - smp.s) > DS * 1.5) continue;
        // 区间重叠即视为同一边界延续
        const ov = Math.min(last.b, smp.b) - Math.max(last.a, smp.a);
        const minW = Math.min(last.b - last.a, smp.b - smp.a);
        if (ov > 0.25 * minW) {
          tr.samples.push(smp);
          placed = true;
          break;
        }
      }
      if (!placed) tracks.push({ samples: [smp] });
    }

    // 4) 每个 track 按目标长度分斑（带自然斑隙），生成闭合多边形
    tracks.forEach((tr, ti) => {
      const ts = tr.samples[0].s;
      const te = tr.samples[tr.samples.length - 1].s;
      const boundsAtTrack = (s: number): [number, number] => {
        const ss = tr.samples;
        if (s <= ss[0].s) return [ss[0].a, ss[0].b];
        if (s >= ss[ss.length - 1].s) return [ss[ss.length - 1].a, ss[ss.length - 1].b];
        for (let i = 0; i < ss.length - 1; i++) {
          if (s >= ss[i].s && s <= ss[i + 1].s) {
            const f = (s - ss[i].s) / (ss[i + 1].s - ss[i].s);
            return [
              ss[i].a + (ss[i + 1].a - ss[i].a) * f,
              ss[i].b + (ss[i + 1].b - ss[i].b) * f,
            ];
          }
        }
        return [ss[0].a, ss[0].b];
      };

      // 受保护桩号（典型断面）不得落入斑间空隙，保证回断面页一定有覆盖核算
      const protectedStations = SECTIONS.map((x) => x.station);
      let cursor = ts;
      const windows: [number, number][] = [];
      while (cursor < te - 1) {
        const len = 26 + rng() * 18; // 斑长 26–44m
        const end = Math.min(cursor + len, te);
        // 尾段过短则并入上一斑
        if (te - end < 12 && windows.length > 0) {
          windows[windows.length - 1][1] = te;
          break;
        }
        windows.push([cursor, end]);
        let gap = 3 + rng() * 3; // 斑间自然空隙 3–6m
        const gapEnd = Math.min(end + gap, te);
        if (protectedStations.some((ps2) => ps2 > end + 0.5 && ps2 < gapEnd - 0.5)) gap = 0;
        cursor = end + gap;
      }

      windows.forEach(([ps, pe], wi) => {
        const edgeS: number[] = [];
        for (let s = ps; s < pe - 1e-6; s += DS) edgeS.push(s);
        edgeS.push(pe);
        const lower: Vec[] = [];
        const upper: Vec[] = [];
        for (const s of edgeS) {
          const [a, b] = boundsAtTrack(s);
          lower.push(localToPlan(s, a));
          upper.push(localToPlan(s, b));
        }
        const points = [...lower, ...upper.reverse()];
        const seed = hashSeed(`${sp.id}-${side}-${gi}-${ti}-${wi}`);
        const patch: Patch = {
          id: `P-${sp.id}-${side === 1 ? 'L' : 'R'}-g${gi}-t${ti}-p${wi}`,
          speciesId: sp.id,
          side,
          stationStart: ps,
          stationEnd: pe,
          points,
          area: shoelaceArea(points),
          seed,
        };
        result.patches.push(patch);
        ribbons.push(patch);
      });
    });
  }
  return result;
}

export interface PlanBuild {
  patches: Patch[];
  vacancies: Vacancy[];
  contours: ContourLine[];
}

/** 生成整河段平面铺斑方案 */
export function generatePlan(species: Species[], designLevel: number): PlanBuild {
  const patches: Patch[] = [];
  const intakeBreak = new Map<string, number[]>();
  for (const sp of species) {
    for (const side of [1, -1] as const) {
      const r = buildSpeciesSideRibbon(sp, side, designLevel, patches);
      if (r.intakeBreakStations.length > 0) {
        for (const s of r.intakeBreakStations) {
          for (const intake of INTAKES) {
            if (Math.abs(s - intake.station) <= intake.radius + 2) {
              const arr = intakeBreak.get(intake.id) ?? [];
              arr.push(s);
              intakeBreak.set(intake.id, arr);
            }
          }
        }
      }
    }
  }

  // 避让留空标注：每个取水口一条（含实测断开长度）
  const vacancies: Vacancy[] = [];
  for (const intake of INTAKES) {
    // 统计该岸所有斑块沿程覆盖，求取水口附近的最大断开长度
    const ranges = patches
      .filter((p) => p.side === intake.side)
      .map((p) => [p.stationStart, p.stationEnd] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const r of ranges) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1] + 0.5) last[1] = Math.max(last[1], r[1]);
      else merged.push([...r]);
    }
    let gapLength = intake.radius * 1.8;
    for (let i = 0; i < merged.length - 1; i++) {
      const g0 = merged[i][1];
      const g1 = merged[i + 1][0];
      const mid = (g0 + g1) / 2;
      if (Math.abs(mid - intake.station) <= intake.radius + 8 && g1 - g0 > 1) {
        gapLength = Math.max(gapLength, g1 - g0);
      }
    }
    const breaks = intakeBreak.get(intake.id);
    if (breaks && breaks.length) {
      const near = breaks.filter((s) => Math.abs(s - intake.station) <= intake.radius + 2);
      if (near.length) gapLength = Math.max(gapLength, (Math.max(...near) - Math.min(...near)) + 4);
    }
    vacancies.push({
      id: `V-${intake.id}`,
      kind: 'intake',
      reason: `${intake.name}保护范围 R=${intake.radius}m：斑块沿等深线铺至保护边界自动断开，让出保护范围`,
      station: intake.station,
      side: intake.side,
      point: { ...intake.point },
      gapLength: Math.round(gapLength * 10) / 10,
      featureId: intake.id,
    });
  }

  // 航道避让标注：沿程 3 处原因标记（航道边线 + 退让带）
  const channelMarks: { s: number; side: 1 | -1 }[] = [
    { s: 120, side: 1 },
    { s: 360, side: -1 },
    { s: 560, side: 1 },
  ];
  channelMarks.forEach((m, i) => {
    const u = m.side * channelAvoidHalf(m.s);
    vacancies.push({
      id: `V-CH-${i + 1}`,
      kind: 'channel',
      reason: `航道边界：种植斑块距航道边线自动退让 ${CHANNEL_SETBACK.toFixed(1)}m，退让带留空（不得侵占航道）`,
      station: m.s,
      side: m.side,
      point: localToPlan(m.s, u),
      gapLength: CHANNEL_SETBACK,
    });
  });

  const contours = buildContours(designLevel);
  return { patches, vacancies, contours };
}

// ---------- 断面 ↔ 平面斑块 联动核算 ----------
/** 斑块多边形与断面线求交，返回沿断面法向的 u 区间列表 */
export function patchSectionIntervals(sec: CrossSection, patch: Patch): [number, number][] {
  const C = sec.center;
  const t = sec.tangent;
  const n = sec.normal;
  const w = (p: Vec) => (p.x - C.x) * t.x + (p.y - C.y) * t.y;
  const uCoord = (p: Vec) => (p.x - C.x) * n.x + (p.y - C.y) * n.y;
  const pts = patch.points;
  const us: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const A = pts[i];
    const B = pts[(i + 1) % pts.length];
    const wA = w(A);
    const wB = w(B);
    const cross = (wA <= 0 && wB > 0) || (wA > 0 && wB <= 0);
    if (cross) {
      const f = wA / (wA - wB);
      const P = { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f };
      us.push(uCoord(P));
    }
  }
  us.sort((a, b) => a - b);
  const intervals: [number, number][] = [];
  for (let k = 0; k + 1 < us.length; k += 2) {
    if (us[k + 1] - us[k] > 0.02) intervals.push([us[k], us[k + 1]]);
  }
  return intervals;
}

export function mergeIntervals(ivs: [number, number][], tol = 0.3): [number, number][] {
  const sorted = ivs.map((x) => [...x] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1] + tol) last[1] = Math.max(last[1], iv[1]);
    else out.push(iv);
  }
  return out;
}

export interface SpeciesSectionAccount {
  species: Species;
  /** 地形适生带（理论，仅按水深）各段 */
  runs: DepthRun[];
  /** 适生带总宽(m)（两岸合计，未扣避让） */
  suitableWidth: number;
  /** 扣除航道退让/取水口保护后的可铺带宽(m)，作为覆盖率分母 */
  plantableWidth: number;
  /** 平面斑块在该断面的实际覆盖区间 */
  coveredIntervals: [number, number][];
  /** 实际覆盖宽度(m) */
  coveredWidth: number;
  /** 覆盖率 %（实铺 / 可铺带宽） */
  coveragePct: number;
  /** 断面每延米种植量 = 覆盖宽 × 密度（株/m） */
  plantsPerMeter: number;
  /** 评价 */
  verdict: '达标' | '基本覆盖' | '覆盖不足' | '无适生带';
}

/** 计算某断面下各品种的覆盖与密度核算（读取当前平面斑块，含手工编辑结果） */
export function accountSection(
  sec: CrossSection,
  species: Species[],
  level: number,
  patches: Patch[],
): SpeciesSectionAccount[] {
  const chLim = channelAvoidHalf(sec.station);
  return species.map((sp) => {
    const runs = runsAtSection(sec, sp, level);
    const suitableWidth = runs.reduce((s, r) => s + r.width, 0);
    // 可铺带宽：把每条适生段减去航道走廊（含退让）与本断面附近取水口保护圆
    let plantableWidth = 0;
    for (const r of runs) {
      let pieces: [number, number][] = [[r.u0, r.u1]];
      pieces = pieces.flatMap(([a, b]) => subtractInterval(a, b, -chLim, chLim));
      for (const intake of INTAKES) {
        const ds = sec.station - intake.station;
        if (Math.abs(ds) >= intake.radius) continue;
        const du = Math.sqrt(Math.max(0, intake.radius * intake.radius - ds * ds));
        const cLo = intake.u - du;
        const cHi = intake.u + du;
        pieces = pieces.flatMap(([a, b]) => subtractInterval(a, b, cLo, cHi));
      }
      plantableWidth += pieces.reduce((s, [a, b]) => s + Math.max(0, b - a), 0);
    }
    const raw: [number, number][] = [];
    for (const p of patches) {
      if (p.speciesId !== sp.id) continue;
      raw.push(...patchSectionIntervals(sec, p));
    }
    const coveredIntervals = mergeIntervals(raw);
    const coveredWidth = coveredIntervals.reduce((s, [a, b]) => s + (b - a), 0);
    const denom = plantableWidth > 0.01 ? plantableWidth : suitableWidth;
    const coveragePct = denom > 0.01 ? Math.min(999, (coveredWidth / denom) * 100) : 0;
    const plantsPerMeter = coveredWidth * sp.density;
    let verdict: SpeciesSectionAccount['verdict'] = '无适生带';
    if (denom > 0.01) {
      if (coveragePct >= 90) verdict = '达标';
      else if (coveragePct >= 55) verdict = '基本覆盖';
      else verdict = '覆盖不足';
    }
    return {
      species: sp, runs, suitableWidth, plantableWidth, coveredIntervals,
      coveredWidth, coveragePct, plantsPerMeter, verdict,
    };
  });
}

/** 全河段核算：各品种斑块面积与设计总株数 */
export function reachTotals(species: Species[], patches: Patch[]): {
  totalArea: number;
  totalPlants: number;
  bySpecies: { sp: Species; area: number; plants: number; patchCount: number }[];
} {
  const bySpecies = species.map((sp) => {
    const ps = patches.filter((p) => p.speciesId === sp.id);
    const area = ps.reduce((s, p) => s + p.area, 0);
    return { sp, area, plants: area * sp.density, patchCount: ps.length };
  });
  return {
    totalArea: bySpecies.reduce((s, x) => s + x.area, 0),
    totalPlants: bySpecies.reduce((s, x) => s + x.plants, 0),
    bySpecies,
  };
}
