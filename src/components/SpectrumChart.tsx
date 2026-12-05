import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button, Switch, Tooltip } from 'antd'
import { MinusOutlined, PlusOutlined, ExpandOutlined, ThunderboltOutlined } from '@ant-design/icons'
import { usePrefs } from '../store/PrefsContext'
import { CHART_COLORS } from '../theme/palettes'
import { buildPeakRowMap, niceTicks, valueAtRt } from '../utils/align'
import type { AlignedRow, SpectrumVersion } from '../types'

interface SpectrumChartProps {
  version: SpectrumVersion
  rows: AlignedRow[]
  selectedKey: string | null
  onSelectRow?: (key: string | null) => void
  normalize: boolean
  onNormalizeChange?: (v: boolean) => void
  height?: number
}

const M = { t: 22, r: 18, b: 48, l: 62 }
const MIN_SPAN = 0.25

interface HoverState { px: number; py: number; dataX: number }
interface BrushState { x0: number; x1: number }

export default function SpectrumChart({
  version, rows, selectedKey, onSelectRow, normalize, onNormalizeChange, height = 440,
}: SpectrumChartProps) {
  const { themeMode } = usePrefs()
  const colors = CHART_COLORS[themeMode]
  const uid = useId().replace(/[:]/g, '')
  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(960)
  const [xDom, setXDom] = useState<[number, number]>([0, 12])
  const [hover, setHover] = useState<HoverState | null>(null)
  const [brush, setBrush] = useState<BrushState | null>(null)
  const dragRef = useRef<{ startX: number; moved: boolean } | null>(null)

  const acqA = version.acquisitions.find((a) => a.side === 'A')
  const acqB = version.acquisitions.find((a) => a.side === 'B')

  // 容器宽度测量
  useEffect(() => {
    if (!wrapRef.current) return
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width
      if (w > 0) setWidth(Math.floor(w))
    })
    ro.observe(wrapRef.current)
    return () => ro.disconnect()
  }, [])

  // 完整横轴范围(两份曲线并集)
  const fullDom = useMemo<[number, number]>(() => {
    let min = Infinity
    let max = -Infinity
    for (const a of [acqA, acqB]) {
      for (const [x] of a?.points ?? []) {
        if (x < min) min = x
        if (x > max) max = x
      }
    }
    if (!Number.isFinite(min)) return [0, 12]
    return [Math.max(0, min - 0.12), max + 0.12]
  }, [acqA, acqB])

  // 切换版本/级别时复位缩放
  useEffect(() => { setXDom(fullDom) }, [version.id, fullDom])

  // 各侧最大响应(归一用) 与 y 域
  const yInfo = useMemo(() => {
    const maxA = Math.max(1, ...(acqA?.points.map((p) => p[1]) ?? [1]))
    const maxB = Math.max(1, ...(acqB?.points.map((p) => p[1]) ?? [1]))
    if (normalize) return { y0: 0, y1: 104, maxA, maxB }
    const globalMax = Math.max(maxA, maxB)
    return { y0: 0, y1: globalMax * 1.08, maxA, maxB }
  }, [acqA, acqB, normalize])

  const plotW = Math.max(10, width - M.l - M.r)
  const plotH = height - M.t - M.b

  const sx = useCallback((x: number) => M.l + ((x - xDom[0]) / (xDom[1] - xDom[0])) * plotW, [xDom, plotW])
  const sy = useCallback((y: number) => M.t + plotH - ((y - yInfo.y0) / (yInfo.y1 - yInfo.y0)) * plotH, [yInfo.y0, yInfo.y1, plotH])
  const pxToX = useCallback((px: number) => xDom[0] + ((px - M.l) / plotW) * (xDom[1] - xDom[0]), [xDom, plotW])

  const traceY = useCallback((side: 'A' | 'B', raw: number) => {
    if (!normalize) return raw
    const max = side === 'A' ? yInfo.maxA : yInfo.maxB
    return (raw / max) * 100
  }, [normalize, yInfo.maxA, yInfo.maxB])

  // 缩放(以某个数据点为中心)
  const zoomAt = useCallback((factor: number, centerData?: number) => {
    setXDom(([a, b]) => {
      const fullSpan = fullDom[1] - fullDom[0]
      const span = b - a
      const ns = Math.min(fullSpan * 1.05, Math.max(MIN_SPAN, span * factor))
      const c = centerData ?? (a + b) / 2
      const ratio = Math.min(1, Math.max(0, (c - a) / span))
      let na = c - ns * ratio
      let nb = c + ns * (1 - ratio)
      if (na < fullDom[0]) { nb += fullDom[0] - na; na = fullDom[0] }
      if (nb > fullDom[1]) { na -= nb - fullDom[1]; nb = fullDom[1] }
      if (na < fullDom[0]) na = fullDom[0]
      return [na, nb]
    })
  }, [fullDom])

  // 滚轮缩放(原生监听以便 preventDefault)
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = svg.getBoundingClientRect()
      const px = e.clientX - rect.left
      const dataX = xDom[0] + ((px - M.l) / plotW) * (xDom[1] - xDom[0])
      const factor = Math.exp(e.deltaY * 0.0012)
      zoomAt(factor, dataX)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [xDom, plotW, zoomAt])

  const rowByPeak = useMemo(() => buildPeakRowMap(rows), [rows])
  const selectedRow = selectedKey ? rows.find((r) => r.key === selectedKey) ?? null : null

  // 路径
  const buildPath = useCallback((acq: typeof acqA) => {
    if (!acq) return { line: '', area: '' }
    let line = ''
    for (const [x, yRaw] of acq.points) {
      const y = traceY(acq.side, yRaw)
      const px = sx(x)
      const py = sy(y)
      line += `${line ? 'L' : 'M'}${px.toFixed(2)},${py.toFixed(2)}`
    }
    const baseY = sy(0)
    const area = `${line}L${sx(acq.points[acq.points.length - 1][0]).toFixed(2)},${baseY.toFixed(2)}L${sx(acq.points[0][0]).toFixed(2)},${baseY.toFixed(2)}Z`
    return { line, area }
  }, [sx, sy, traceY])

  const pathA = useMemo(() => buildPath(acqA), [buildPath, acqA])
  const pathB = useMemo(() => buildPath(acqB), [buildPath, acqB])

  const xTicks = useMemo(() => niceTicks(xDom[0], xDom[1], Math.max(4, Math.floor(plotW / 90))), [xDom, plotW])
  const yTicks = useMemo(() => niceTicks(yInfo.y0, yInfo.y1, 5), [yInfo])

  // 指针交互
  const eventPx = (e: React.PointerEvent | PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect()
    return { px: e.clientX - rect.left, py: e.clientY - rect.top }
  }

  const onOverlayPointerDown = (e: React.PointerEvent<SVGRectElement>) => {
    const { px } = eventPx(e)
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    dragRef.current = { startX: px, moved: false }
    setBrush({ x0: px, x1: px })
  }

  const onSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const { px, py } = eventPx(e)
    if (dragRef.current) {
      if (Math.abs(px - dragRef.current.startX) > 5) dragRef.current.moved = true
      setBrush({ x0: dragRef.current.startX, x1: px })
      return
    }
    if (px >= M.l && px <= width - M.r && py >= M.t && py <= height - M.b) {
      setHover({ px, py, dataX: pxToX(px) })
    } else {
      setHover(null)
    }
  }

  const onOverlayPointerUp = () => {
    const d = dragRef.current
    if (d && brush && d.moved && Math.abs(brush.x1 - brush.x0) > 8) {
      const x0 = pxToX(Math.min(brush.x0, brush.x1))
      const x1 = pxToX(Math.max(brush.x0, brush.x1))
      if (x1 - x0 >= MIN_SPAN) setXDom([Math.max(fullDom[0], x0), Math.min(fullDom[1], x1)])
    } else if (d && !d.moved) {
      onSelectRow?.(null)
    }
    dragRef.current = null
    setBrush(null)
  }

  const onSvgLeave = () => setHover(null)

  // 悬停读数
  const hoverInfo = useMemo(() => {
    if (!hover || !acqA || !acqB) return null
    const vA = valueAtRt(acqA.points, hover.dataX)
    const vB = valueAtRt(acqB.points, hover.dataX)
    return {
      rt: hover.dataX,
      a: normalize ? (vA / yInfo.maxA) * 100 : vA,
      b: normalize ? (vB / yInfo.maxB) * 100 : vB,
      unit: normalize ? '%' : 'a.u.',
    }
  }, [hover, acqA, acqB, normalize, yInfo])

  const tooltipLeft = hover ? Math.min(hover.px + 16, width - 210) : 0
  const tooltipTop = hover ? Math.min(hover.py + 14, height - 118) : 0

  const renderMarkers = (acq: typeof acqA, color: string) => {
    if (!acq) return null
    return acq.peaks.map((p) => {
      const row = rowByPeak.get(p.id)
      const isSel = !!row && row.key === selectedKey
      if (p.rt < xDom[0] - 0.2 || p.rt > xDom[1] + 0.2) return null
      const apexRaw = valueAtRt(acq.points, p.rt)
      const apexY = sy(traceY(acq.side, apexRaw))
      const x = sx(p.rt)
      const baseY = sy(0)
      return (
        <g
          key={p.id}
          className="chart-peak-marker"
          style={{ cursor: 'pointer' }}
          onClick={(e) => {
            e.stopPropagation()
            if (row) onSelectRow?.(row.key)
          }}
        >
          {/* 加宽命中区 */}
          <circle cx={x} cy={apexY} r={12} fill="transparent" />
          <line x1={x} y1={baseY} x2={x} y2={apexY} stroke={color} strokeWidth={isSel ? 2.6 : 1.3}
            opacity={isSel ? 0.95 : 0.45} />
          {isSel && (
            <>
              <circle cx={x} cy={apexY} r={11} fill={color} opacity={0.16} />
              <circle cx={x} cy={apexY} r={5.5} fill="none" stroke={color} strokeWidth={2.4} />
              <circle cx={x} cy={apexY} r={3} fill={color} />
              <text x={x} y={apexY - 14} textAnchor="middle" fontSize={11} fontWeight={700}
                fill={color} style={{ paintOrder: 'stroke', stroke: 'var(--surface)', strokeWidth: 3 }}>
                {p.rt.toFixed(2)}
              </text>
            </>
          )}
          {!isSel && <circle cx={x} cy={apexY} r={2.8} fill={color} />}
        </g>
      )
    })
  }

  const brushRect = brush ? {
    x: Math.min(brush.x0, brush.x1),
    width: Math.abs(brush.x1 - brush.x0),
  } : null

  return (
    <section className="panel-card chart-panel">
      <div className="panel-head">
        <div className="panel-title"><ThunderboltOutlined /> 谱图叠加审阅</div>
        <div className="chart-tools">
          <Tooltip title="峰高归一（各自按基峰归一到 100%）">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-2)' }}>
              峰高归一
              <Switch size="small" checked={normalize} onChange={onNormalizeChange} />
            </span>
          </Tooltip>
          <Tooltip title="缩小横轴"><Button className="zoom-btn" aria-label="缩小横轴" icon={<MinusOutlined />}
            onClick={() => zoomAt(1.6)} /></Tooltip>
          <Tooltip title="放大横轴"><Button className="zoom-btn" aria-label="放大横轴" icon={<PlusOutlined />}
            onClick={() => zoomAt(0.6)} /></Tooltip>
          <Tooltip title="复位缩放"><Button className="zoom-btn" aria-label="复位缩放" icon={<ExpandOutlined />}
            onClick={() => setXDom(fullDom)} /></Tooltip>
        </div>
      </div>
      <div className="panel-body" style={{ paddingTop: 10 }}>
        <div className="chart-subrow">
          <div className="chart-legend">
            <span className="legend-item">
              <span className="legend-line" style={{ background: colors.traceA }} />
              采集 A · {acqA?.acquiredAt?.slice(5, 16) ?? '—'}
            </span>
            <span className="legend-item">
              <span className="legend-line" style={{ background: colors.traceB }} />
              采集 B · {acqB?.acquiredAt?.slice(5, 16) ?? '—'}
            </span>
          </div>
          <span className="chart-hint">滚轮缩放 · 拖拽框选 · 点击峰位联动表格</span>
        </div>
        <div className="chart-wrap" ref={wrapRef}>
          <svg
            ref={svgRef}
            className="chart-svg"
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            onPointerMove={onSvgPointerMove}
            onPointerLeave={onSvgLeave}
            onDoubleClick={() => setXDom(fullDom)}
            role="img"
            aria-label="两次采集谱线叠加图"
          >
            <defs>
              <clipPath id={`plot-clip-${uid}`}>
                <rect x={M.l} y={M.t} width={plotW} height={plotH} />
              </clipPath>
              <linearGradient id={`grad-a-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors.traceA} stopOpacity={0.22} />
                <stop offset="100%" stopColor={colors.traceA} stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id={`grad-b-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors.traceB} stopOpacity={0.20} />
                <stop offset="100%" stopColor={colors.traceB} stopOpacity={0.01} />
              </linearGradient>
            </defs>

            {/* 网格 */}
            <g pointerEvents="none">
              {yTicks.map((t) => (
                <g key={`y-${t}`}>
                  <line x1={M.l} x2={width - M.r} y1={sy(t)} y2={sy(t)} stroke={colors.grid} strokeWidth={1} />
                  <text x={M.l - 9} y={sy(t) + 4} textAnchor="end" fontSize={11} fill={colors.tick}
                    style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {normalize ? t : t >= 1000 ? `${(t / 1000).toFixed(1)}k` : t}
                  </text>
                </g>
              ))}
              {xTicks.map((t) => (
                <g key={`x-${t}`}>
                  <line x1={sx(t)} x2={sx(t)} y1={M.t} y2={height - M.b} stroke={colors.grid} strokeWidth={1} strokeDasharray="2 4" />
                  <text x={sx(t)} y={height - M.b + 18} textAnchor="middle" fontSize={11} fill={colors.tick}
                    style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {t.toFixed(t % 1 === 0 ? 0 : 1)}
                  </text>
                </g>
              ))}
              {/* 坐标轴 */}
              <line x1={M.l} x2={width - M.r} y1={height - M.b} y2={height - M.b} stroke={colors.axis} strokeWidth={1.2} />
              <line x1={M.l} x2={M.l} y1={M.t} y2={height - M.b} stroke={colors.axis} strokeWidth={1.2} />
              <text x={M.l + plotW / 2} y={height - 6} textAnchor="middle" fontSize={12} fill={colors.tick} fontWeight={600}>
                保留时间 RT (min)
              </text>
              <text x={16} y={M.t + plotH / 2} textAnchor="middle" fontSize={12} fill={colors.tick} fontWeight={600}
                transform={`rotate(-90 16 ${M.t + plotH / 2})`}>
                {normalize ? '归一化丰度 (%)' : '响应强度 (a.u.)'}
              </text>
            </g>

            {/* 谱线 */}
            <g clipPath={`url(#plot-clip-${uid})`}>
              <path d={pathA.area} fill={`url(#grad-a-${uid})`} />
              <path d={pathB.area} fill={`url(#grad-b-${uid})`} />
              <path d={pathA.line} fill="none" stroke={colors.traceA} strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round" />
              <path d={pathB.line} fill="none" stroke={colors.traceB} strokeWidth={1.7} strokeLinejoin="round" strokeLinecap="round" />
            </g>

            {/* 选中行的同步对齐引导线 */}
            {selectedRow?.rt != null && (
              <g pointerEvents="none">
                <line x1={sx(selectedRow.rt)} x2={sx(selectedRow.rt)} y1={M.t} y2={height - M.b}
                  stroke={colors.selectedRing} strokeWidth={1.4} strokeDasharray="5 4" opacity={0.7} />
              </g>
            )}

            {/* 峰位标记(含选中加亮) */}
            <g>{renderMarkers(acqA, colors.traceA)}</g>
            <g>{renderMarkers(acqB, colors.traceB)}</g>

            {/* 悬停十字线 */}
            {hover && !dragRef.current && (
              <g pointerEvents="none">
                <line x1={hover.px} x2={hover.px} y1={M.t} y2={height - M.b} stroke={colors.crosshair} strokeWidth={1} strokeDasharray="3 3" />
              </g>
            )}

            {/* 框选矩形 */}
            {brushRect && (
              <rect x={brushRect.x} y={M.t} width={brushRect.width} height={plotH}
                fill={colors.selectedRing} opacity={0.12} stroke={colors.selectedRing} strokeWidth={1} strokeDasharray="4 3" />
            )}

            {/* 交互层(背景拖拽/点击) */}
            <rect
              x={M.l} y={M.t} width={plotW} height={plotH}
              fill="transparent"
              onPointerDown={onOverlayPointerDown}
              onPointerUp={onOverlayPointerUp}
              style={{ cursor: 'crosshair' }}
            />
          </svg>

          {hoverInfo && hover && (
            <div className="chart-tooltip" style={{ left: tooltipLeft, top: tooltipTop, background: colors.tooltipBg, borderColor: colors.tooltipBorder, color: colors.tooltipText }}>
              <div className="tt-rt">RT {hoverInfo.rt.toFixed(3)} min</div>
              <div className="tt-row">
                <span className="tt-dot" style={{ background: colors.traceA }} />
                采集 A<span className="tt-val">{hoverInfo.a.toFixed(normalize ? 1 : 0)} {hoverInfo.unit}</span>
              </div>
              <div className="tt-row">
                <span className="tt-dot" style={{ background: colors.traceB }} />
                采集 B<span className="tt-val">{hoverInfo.b.toFixed(normalize ? 1 : 0)} {hoverInfo.unit}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
