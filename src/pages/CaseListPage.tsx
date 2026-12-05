import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Table, Input, Segmented, Button, App, Spin, Empty, Tooltip,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  PlusOutlined, ReloadOutlined, LineChartOutlined, AuditOutlined,
  DatabaseOutlined, ClockCircleOutlined, RollbackOutlined, CheckCircleOutlined, EditOutlined,
} from '@ant-design/icons'
import { api, CASES_CHANGED_EVENT } from '../api/client'
import { useWorkspace } from '../store/WorkspaceContext'
import { useUsers } from '../store/UsersContext'
import { STATUS_META, formatTime } from '../utils/align'
import type { CaseStatus, CaseSummary } from '../types'
import UploadVersionModal from '../components/UploadVersionModal'

type StatusFilter = CaseStatus | 'all'

const STAT_CARDS: Array<{ key: CaseStatus | 'all'; label: string; icon: React.ReactNode; tone: string }> = [
  { key: 'all', label: '复核单总数', icon: <DatabaseOutlined />, tone: 'tone-muted' },
  { key: 'draft', label: '校峰中', icon: <EditOutlined />, tone: 'tone-muted' },
  { key: 'pending', label: '待复核', icon: <ClockCircleOutlined />, tone: 'tone-brand' },
  { key: 'rejected', label: '已退回', icon: <RollbackOutlined />, tone: 'tone-danger' },
  { key: 'approved', label: '已放行', icon: <CheckCircleOutlined />, tone: 'tone-success' },
]

export default function CaseListPage() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const { selectCase } = useWorkspace()
  const { currentUser } = useUsers()
  const [items, setItems] = useState<CaseSummary[]>([])
  const [counts, setCounts] = useState<Record<StatusFilter, number>>({ all: 0, draft: 0, pending: 0, approved: 0, rejected: 0 })
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<StatusFilter>('all')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [tick, setTick] = useState(0)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const r = await api.cases({ status: status === 'all' ? undefined : status, q: search || undefined, limit: 200 })
      setItems(r.items)
      setCounts(r.counts)
    } catch (e) {
      message.error(e instanceof Error ? e.message : '加载复核单失败')
    } finally {
      setLoading(false)
    }
  }, [status, search, message, tick])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const h = () => setTick((t) => t + 1)
    window.addEventListener(CASES_CHANGED_EVENT, h)
    return () => window.removeEventListener(CASES_CHANGED_EVENT, h)
  }, [])

  const openCase = (c: CaseSummary, target: '/spectrum' | '/flow' = '/spectrum') => {
    selectCase(c.id)
    navigate(target)
  }

  const columns: ColumnsType<CaseSummary> = [
    {
      title: '复核单编号', dataIndex: 'code', width: 178, fixed: 'left',
      render: (code: string, c) => (
        <div>
          <span className="code-mono">{code}</span>
          <div style={{ marginTop: 2 }}>
            <span className="level-chip ms1">MS1 {c.currentMs1Version ? `v${c.currentMs1Version}` : '—'}</span>
            <span className="level-chip ms2" style={{ marginLeft: 4 }}>MS2 {c.currentMs2Version ? `v${c.currentMs2Version}` : '—'}</span>
            {c.rejectionCount > 0 && (
              <Tooltip title={`有 ${c.rejectionCount} 条退回记录挂在历史版本上`}>
                <span className="ver-chip has-reject" style={{ marginLeft: 4 }}><RollbackOutlined />{c.rejectionCount}</span>
              </Tooltip>
            )}
          </div>
        </div>
      ),
    },
    {
      title: '样品 / 目标物', minWidth: 240,
      render: (_, c) => (
        <div className="cell-main">{c.sampleName}
          <div className="cell-sub">{c.analyte} · {c.matrix ?? '—'}</div>
        </div>
      ),
    },
    { title: '仪器', dataIndex: 'instrument', width: 220, ellipsis: true,
      render: (v: string) => <span style={{ color: 'var(--text-2)', fontSize: 12.5 }} title={v}>{v || '—'}</span> },
    {
      title: '分析员', width: 130,
      render: (_, c) => (
        <div className="analyst-cell">
          <span className="mini-avatar" style={{ background: c.analystColor ?? 'var(--brand)' }}>{c.analystName?.slice(0, 1) ?? '分'}</span>
          <span style={{ fontSize: 13, color: 'var(--text)' }}>{c.analystName ?? '—'}</span>
        </div>
      ),
    },
    {
      title: '状态', dataIndex: 'status', width: 110, align: 'center',
      render: (s: CaseStatus) => <span className={`status-tag ${STATUS_META[s].cls}`}>{STATUS_META[s].label}</span>,
    },
    {
      title: '更新时间', dataIndex: 'updatedAt', width: 168,
      render: (v: string) => <span className="num" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>{formatTime(v)}</span>,
    },
    {
      title: '操作', width: 190, fixed: 'right', align: 'center',
      render: (_, c) => (
        <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
          <Button size="small" type="primary" ghost icon={<LineChartOutlined />} onClick={() => openCase(c, '/spectrum')}>谱图</Button>
          <Button size="small" icon={<AuditOutlined />} onClick={() => openCase(c, '/flow')}>流转</Button>
        </div>
      ),
    },
  ]

  const filtered = useMemo(() => items, [items])

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title"><span className="title-icon"><DatabaseOutlined /></span>案件工作台</h1>
          <p className="page-sub">
            分析员上传一级 / 二级谱图并校准峰表，提交后由主管复核签字放行；退回意见挂在对应谱图版本，全程留痕。
            当前身份：<b style={{ color: 'var(--brand)', whiteSpace: 'nowrap' }}>{currentUser.name}（{currentUser.role === 'supervisor' ? '主管' : '分析员'}）</b>
          </p>
        </div>
        <div className="page-actions">
          <Button icon={<ReloadOutlined />} onClick={load}>刷新</Button>
          {currentUser.role === 'analyst' && (
            <Button type="primary" size="large" icon={<PlusOutlined />} onClick={() => setUploadOpen(true)}>上传谱图 · 新建复核单</Button>
          )}
          {currentUser.role === 'supervisor' && (
            <Button type="primary" size="large" icon={<AuditOutlined />} onClick={() => navigate('/flow')}>进入复核流转</Button>
          )}
        </div>
      </div>

      <div className="stat-grid">
        {STAT_CARDS.map((s) => (
          <div
            key={s.key}
            className={`stat-card ${status === s.key ? 'active' : ''}`}
            onClick={() => setStatus(s.key)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') setStatus(s.key) }}
          >
            <span className={`stat-icon ${s.tone}`}>{s.icon}</span>
            <div>
              <div className="stat-value">{counts[s.key] ?? 0}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <section className="panel-card">
        <div className="panel-body">
          <div className="filter-bar">
            <Input.Search
              placeholder="搜索编号 / 样品 / 目标物"
              allowClear
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onSearch={(v) => setSearch(v.trim())}
              onClear={() => setSearch('')}
            />
            <Segmented
              value={status}
              onChange={(v) => setStatus(v as StatusFilter)}
              options={[
                { value: 'all', label: '全部' },
                { value: 'draft', label: '校峰中' },
                { value: 'pending', label: '待复核' },
                { value: 'rejected', label: '已退回' },
                { value: 'approved', label: '已放行' },
              ]}
            />
            <div className="filter-spacer" />
            <span style={{ fontSize: 12.5, color: 'var(--text-3)' }}>共 {filtered.length} 张复核单</span>
          </div>

          <Spin spinning={loading}>
            {!loading && filtered.length === 0 ? (
              <Empty style={{ padding: '40px 0' }} description="没有符合条件的复核单">
                {currentUser.role === 'analyst' && <Button type="primary" icon={<PlusOutlined />} onClick={() => setUploadOpen(true)}>新建复核单</Button>}
              </Empty>
            ) : (
              <Table<CaseSummary>
                rowKey="id"
                columns={columns}
                dataSource={filtered}
                pagination={{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }}
                scroll={{ x: 1080 }}
                onRow={(c) => ({ onClick: () => openCase(c, '/spectrum'), style: { cursor: 'pointer' } })}
              />
            )}
          </Spin>
        </div>
      </section>

      <UploadVersionModal
        open={uploadOpen}
        mode="create"
        onClose={() => setUploadOpen(false)}
        onCreated={() => { setTick((t) => t + 1) }}
      />
    </div>
  )
}
