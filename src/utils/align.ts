import type { AlignedRow, Peak, Level, CaseStatus } from '../types'

/**
 * 两侧峰表按保留时间对齐: 与 server/src/spectrum-util.js 的 alignPeakRows 同算法。
 * 贪心最近邻配对(容差 tol 分钟), 未配上的峰作为 only-A / only-B 行保留,
 * 输出行序按 RT 排序 —— 两张峰表与谱图峰位标记共用这一份行数据, 保证联动不错位。
 */
export function alignPeaks(aPeaks: Peak[], bPeaks: Peak[], tol = 0.15): AlignedRow[] {
  const A = [...aPeaks].sort((x, y) => x.rt - y.rt)
  const B = [...bPeaks].sort((x, y) => x.rt - y.rt)
  const used = new Set<string>()
  type Pair = { left?: Peak; right?: Peak }
  const pairs: Pair[] = []

  for (const la of A) {
    let best: Peak | null = null
    let bestD = tol
    for (const rb of B) {
      if (used.has(rb.id)) continue
      const d = Math.abs(rb.rt - la.rt)
      if (d <= bestD) {
        bestD = d
        best = rb
      }
    }
    if (best) {
      used.add(best.id)
      pairs.push({ left: la, right: best })
    } else {
      pairs.push({ left: la })
    }
  }
  for (const rb of B) {
    if (!used.has(rb.id)) pairs.push({ right: rb })
  }

  pairs.sort((p, q) => (p.left?.rt ?? p.right?.rt ?? 0) - (q.left?.rt ?? q.right?.rt ?? 0))

  return pairs.map((p, i) => {
    const al = p.left?.abundance ?? null
    const ar = p.right?.abundance ?? null
    const delta = al != null && ar != null ? round2(ar - al) : null
    const deviation = delta == null ? null : Math.abs(delta)
    return {
      key: `aligned-row-${i}`,
      index: i,
      left: p.left ?? null,
      right: p.right ?? null,
      rt: p.left?.rt ?? p.right?.rt ?? null,
      rtDelta: p.left && p.right ? round3(p.right.rt - p.left.rt) : null,
      abundLeft: al,
      abundRight: ar,
      abundDelta: delta,
      deviation,
      warn: delta != null && Math.abs(delta) > 15,
      onlySide: !p.left ? 'B' : !p.right ? 'A' : null,
    }
  })
}

export function round2(n: number) {
  return Math.round(n * 100) / 100
}
export function round3(n: number) {
  return Math.round(n * 1000) / 1000
}

/** 峰 id -> 对齐行 key, 供谱图标记反查联动行 */
export function buildPeakRowMap(rows: AlignedRow[]): Map<string, AlignedRow> {
  const m = new Map<string, AlignedRow>()
  for (const r of rows) {
    if (r.left) m.set(r.left.id, r)
    if (r.right) m.set(r.right.id, r)
  }
  return m
}

export const STATUS_META: Record<CaseStatus, { label: string; cls: string; dot: string }> = {
  draft: { label: '校峰中', cls: 'status-draft', dot: 'var(--text-3)' },
  pending: { label: '待复核', cls: 'status-pending', dot: 'var(--brand)' },
  approved: { label: '已放行', cls: 'status-approved', dot: 'var(--success)' },
  rejected: { label: '已退回', cls: 'status-rejected', dot: 'var(--danger)' },
}

export const LEVEL_META: Record<Level, { label: string; short: string; desc: string }> = {
  MS1: { label: '一级谱图', short: 'MS1', desc: '一级全扫描 · 母离子色谱' },
  MS2: { label: '二级谱图', short: 'MS2', desc: '二级子离子扫描 · MRM' },
}

export const ACTION_META: Record<string, { label: string; cls: string }> = {
  create_case: { label: '建单', cls: 'audit-create' },
  upload_version: { label: '上传谱图', cls: 'audit-upload' },
  calibrate_peak: { label: '校峰', cls: 'audit-calibrate' },
  submit: { label: '提交复核', cls: 'audit-submit' },
  reject: { label: '退回', cls: 'audit-reject' },
  approve: { label: '签字放行', cls: 'audit-approve' },
}

export function formatTime(s: string | null | undefined): string {
  if (!s) return '—'
  // 后端统一 "YYYY-MM-DD HH:mm:ss"
  return s.length > 16 ? s.slice(0, 19) : s
}

export function formatNumber(n: number | null | undefined, digits = 2): string {
  if (n == null || Number.isNaN(n)) return '—'
  return n.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: digits })
}

/** 从曲线点中按 RT 取最近点的响应值 */
export function valueAtRt(points: [number, number][], rt: number): number {
  if (!points.length) return 0
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid][0] < rt) lo = mid + 1
    else hi = mid
  }
  const candidates = [lo - 1, lo].filter((i) => i >= 0 && i < points.length)
  let best = candidates[0]
  for (const i of candidates) {
    if (Math.abs(points[i][0] - rt) < Math.abs(points[best][0] - rt)) best = i
  }
  return points[best][1]
}

/** 生成"好看"的坐标轴刻度 */
export function niceTicks(min: number, max: number, count = 6): number[] {
  if (min === max) return [min]
  const span = max - min
  const rawStep = span / count
  const mag = 10 ** Math.floor(Math.log10(rawStep))
  const norm = rawStep / mag
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag
  const start = Math.ceil(min / step) * step
  const ticks: number[] = []
  for (let v = start; v <= max + 1e-9; v += step) {
    ticks.push(Math.round(v / step) * step)
  }
  return ticks
}
