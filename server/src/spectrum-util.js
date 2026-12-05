// 谱图数据生成与峰检测的纯函数工具(后端种子与上传兜底共用思路)

export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gaussian(rand) {
  let u = 0
  let v = 0
  while (u === 0) u = rand()
  while (v === 0) v = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

export const ROUND = (x, n = 2) => {
  const f = 10 ** n
  return Math.round(x * f) / f
}

/**
 * 由峰模板合成色谱曲线点(保留时间轴)。
 * peaks: [{ rt, amp, sigma }]
 * 返回 [[rt, intensity], ...]
 */
export function synthesizeTrace(peaks, rand, { rtStart = 0, rtEnd = 12, step = 0.025 } = {}) {
  const points = []
  const noiseLevel = 26
  for (let rt = rtStart; rt <= rtEnd + 1e-9; rt += step) {
    let y = 60 + rand() * noiseLevel + Math.max(0, gaussian(rand)) * 10
    for (const pk of peaks) {
      const d = (rt - pk.rt) / pk.sigma
      y += pk.amp * Math.exp(-0.5 * d * d)
    }
    points.push([ROUND(rt, 3), Math.round(y)])
  }
  return points
}

/** 从曲线点中检测局部极大峰(上传 CSV 只有曲线时兜底) */
export function detectPeaksFromPoints(points, { minProminence = 0.12, maxPeaks = 24 } = {}) {
  if (!Array.isArray(points) || points.length < 5) return []
  const ys = points.map((p) => p[1])
  const maxY = Math.max(...ys)
  const candidates = []
  for (let i = 1; i < points.length - 1; i++) {
    const y = ys[i]
    if (y >= ys[i - 1] && y >= ys[i + 1] && y > maxY * minProminence) {
      candidates.push({ i, rt: points[i][0], height: y })
    }
  }
  // 按高度排序取 top, 再按 RT 排序输出
  candidates.sort((a, b) => b.height - a.height)
  const picked = candidates.slice(0, maxPeaks).sort((a, b) => a.rt - b.rt)
  const sum = picked.reduce((s, p) => s + p.height, 0) || 1
  return picked.map((p, idx) => ({
    seq: idx + 1,
    rt: ROUND(p.rt, 3),
    height: Math.round(p.height),
    area: Math.round(p.height * 0.9),
    abundance: ROUND((p.height / sum) * 100, 2),
    mz: null,
    assignment: `检出峰 P${String(idx + 1).padStart(2, '0')}`,
  }))
}

const MS1_IONS = [
  [194.08, '分子离子 [M+H]+'],
  [176.07, '脱水碎片 [M+H-H2O]+'],
  [162.06, '特征碎片'],
  [136.08, '嘌呤环碎片'],
  [110.07, '碎片离子'],
  [82.05, '低质荷比碎片'],
]
const MS2_IONS = [
  [138.07, '子离子 m/z 138'],
  [110.07, '定量子离子 m/z 110'],
  [83.06, '定性子离子 m/z 83'],
  [67.05, '碎片 m/z 67'],
  [42.02, '特征碎片 m/z 42'],
]

/**
 * 生成跨两次采集共享的峰位模板(保证 A/B 按 RT 可对齐)。
 * 每个模板带稳定 tid, 供 profile.warnIdx / shiftIdx 定点施加差异。
 */
export function buildTemplates({ seed, level }) {
  const rand = mulberry32(seed)
  const nBase = level === 'MS1' ? 15 : 12
  const span = 10.4
  const templates = []
  for (let i = 0; i < nBase; i++) {
    const center = 1.0 + (i + 0.5) * (span / nBase)
    const rt = ROUND(center + (rand() - 0.5) * 0.1, 3)
    const strong = i % 5 === 2 || i % 7 === 3
    const amp = strong ? 15000 + rand() * 12000 : 2600 + rand() * 7200
    const sigma = 0.045 + rand() * 0.05
    const ionPool = level === 'MS1' ? MS1_IONS : MS2_IONS
    const ion = ionPool[i % ionPool.length]
    templates.push({
      tid: i,
      rt,
      amp,
      sigma,
      mz: ROUND(ion[0] + (rand() - 0.5) * 0.02, 3),
      assignment: ion[1],
    })
  }
  return templates
}

/**
 * 基于共享模板生成一次采集的完整谱图(曲线 + 峰表)。
 * 丰度采用质谱惯例: 相对本采集基峰(最高峰)的百分比 0-100,
 * 这样两次采集对同一峰的响应差异会直接体现在"丰度偏差(百分点)"上。
 *
 * @param {object} opts
 * @param {Array}  opts.templates  buildTemplates 产出的共享模板
 * @param {number} opts.seed        本侧随机种子
 * @param {'MS1'|'MS2'} opts.level
 * @param {'A'|'B'} opts.side
 * @param {object} opts.profile     { warnIdx:[tid...], warnFactor:{tid:factor}, shiftIdx:tid, extraA/extraB, clean }
 */
export function buildAcquisition({ templates, seed, level, side, profile = {} }) {
  const rand = mulberry32(seed + (side === 'A' ? 101 : 707))

  const peaks = templates.map((t) => {
    let rt = t.rt + (rand() - 0.5) * 0.03
    let amp = t.amp * (0.94 + rand() * 0.12)
    if (side === 'B' && !profile.clean && Array.isArray(profile.warnIdx) && profile.warnIdx.includes(t.tid)) {
      // 定点制造两次采集的丰度差异(抑制到 ~20% 或增强 ~3 倍), 必然产生 >15pp 偏差
      const factor = profile.warnFactor?.[t.tid] ?? 0.2
      amp *= factor
    }
    if (side === 'B' && !profile.clean && profile.shiftIdx != null && profile.shiftIdx === t.tid) {
      rt += 0.3 + rand() * 0.08 // 保留时间漂移(超出对齐容差, 形成未配对行)
    }
    return { tid: t.tid, rt: ROUND(rt, 3), amp, sigma: t.sigma, mz: t.mz, assignment: t.assignment }
  })

  // 单侧特有峰(对齐时形成 only-A / only-B 行)
  if (!profile.clean) {
    if (side === 'A' && profile.extraA) {
      peaks.push({ tid: 'extraA', rt: ROUND(2.35 + rand() * 0.1, 3), amp: 5200 + rand() * 1800, sigma: 0.06, mz: level === 'MS1' ? 123.06 : 96.05, assignment: 'A 采集独有峰' })
    }
    if (side === 'B' && profile.extraB) {
      peaks.push({ tid: 'extraB', rt: ROUND(8.82 + rand() * 0.1, 3), amp: 6100 + rand() * 1600, sigma: 0.06, mz: level === 'MS1' ? 151.08 : 124.06, assignment: 'B 采集独有峰' })
    }
  }

  peaks.sort((a, b) => a.rt - b.rt)
  const peakRows = peaks.map((p, i) => ({
    seq: i + 1,
    rt: p.rt,
    height: Math.round(p.amp * (0.96 + rand() * 0.08)),
    area: Math.round(p.amp * p.sigma * 2.6),
    mz: ROUND(p.mz, 3),
    assignment: p.assignment,
    tid: p.tid,
  }))
  const maxHeight = Math.max(...peakRows.map((p) => p.height)) || 1
  for (const p of peakRows) {
    p.abundance = ROUND((p.height / maxHeight) * 100, 1)
  }

  const tracePeaks = peaks.map((p) => ({ rt: p.rt, amp: p.amp, sigma: p.sigma }))
  const points = synthesizeTrace(tracePeaks, rand)
  const rts = points.map((p) => p[0])
  return {
    points,
    peaks: peakRows,
    rtMin: Math.min(...rts),
    rtMax: Math.max(...rts),
    pointCount: points.length,
  }
}

/** 计算两条峰表按 RT 容差对齐后的行(与前端 align.ts 同算法族, 供种子/重置使用) */
export function alignPeakRows(aPeaks, bPeaks, tol = 0.15) {
  const A = [...aPeaks].sort((x, y) => x.rt - y.rt)
  const B = [...bPeaks].sort((x, y) => x.rt - y.rt)
  const used = new Set()
  const rows = []
  for (const la of A) {
    let best = -1
    let bestD = tol
    B.forEach((rb, i) => {
      if (used.has(i)) return
      const d = Math.abs(rb.rt - la.rt)
      if (d <= bestD) {
        bestD = d
        best = i
      }
    })
    if (best >= 0) {
      used.add(best)
      rows.push({ left: la, right: B[best] })
    } else {
      rows.push({ left: la })
    }
  }
  B.forEach((rb, i) => {
    if (!used.has(i)) rows.push({ right: rb })
  })
  rows.sort((r) => (r.left?.rt ?? r.right?.rt ?? 0))
  return rows.map((r, i) => {
    const al = r.left?.abundance ?? null
    const ar = r.right?.abundance ?? null
    const delta = al != null && ar != null ? ROUND(ar - al, 2) : null
    return {
      key: `row-${i}`,
      left: r.left ?? null,
      right: r.right ?? null,
      rt: r.left?.rt ?? r.right?.rt ?? null,
      rtDelta: r.left && r.right ? ROUND(r.right.rt - r.left.rt, 3) : null,
      abundDelta: delta,
      deviation: delta == null ? null : Math.abs(delta),
      warn: delta != null && Math.abs(delta) > 15,
    }
  })
}
