import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Row,
  Col,
  Card,
  Table,
  Button,
  Space,
  Tag,
  Alert,
  Statistic,
  Segmented,
  Input,
  Select,
  Tooltip,
  Popconfirm,
  App as AntdApp,
  Collapse,
  Timeline,
  Empty,
  Spin,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ThunderboltOutlined,
  MergeCellsOutlined,
  DatabaseOutlined,
  ClearOutlined,
  DeleteOutlined,
  ReloadOutlined,
  ApiOutlined,
  ClockCircleOutlined,
  RedoOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  LoadingOutlined,
} from '@ant-design/icons'
import { monitor, type MonitorEvent } from '../api/monitor'
import { cacheStore } from '../api/cache'
import { useMonitorEvents, useCacheEntries } from '../hooks/useMonitor'
import { runExpiryQueueDrill, runMergeDrill, runCacheDrill } from '../api/dev-tools'
import { api } from '../api/client'
import { mockServer } from '../api/mock-server'
import { API_CONTRACT, type ContractEndpoint } from '../api/generated/contract-types'
import { fmtClock } from '../utils/format'

type FilterKey = 'all' | 'queue' | 'merged' | 'replay' | 'cached' | 'error'

const FILTERS: { label: string; value: FilterKey }[] = [
  { label: '全部', value: 'all' },
  { label: '排队中', value: 'queue' },
  { label: '已合并', value: 'merged' },
  { label: '已重放', value: 'replay' },
  { label: '缓存命中', value: 'cached' },
  { label: '失败', value: 'error' },
]

const METHOD_COLOR: Record<string, string> = {
  GET: 'blue',
  POST: 'green',
  PUT: 'orange',
  PATCH: 'gold',
  DELETE: 'red',
  CACHE: 'cyan',
}

export default function MonitorPage() {
  const { message } = AntdApp.useApp()
  const events = useMonitorEvents()
  const cacheEntries = useCacheEntries()

  const [filter, setFilter] = useState<FilterKey>('all')
  const [keyword, setKeyword] = useState('')
  const [drilling, setDrilling] = useState<string | null>(null)
  const [delay, setDelay] = useState<number>(900)
  const [delaySaving, setDelaySaving] = useState(false)
  const [now, setNow] = useState(Date.now())

  // 缓存 TTL 倒计时
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [])

  // 读取演练设置
  useEffect(() => {
    api
      .mockSettings()
      .then((s) => setDelay(s.refreshDelayMs))
      .catch(() => undefined)
  }, [])

  const stats = useMemo(() => monitor.stats(), [events])

  const filtered = useMemo(() => {
    let list = events
    if (filter === 'queue') list = list.filter((e) => e.queued)
    else if (filter === 'merged') list = list.filter((e) => e.merged)
    else if (filter === 'replay') list = list.filter((e) => e.replayed)
    else if (filter === 'cached') list = list.filter((e) => e.fromCache)
    else if (filter === 'error') list = list.filter((e) => e.status === 'error')
    const kw = keyword.trim().toLowerCase()
    if (kw) {
      list = list.filter((e) =>
        [e.name, e.endpointId, e.method, e.path, e.url, e.trigger, e.errorMessage ?? '']
          .join(' ')
          .toLowerCase()
          .includes(kw),
      )
    }
    return list
  }, [events, filter, keyword])

  async function runDrill(kind: 'expiry' | 'merge' | 'cache') {
    setDrilling(kind)
    try {
      if (kind === 'expiry') {
        await runExpiryQueueDrill()
        message.success('过期排队演练完成：5 个并发请求共用 1 次刷新，排队后统一重放成功')
      } else if (kind === 'merge') {
        await runMergeDrill()
        message.success('合并演练完成：同一接口 6 次短时间触发只产生 1 次真实请求，其余 5 条标记为已合并')
      } else {
        await runCacheDrill()
        message.success('缓存演练完成：第二次相同请求直接命中缓存')
      }
    } catch {
      message.error('演练过程中出现异常，请查看监控列表中的失败记录')
    } finally {
      setDrilling(null)
    }
  }

  async function changeDelay(value: number) {
    setDelay(value)
    setDelaySaving(true)
    try {
      await api.updateMockSettings({ refreshDelayMs: value })
      message.success(`刷新模拟延迟已设为 ${value}ms，下次过期演练可观察排队时长`)
    } catch (e) {
      message.error('设置保存失败')
    } finally {
      setDelaySaving(false)
    }
  }

  async function resetData() {
    try {
      await api.resetData()
      cacheStore.clear()
      message.success('本地业务数据已重置为演示种子；缓存已清空。各业务页面刷新后可见初始数据')
    } catch {
      message.error('重置失败')
    }
  }

  const eventColumns: ColumnsType<MonitorEvent> = [
    {
      title: '时间',
      dataIndex: 'startedAt',
      width: 108,
      render: (ts: number) => <span className="mono small">{fmtClock(ts)}</span>,
    },
    {
      title: '接口 / 触发来源',
      key: 'target',
      minWidth: 260,
      render: (_, e) => (
        <div className="mon-event-target">
          <div className="mon-event-name">{e.name}</div>
          <div className="mono small muted">
            <Tag color={METHOD_COLOR[e.method] ?? 'default'} style={{ marginInlineEnd: 6, fontFamily: 'inherit' }}>
              {e.method}
            </Tag>
            {e.path}
          </div>
          <div className="small muted">触发：{e.trigger}</div>
        </div>
      ),
    },
    {
      title: '机制标记',
      key: 'badges',
      width: 250,
      render: (_, e) => <EventBadges e={e} />,
    },
    {
      title: '耗时',
      dataIndex: 'durationMs',
      width: 100,
      align: 'right',
      sorter: (a, b) => (a.durationMs ?? -1) - (b.durationMs ?? -1),
      render: (_: unknown, e) =>
        e.status === 'pending' ? (
          <span className="mono small" style={{ color: '#1677ff' }}>
            <LoadingOutlined spin /> 进行中
          </span>
        ) : (
          <span className="mono" style={{ color: (e.durationMs ?? 0) > 1000 ? '#b45309' : '#333', fontWeight: 600 }}>
            {e.durationMs ?? 0} ms
          </span>
        ),
    },
    {
      title: '最终状态',
      dataIndex: 'status',
      width: 120,
      render: (status: MonitorEvent['status'], e) => {
        if (status === 'pending')
          return (
            <Tag icon={<LoadingOutlined />} color="processing">
              进行中
            </Tag>
          )
        if (status === 'cached') return <Tag color="cyan" icon={<DatabaseOutlined />}>缓存命中</Tag>
        if (status === 'error')
          return (
            <Tag color="error" icon={<CloseCircleOutlined />}>
              失败{e.httpStatus ? ` ${e.httpStatus}` : ''}
            </Tag>
          )
        return (
          <Tag color="success" icon={<CheckCircleOutlined />}>
            成功{e.httpStatus ? ` ${e.httpStatus}` : ''}
          </Tag>
        )
      },
    },
  ]

  const contractColumns: ColumnsType<ContractEndpoint> = [
    { title: '端点 ID', dataIndex: 'id', width: 190, render: (v: string) => <span className="mono small">{v}</span> },
    {
      title: '方法',
      dataIndex: 'method',
      width: 80,
      render: (m: string) => <Tag color={METHOD_COLOR[m] ?? 'default'}>{m}</Tag>,
    },
    { title: '路径', dataIndex: 'path', render: (p: string) => <span className="mono small">{p}</span> },
    {
      title: '缓存',
      dataIndex: 'cacheTtlMs',
      width: 100,
      render: (ttl?: number) => (ttl ? `${ttl / 1000}s` : '—'),
    },
    {
      title: '失效标签',
      dataIndex: 'invalidate',
      width: 150,
      render: (tags?: string[]) =>
        tags?.length ? tags.map((t) => <Tag key={t} color="orange">{t}</Tag>) : '—',
    },
    {
      title: '角色',
      dataIndex: 'roles',
      width: 150,
      render: (roles?: string[]) =>
        roles?.length ? roles.map((r) => <Tag key={r}>{r === 'collector' ? '收果员' : r === 'mill' ? '记账员' : '理事长'}</Tag>) : '登录即可',
    },
  ]

  return (
    <div className="page-stack monitor-page">
      <Alert
        type="info"
        showIcon
        className="monitor-intro"
        message="请求治理可视化"
        description={
          <div className="monitor-intro-body">
            <span>① 同一接口短时间重复触发 → <b>合并为一次请求</b>（被合并的调用逐条列出）；</span>
            <span>② Access Token 过期时，多个并发请求<b>先排队</b>等同一个刷新完成，再<b>统一重放</b>；</span>
            <span>③ 列表 / 详情接口按契约 TTL <b>缓存</b>，新增或修改成功后按标签自动失效；</span>
            <span>④ 每次调用的耗时、尝试次数与最终状态都在下方逐条记录（最新在前，最多保留 400 条）。</span>
          </div>
        }
      />

      {/* 演练控制台 */}
      <Card className="drill-card" title={<Space><ThunderboltOutlined style={{ color: '#b45309' }} />演练控制台</Space>}>
        <Row gutter={[12, 12]} align="middle">
          <Col xs={24} md={10}>
            <Space wrap>
              <Tooltip title="把当前访问令牌改写为已过期，然后并发 5 个不同接口，观察排队刷新与统一重放">
                <Button
                  type="primary"
                  danger
                  icon={<ClockCircleOutlined />}
                  loading={drilling === 'expiry'}
                  onClick={() => runDrill('expiry')}
                >
                  演练：Token 过期并发排队
                </Button>
              </Tooltip>
              <Tooltip title="同一接口同一参数在同一时刻触发 6 次，验证在途合并">
                <Button
                  icon={<MergeCellsOutlined />}
                  loading={drilling === 'merge'}
                  onClick={() => runDrill('merge')}
                >
                  演练：重复触发合并 ×6
                </Button>
              </Tooltip>
              <Tooltip title="清空缓存后连续两次请求统计接口，第二次命中缓存">
                <Button icon={<DatabaseOutlined />} loading={drilling === 'cache'} onClick={() => runDrill('cache')}>
                  演练：缓存命中
                </Button>
              </Tooltip>
            </Space>
          </Col>
          <Col xs={24} md={7}>
            <Space wrap>
              <span className="small muted">刷新模拟延迟</span>
              <Select
                size="small"
                style={{ width: 150 }}
                value={delay}
                loading={delaySaving}
                onChange={changeDelay}
                options={[
                  { value: 300, label: '0.3 秒' },
                  { value: 900, label: '0.9 秒（推荐）' },
                  { value: 2000, label: '2 秒' },
                  { value: 4000, label: '4 秒' },
                ]}
              />
            </Space>
          </Col>
          <Col xs={24} md={7} style={{ textAlign: 'right' }}>
            <Space wrap>
              <Tooltip title="清空内存中的列表/详情缓存（下次请求重新拉取）">
                <Button icon={<ClearOutlined />} onClick={() => { cacheStore.clear(); message.success('缓存已清空') }}>
                  清空缓存
                </Button>
              </Tooltip>
              <Button icon={<ReloadOutlined />} onClick={() => monitor.clear()}>
                清空日志
              </Button>
              <Popconfirm
                title="重置本地演示数据？"
                description="业务数据恢复为初始种子（登录态保留），缓存清空。"
                okText="重置"
                cancelText="取消"
                okButtonProps={{ danger: true }}
                onConfirm={resetData}
              >
                <Button danger icon={<DeleteOutlined />}>重置数据</Button>
              </Popconfirm>
            </Space>
          </Col>
        </Row>
        <div className="drill-meta small muted">
          Mock 后端累计受理真实调用 <b className="mono">{mockServer.callCount}</b> 次（合并掉的重复触发不会到达 Mock）；
          监控事件 <b className="mono">{stats.total}</b> 条。
        </div>
      </Card>

      {/* 统计卡片 */}
      <Row gutter={[12, 12]}>
        <Col xs={12} sm={8} md={4}><Card className="mon-stat-card"><Statistic title="监控事件" value={stats.total} prefix={<ApiOutlined />} /></Card></Col>
        <Col xs={12} sm={8} md={4}><Card className="mon-stat-card"><Statistic title="成功" value={stats.success} valueStyle={{ color: '#389e0d' }} prefix={<CheckCircleOutlined />} /></Card></Col>
        <Col xs={12} sm={8} md={4}><Card className="mon-stat-card"><Statistic title="失败" value={stats.error} valueStyle={{ color: '#cf1322' }} prefix={<CloseCircleOutlined />} /></Card></Col>
        <Col xs={12} sm={8} md={4}><Card className="mon-stat-card"><Statistic title="合并请求" value={stats.merged} valueStyle={{ color: '#722ed1' }} prefix={<MergeCellsOutlined />} /></Card></Col>
        <Col xs={12} sm={8} md={4}><Card className="mon-stat-card"><Statistic title="排队等待" value={stats.queued} valueStyle={{ color: '#d46b08' }} prefix={<ClockCircleOutlined />} /></Card></Col>
        <Col xs={12} sm={8} md={4}><Card className="mon-stat-card"><Statistic title="重放请求" value={stats.replayed} valueStyle={{ color: '#1677ff' }} prefix={<RedoOutlined />} /></Card></Col>
      </Row>

      {/* 事件列表 */}
      <Card
        className="table-card"
        title={<Space wrap><span>请求逐条记录</span><Tag color="blue">{filtered.length} 条</Tag>{stats.pending > 0 && <Tag color="processing" icon={<LoadingOutlined />}>{stats.pending} 进行中</Tag>}</Space>}
      >
        <Space className="filter-bar" wrap size={[12, 12]} style={{ marginBottom: 16, justifyContent: 'space-between', width: '100%' }}>
          <Segmented value={filter} onChange={(v) => setFilter(v as FilterKey)} options={FILTERS} />
          <Input.Search
            placeholder="搜索接口 / 路径 / 触发来源 / 错误"
            allowClear
            style={{ width: 300, maxWidth: '100%' }}
            onChange={(e) => setKeyword(e.target.value)}
          />
        </Space>

        <Table<MonitorEvent>
          rowKey="id"
          columns={eventColumns}
          dataSource={filtered}
          size="small"
          scroll={{ x: 1100 }}
          pagination={{ pageSize: 15, showSizeChanger: true, pageSizeOptions: [15, 30, 50], showTotal: (t) => `共 ${t} 条` }}
          expandable={{
            expandedRowRender: (e) => <EventDetail e={e} />,
            rowExpandable: () => true,
          }}
          locale={{ emptyText: <Empty description="暂无监控记录——点击上方演练按钮，或在各业务页面操作触发请求" /> }}
        />
      </Card>

      {/* 缓存检视 + 契约 */}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card
            className="table-card"
            title={<Space><DatabaseOutlined />缓存条目（列表 / 详情）<Tag color="cyan">{cacheEntries.length}</Tag></Space>}
            extra={<Button size="small" icon={<ClearOutlined />} onClick={() => cacheStore.clear()}>清空</Button>}
          >
            {cacheEntries.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="当前无缓存（请求后按 TTL 写入，写操作成功自动失效）" />
            ) : (
              <div className="cache-list">
                {cacheEntries.map((c) => {
                  const ttlLeft = Math.max(0, Math.round((c.expiresAt - now) / 1000))
                  return (
                    <div key={c.key} className="cache-item">
                      <Tooltip title={c.key}>
                        <div className="mono small cache-key">{c.key}</div>
                      </Tooltip>
                      <div className="cache-meta">
                        <Space size={4} wrap>
                          {c.tags.map((t) => <Tag key={t} color="orange" style={{ marginInlineEnd: 0 }}>{t}</Tag>)}
                          <Tag style={{ marginInlineEnd: 0 }}>命中 {c.hits}</Tag>
                          <Tag color={ttlLeft > 10 ? 'green' : 'orange'} style={{ marginInlineEnd: 0 }}>TTL {ttlLeft}s</Tag>
                        </Space>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Collapse
            items={[
              {
                key: 'contract',
                label: (
                  <Space>
                    <ApiOutlined />
                    接口契约 contract/api-contract.json（v{API_CONTRACT.meta.version}，{API_CONTRACT.endpoints.length} 个端点）
                    <Tag color="green">请求 / 返回类型自动生成</Tag>
                  </Space>
                ),
                children: (
                  <Table
                    rowKey="id"
                    size="small"
                    columns={contractColumns}
                    dataSource={API_CONTRACT.endpoints}
                    pagination={false}
                    scroll={{ x: 760 }}
                  />
                ),
              },
            ]}
          />
        </Col>
      </Row>
    </div>
  )
}

function EventBadges({ e }: { e: MonitorEvent }) {
  const badges: ReactNode[] = []
  if (e.isRefresh) badges.push(<Tag key="refresh" color="purple">刷新令牌</Tag>)
  if (e.merged) badges.push(<Tag key="merged" color="magenta" icon={<MergeCellsOutlined />}>已合并 → #{e.leaderSeq}</Tag>)
  if (e.queued)
    badges.push(
      <Tag key="queue" color="warning" icon={<ClockCircleOutlined />}>
        {e.queueWaitMs !== undefined ? `排队 ${e.queueWaitMs}ms` : '排队等待刷新…'}
      </Tag>,
    )
  if (e.replayed) badges.push(<Tag key="replay" color="blue" icon={<RedoOutlined />}>重放 ×{e.replayCount ?? 1}</Tag>)
  if (e.fromCache) badges.push(<Tag key="cache" color="cyan" icon={<DatabaseOutlined />}>缓存命中</Tag>)
  if (e.endpointId === 'cache.invalidate') badges.push(<Tag key="inv" color="default">缓存失效</Tag>)
  if (badges.length === 0) return <span className="muted small">普通请求</span>
  return <Space size={4} wrap>{badges}</Space>
}

function EventDetail({ e }: { e: MonitorEvent }) {
  return (
    <div className="event-detail">
      <Row gutter={[16, 8]}>
        <Col xs={24} md={12}>
          <div className="small"><b>事件序号：</b>#{e.seq}　<b>事件 ID：</b><span className="mono">{e.id}</span></div>
          <div className="small"><b>触发来源：</b>{e.trigger}</div>
          {e.dedupKey && (
            <div className="small"><b>去重键：</b><span className="mono dedup-key">{e.dedupKey}</span></div>
          )}
          {e.merged && <div className="small" style={{ color: '#722ed1' }}>本调用与主请求 #{e.leaderSeq} 合并，未单独发起网络请求，耗时为等待主请求的时间。</div>}
          {e.queued && (
            <div className="small" style={{ color: '#d46b08' }}>
              收到 401 后进入刷新队列，等待 {e.queueWaitMs ?? '…'} ms（所有并发请求共用一次刷新），随后使用新令牌重放。
            </div>
          )}
        </Col>
        <Col xs={24} md={12}>
          {e.errorMessage && (
            <Alert type="error" showIcon style={{ marginBottom: 8 }} message={e.errorMessage} />
          )}
          <Timeline
            items={e.attempts.map((a) => ({
              color: a.status && a.status < 300 ? 'green' : a.status && a.status >= 400 ? 'red' : 'blue',
              children: (
                <div className="small">
                  <b>第 {a.attempt} 次尝试</b>
                  <Tag color={a.status && a.status < 300 ? 'success' : 'error'} style={{ marginInlineStart: 8 }}>
                    HTTP {a.status ?? '—'}
                  </Tag>
                  <span className="mono muted">{a.durationMs ?? 0} ms</span>
                  <div className="muted">{a.note} · {fmtClock(a.at)}</div>
                </div>
              ),
            }))}
          />
          {e.attempts.length === 0 && <Spin size="small" />}
        </Col>
      </Row>
    </div>
  )
}
