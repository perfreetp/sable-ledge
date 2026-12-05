import { useEffect, useMemo, useRef, useState } from 'react'
import { Table, Button, Tooltip } from 'antd'
import { EditOutlined, WarningFilled, ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons'
import type { ColumnsType } from 'antd/es/table'
import { useWorkspace } from '../store/WorkspaceContext'
import { useUsers } from '../store/UsersContext'
import type { AlignedRow, Peak, SpectrumVersion } from '../types'
import CalibratePeakModal from './CalibratePeakModal'

interface PeakCompareProps {
  version: SpectrumVersion
  rows: AlignedRow[]
}

function DeltaBadge({ row }: { row: AlignedRow }) {
  if (row.abundDelta == null) return <span className="missing-cell">—</span>
  const warn = row.warn
  const cls = warn ? 'warn' : row.abundDelta > 0 ? 'pos' : row.abundDelta < 0 ? 'neg' : ''
  const Icon = warn ? WarningFilled : row.abundDelta > 0 ? ArrowUpOutlined : row.abundDelta < 0 ? ArrowDownOutlined : null
  return (
    <span className={`delta-badge ${cls}`} title={warn ? '丰度偏差超过 15 个百分点' : 'B − A 丰度差（百分点）'}>
      {Icon && <Icon style={{ fontSize: 10 }} />}
      {row.abundDelta > 0 ? '+' : ''}{row.abundDelta.toFixed(1)}
    </span>
  )
}

export default function PeakCompare({ version, rows }: PeakCompareProps) {
  const { selectedRowKey, setSelectedRowKey } = useWorkspace()
  const { currentUser } = useUsers()
  const [calTarget, setCalTarget] = useState<Peak | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const isAnalyst = currentUser.role === 'analyst'

  const warnCount = useMemo(() => rows.filter((r) => r.warn).length, [rows])
  const onlyA = useMemo(() => rows.filter((r) => r.onlySide === 'A').length, [rows])
  const onlyB = useMemo(() => rows.filter((r) => r.onlySide === 'B').length, [rows])
  const pairCount = rows.length - onlyA - onlyB

  // 选中行变化时把对应行滚动到可视区(谱图点峰位 -> 表行联动)
  useEffect(() => {
    if (!selectedRowKey || !rootRef.current) return
    const el = rootRef.current.querySelector(`[data-row-key="${selectedRowKey}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [selectedRowKey])

  const toggleRow = (key: string) => setSelectedRowKey(selectedRowKey === key ? null : key)

  const rowClassName = (r: AlignedRow) =>
    [
      r.warn ? 'row-warn' : '',
      r.key === selectedRowKey ? 'row-selected' : '',
      r.onlySide ? 'row-missing' : '',
    ].join(' ')

  const buildColumns = (side: 'A' | 'B'): ColumnsType<AlignedRow> => [
    {
      title: 'RT (min)', dataIndex: 'rt', width: 88,
      render: (_: unknown, r) => {
        const p = side === 'A' ? r.left : r.right
        return p ? <span className="rt-num" style={{ fontWeight: 650 }}>{p.rt.toFixed(3)}</span>
          : <span className="missing-cell">未检出</span>
      },
    },
    {
      title: '峰高', width: 86, align: 'right',
      render: (_: unknown, r) => {
        const p = side === 'A' ? r.left : r.right
        return p ? <span className="num">{p.height.toLocaleString('zh-CN')}</span> : <span className="missing-cell">—</span>
      },
    },
    {
      title: '丰度%', width: 78, align: 'right',
      render: (_: unknown, r) => {
        const p = side === 'A' ? r.left : r.right
        return p ? <span className="num" style={{ fontWeight: 650 }}>{p.abundance.toFixed(1)}</span> : <span className="missing-cell">—</span>
      },
    },
    {
      title: 'm/z', width: 74, align: 'right',
      render: (_: unknown, r) => {
        const p = side === 'A' ? r.left : r.right
        return p?.mz != null ? <span className="num">{p.mz.toFixed(2)}</span> : <span className="missing-cell">—</span>
      },
    },
    {
      title: '峰归属', ellipsis: true,
      render: (_: unknown, r) => {
        const p = side === 'A' ? r.left : r.right
        return p?.assignment ? <span title={p.assignment}>{p.assignment}</span> : <span className="missing-cell">—</span>
      },
    },
    {
      title: 'Δ丰度(pp)', width: 104, align: 'center',
      render: (_: unknown, r) => <DeltaBadge row={r} />,
    },
    {
      title: '校峰', width: 64, align: 'center',
      render: (_: unknown, r) => {
        const p = side === 'A' ? r.left : r.right
        if (!p) return <span className="missing-cell">—</span>
        if (!isAnalyst) return <Tooltip title="仅分析员可校峰"><EditOutlined style={{ color: 'var(--text-3)' }} /></Tooltip>
        return (
          <Button type="link" size="small" className="calibrate-link" icon={<EditOutlined />}
            onClick={(e) => { e.stopPropagation(); setCalTarget(p) }}>
            校
          </Button>
        )
      },
    },
  ]

  const tableProps = (side: 'A' | 'B') => ({
    rowKey: (r: AlignedRow) => r.key,
    columns: buildColumns(side),
    dataSource: rows,
    size: 'small' as const,
    rowClassName,
    onRow: (r: AlignedRow) => ({
      onClick: () => toggleRow(r.key),
      style: { cursor: 'pointer' },
    }),
  })

  return (
    <section className="panel-card" ref={rootRef}>
      <div className="panel-head">
        <div className="panel-title">两侧峰表 · 保留时间逐行对齐比对</div>
        <div className="panel-extra">
          <span className="summary-chip">对齐峰对 <strong>{pairCount}</strong></span>
          <span className="summary-chip chip-only">仅 A <strong>{onlyA}</strong></span>
          <span className="summary-chip chip-only">仅 B <strong>{onlyB}</strong></span>
          <span className="summary-chip chip-warn"><WarningFilled /> 偏差&gt;15pp <strong>{warnCount}</strong> 行</span>
        </div>
      </div>
      <div className="panel-body">
        <div className="compare-summary">
          <span style={{ fontSize: 12.5, color: 'var(--text-3)' }}>
            阈值：两侧相对丰度差绝对值 &gt; <b style={{ color: 'var(--warn-row-text)' }}>15 个百分点</b> 的对齐行整行标黄；
            点击任意行，谱图中两侧对应峰位同步加亮。
          </span>
        </div>

        {/* 桌面/平板: 左右两张峰表, 同序同行、行高一致 */}
        <div className="peak-tables-grid">
          <div className="peak-table-card" data-side-card="A">
            <div className="peak-table-head">
              <span className="side-dot" style={{ background: 'var(--trace-a)' }} />
              <div>
                <div className="side-title">采集 A · 第一次采集</div>
                <div className="side-sub">{version.level} v{version.versionNo} · {version.acquisitions.find((a) => a.side === 'A')?.sideLabel}</div>
              </div>
              <span className="side-count">{version.acquisitions.find((a) => a.side === 'A')?.peaks.length ?? 0} 峰</span>
            </div>
            <Table {...tableProps('A')} pagination={false} />
          </div>

          <div className="peak-table-card" data-side-card="B">
            <div className="peak-table-head">
              <span className="side-dot" style={{ background: 'var(--trace-b)' }} />
              <div>
                <div className="side-title">采集 B · 第二次采集</div>
                <div className="side-sub">{version.level} v{version.versionNo} · {version.acquisitions.find((a) => a.side === 'B')?.sideLabel}</div>
              </div>
              <span className="side-count">{version.acquisitions.find((a) => a.side === 'B')?.peaks.length ?? 0} 峰</span>
            </div>
            <Table {...tableProps('B')} pagination={false} />
          </div>
        </div>

        {/* 手机: 峰表折叠为卡片 */}
        <div className="peak-cards">
          {rows.map((r) => (
            <div
              key={r.key}
              data-row-key={r.key}
              className={['peak-card', r.warn ? 'is-warn' : '', r.key === selectedRowKey ? 'is-selected' : ''].join(' ')}
              onClick={() => toggleRow(r.key)}
            >
              <div className="peak-card-head">
                <span className="peak-card-rowno">{String(r.index + 1).padStart(2, '0')}</span>
                <span className="peak-card-rt">RT {r.rt?.toFixed(3) ?? '—'} min</span>
                <DeltaBadge row={r} />
              </div>
              <div className="peak-card-grid">
                {(['A', 'B'] as Side[]).map((side) => {
                  const p = side === 'A' ? r.left : r.right
                  return (
                    <div key={side} className={`peak-card-side side-${side.toLowerCase()} ${p ? '' : 'is-missing'}`}>
                      <div className="pcs-title">
                        <span className="side-dot" style={{ background: side === 'A' ? 'var(--trace-a)' : 'var(--trace-b)' }} />
                        采集 {side} {p ? '' : '· 未检出'}
                      </div>
                      {p ? (
                        <>
                          <div className="pcs-line"><span>峰高</span><b>{p.height.toLocaleString('zh-CN')}</b></div>
                          <div className="pcs-line"><span>丰度</span><b>{p.abundance.toFixed(1)}%</b></div>
                          <div className="pcs-line"><span>m/z</span><b>{p.mz != null ? p.mz.toFixed(2) : '—'}</b></div>
                          <div className="pcs-assign" title={p.assignment ?? ''}>{p.assignment ?? '未注释'}</div>
                          {isAnalyst && (
                            <div className="peak-card-actions">
                              <Button size="small" icon={<EditOutlined />}
                                onClick={(e) => { e.stopPropagation(); setCalTarget(p) }}>校峰</Button>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="missing-cell">该侧无匹配峰</div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <CalibratePeakModal peak={calTarget} open={!!calTarget} onClose={() => setCalTarget(null)} />
    </section>
  )
}

type Side = 'A' | 'B'
