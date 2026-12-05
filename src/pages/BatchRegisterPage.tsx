import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Row,
  Col,
  Card,
  Table,
  Button,
  Space,
  Tag,
  Modal,
  Form,
  Input,
  InputNumber,
  DatePicker,
  AutoComplete,
  Drawer,
  Descriptions,
  Timeline,
  Alert,
  Statistic,
  Spin,
  Tooltip,
  Select,
  App as AntdApp,
  Empty,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  PlusOutlined,
  ReloadOutlined,
  EyeOutlined,
  EditOutlined,
  LogoutOutlined,
  ContainerOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { api } from '../api/client'
import { isApiError } from '../api/http'
import { useApi } from '../hooks/useApi'
import { useAuth } from '../auth/AuthContext'
import type { Batch, BatchStatus } from '../api/generated/contract-types'
import {
  BatchStatusTag,
  GradeTag,
  YieldRateCell,
  BATCH_STATUS_TEXT,
  ROLE_TEXT,
} from '../components/StatusTags'
import { fmtDateTime, fmtKg } from '../utils/format'

const PLOT_OPTIONS = ['东坡一号地块', '西岭二号地块', '南坑三号地块', '北坳四号地块'].map((v) => ({ value: v }))
const VARIETY_OPTIONS = ['长林4号', '长林53号', '赣无1号', '湘林210'].map((v) => ({ value: v }))

interface BatchFormValues {
  plotName: string
  variety: string
  harvestDate: Dayjs
  fruitWeight: number
  note?: string
}

export default function BatchRegisterPage() {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { message } = AntdApp.useApp()
  const isCollector = user?.role === 'collector'

  const [statusFilter, setStatusFilter] = useState<BatchStatus | undefined>(undefined)
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Batch | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [form] = Form.useForm<BatchFormValues>()

  const [detailId, setDetailId] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  const listQuery = useApi(
    () =>
      api.batchList({
        status: statusFilter,
        keyword: keyword || undefined,
        page,
        pageSize,
      }),
    [statusFilter, keyword, page, pageSize],
  )
  const statsQuery = useApi(() => api.batchStats(), [])
  const detailQuery = useApi(() => (detailId ? api.batchDetail(detailId) : Promise.resolve(null)), [detailId], {
    enabled: detailId !== null,
  })

  const stats = statsQuery.data
  const detail = detailQuery.data ?? null

  const plotOptions = useMemo(() => {
    const fromList = (listQuery.data?.list ?? []).map((b) => ({ value: b.plotName }))
    const merged = new Map<string, { value: string }>()
    ;[...PLOT_OPTIONS, ...fromList].forEach((o) => merged.set(o.value, o))
    return Array.from(merged.values())
  }, [listQuery.data])

  function openCreate() {
    if (!isCollector) {
      message.warning('仅「收果员」账号可以登记批次，请切换账号')
      return
    }
    setEditing(null)
    form.setFieldsValue({
      plotName: '',
      variety: '长林4号',
      harvestDate: dayjs(),
      fruitWeight: undefined,
      note: '',
    })
    setFormOpen(true)
  }

  function openEdit(record: Batch) {
    if (!isCollector) {
      message.warning('仅「收果员」账号可以修改批次')
      return
    }
    setEditing(record)
    form.setFieldsValue({
      plotName: record.plotName,
      variety: record.variety,
      harvestDate: dayjs(record.harvestDate),
      fruitWeight: record.fruitWeight,
      note: record.note ?? '',
    })
    setFormOpen(true)
  }

  function openDetail(id: string) {
    setDetailId(id)
    setDetailOpen(true)
  }

  async function handleSubmit(values: BatchFormValues) {
    const payload = {
      plotName: values.plotName.trim(),
      variety: values.variety.trim(),
      harvestDate: values.harvestDate.format('YYYY-MM-DD'),
      fruitWeight: Number(values.fruitWeight),
      note: values.note?.trim() || undefined,
    }
    setSubmitting(true)
    try {
      if (editing) {
        const updated = await api.updateBatch(editing.id, payload)
        message.success(`批次 ${updated.code} 修改已保存，相关缓存已失效`)
      } else {
        const created = await api.createBatch(payload)
        message.success(`批次 ${created.code} 登记成功，状态：待领果`)
      }
      setFormOpen(false)
      listQuery.reload()
      statsQuery.reload()
    } catch (e) {
      message.error(isApiError(e) ? e.message : '保存失败，请重试')
    } finally {
      setSubmitting(false)
    }
  }

  async function switchAccount() {
    await logout()
    navigate('/login', { replace: true })
  }

  const columns: ColumnsType<Batch> = [
    {
      title: '批次号',
      dataIndex: 'code',
      width: 178,
      fixed: 'left',
      render: (code: string, record) => (
        <Button type="link" style={{ padding: 0, fontFamily: 'Consolas, monospace', fontWeight: 600 }} onClick={() => openDetail(record.id)}>
          {code}
        </Button>
      ),
    },
    { title: '地块', dataIndex: 'plotName', width: 130 },
    { title: '品种', dataIndex: 'variety', width: 100 },
    { title: '采收日期', dataIndex: 'harvestDate', width: 110 },
    {
      title: '鲜果重量',
      dataIndex: 'fruitWeight',
      width: 110,
      align: 'right',
      sorter: (a, b) => a.fruitWeight - b.fruitWeight,
      render: (n: number) => <span className="num-cell">{fmtKg(n)}</span>,
    },
    {
      title: '已领 / 剩余',
      key: 'picked',
      width: 150,
      align: 'right',
      render: (_, r) => (
        <span className="num-cell">
          {fmtKg(r.pickedWeight)}
          <span style={{ color: r.remainingWeight > 0 ? '#b45309' : '#999' }}>
            {' '}
            / 余 {fmtKg(r.remainingWeight)}
          </span>
        </span>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 176,
      render: (status: BatchStatus, r) => <BatchStatusTag status={status} review={r.pressing?.review} />,
    },
    { title: '收果员', dataIndex: 'collectorName', width: 100 },
    {
      title: '操作',
      key: 'actions',
      width: 230,
      fixed: 'right',
      render: (_, record) => (
        <Space size={2} wrap={false}>
          <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => openDetail(record.id)}>
            详情
          </Button>
          {isCollector && record.status === 'pending' && (
            <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openEdit(record)}>
              编辑
            </Button>
          )}
          {user?.role === 'mill' && (
            <Button
              type="link"
              size="small"
              icon={<SyncOutlined />}
              onClick={() => navigate(`/pressing?batchId=${record.id}`)}
            >
              领果/榨油
            </Button>
          )}
        </Space>
      ),
    },
  ]

  return (
    <div className="page-stack">
      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Card className="stat-card">
            <Statistic title="批次总数" value={stats?.batchTotal ?? 0} prefix={<ContainerOutlined style={{ color: '#2f7d5b' }} />} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card className="stat-card">
            <Statistic
              title="待领果"
              value={stats?.pendingCount ?? 0}
              valueStyle={{ color: '#d48806' }}
              prefix={<ClockCircleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card className="stat-card">
            <Statistic
              title="榨油中"
              value={stats?.pressingCount ?? 0}
              valueStyle={{ color: '#1677ff' }}
              prefix={<SyncOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card className="stat-card">
            <Statistic
              title="已结算"
              value={stats?.settledCount ?? 0}
              valueStyle={{ color: '#389e0d' }}
              prefix={<CheckCircleOutlined />}
            />
          </Card>
        </Col>
      </Row>

      {!isCollector && (
        <Alert
          type="info"
          showIcon
          message={
            <Space wrap>
              <span>
                当前登录角色为「{user ? ROLE_TEXT[user.role] : ''}」，批次登记 / 编辑仅对收果员开放；
                可切换到收果员演示账号体验。
              </span>
              <Button size="small" icon={<LogoutOutlined />} onClick={switchAccount}>
                切换账号
              </Button>
            </Space>
          }
        />
      )}

      <Card
        className="table-card"
        title={
          <Space wrap>
            <span>鲜果批次列表</span>
            <Tag color="green">共 {listQuery.data?.total ?? 0} 批</Tag>
          </Space>
        }
        extra={
          <Space wrap>
            <Button icon={<ReloadOutlined />} onClick={() => { listQuery.reload(); statsQuery.reload() }}>
              刷新
            </Button>
            <Tooltip title={isCollector ? '登记一个地块的采摘鲜果批次' : '仅收果员角色可登记'}>
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate} disabled={!isCollector}>
                登记鲜果批次
              </Button>
            </Tooltip>
          </Space>
        }
      >
        <Space className="filter-bar" wrap size={[12, 12]} style={{ marginBottom: 16 }}>
          <SelectStatus
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v)
              setPage(1)
            }}
          />
          <Input.Search
            placeholder="搜索批次号 / 地块 / 品种 / 收果员"
            allowClear
            style={{ width: 300, maxWidth: '100%' }}
            defaultValue={keyword}
            onSearch={(v) => {
              setKeyword(v.trim())
              setPage(1)
            }}
            onChange={(e) => {
              if (!e.target.value) {
                setKeyword('')
                setPage(1)
              }
            }}
          />
        </Space>

        <Table<Batch>
          rowKey="id"
          columns={columns}
          dataSource={listQuery.data?.list ?? []}
          loading={listQuery.loading}
          scroll={{ x: 1280 }}
          pagination={{
            current: page,
            pageSize,
            total: listQuery.data?.total ?? 0,
            showSizeChanger: true,
            pageSizeOptions: [10, 20, 50],
            showTotal: (t) => `共 ${t} 条`,
            onChange: (p, ps) => {
              setPage(p)
              setPageSize(ps)
            },
          }}
        />
      </Card>

      {/* 登记 / 编辑弹窗 */}
      <Modal
        title={editing ? `修改批次 ${editing.code}` : '登记鲜果批次'}
        open={formOpen}
        onCancel={() => setFormOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={submitting}
        okText={editing ? '保存修改' : '登记批次'}
        cancelText="取消"
        width={560}
      >
        <Alert
          type="success"
          showIcon
          style={{ marginBottom: 16 }}
          message="批次登记后进入「待领果」状态；榨油坊领果后自动转为「榨油中」。"
        />
        <Form form={form} layout="vertical" onFinish={handleSubmit} requiredMark="optional">
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="plotName"
                label="地块名称"
                rules={[{ required: true, message: '请填写地块名称' }, { max: 30, message: '不超过 30 字' }]}
              >
                <AutoComplete options={plotOptions} placeholder="选择或输入地块" filterOption={(input, opt) => (opt?.value as string).includes(input)} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="variety" label="油茶品种" rules={[{ required: true, message: '请选择品种' }]}>
                <AutoComplete options={VARIETY_OPTIONS} placeholder="选择或输入品种" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={16}>
            <Col span={12}>
              <Form.Item name="harvestDate" label="采收日期" rules={[{ required: true, message: '请选择采收日期' }]}>
                <DatePicker style={{ width: '100%' }} allowClear={false} />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="fruitWeight"
                label="鲜果重量（kg）"
                rules={[
                  { required: true, message: '请填写鲜果重量' },
                  {
                    validator: (_, value) =>
                      value === undefined || value === null || Number(value) > 0
                        ? Promise.resolve()
                        : Promise.reject(new Error('重量必须大于 0')),
                  },
                ]}
              >
                <InputNumber min={0.1} max={100000} step={1} precision={1} style={{ width: '100%' }} placeholder="如 1200" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={3} maxLength={200} showCount placeholder="如果实品相、采摘天气、运输说明等" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 详情抽屉 */}
      <Drawer
        title={detail ? `批次详情 · ${detail.code}` : '批次详情'}
        width={600}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        destroyOnHidden
        extra={
          detail?.settlementId ? (
            <Button
              type="primary"
              onClick={() => {
                setDetailOpen(false)
                navigate(`/settlements?settlementId=${detail.settlementId}`)
              }}
            >
              查看结算单
            </Button>
          ) : null
        }
      >
        <Spin spinning={detailQuery.loading}>
          {detail && (
            <div className="detail-stack">
              <div style={{ marginBottom: 16 }}>
                <BatchStatusTag status={detail.status} review={detail.pressing?.review} />
              </div>
              <Descriptions bordered size="small" column={2}>
                <Descriptions.Item label="批次号" span={2}>
                  <span className="mono">{detail.code}</span>
                </Descriptions.Item>
                <Descriptions.Item label="地块">{detail.plotName}</Descriptions.Item>
                <Descriptions.Item label="品种">{detail.variety}</Descriptions.Item>
                <Descriptions.Item label="采收日期">{detail.harvestDate}</Descriptions.Item>
                <Descriptions.Item label="收果员">{detail.collectorName}</Descriptions.Item>
                <Descriptions.Item label="鲜果重量">{fmtKg(detail.fruitWeight)}</Descriptions.Item>
                <Descriptions.Item label="累计已领">{fmtKg(detail.pickedWeight)}</Descriptions.Item>
                <Descriptions.Item label="剩余可领">
                  <span style={{ color: detail.remainingWeight > 0 ? '#b45309' : '#999', fontWeight: 600 }}>
                    {fmtKg(detail.remainingWeight)}
                  </span>
                </Descriptions.Item>
                <Descriptions.Item label="登记时间" span={2}>
                  {fmtDateTime(detail.createdAt)}
                </Descriptions.Item>
                {detail.note && (
                  <Descriptions.Item label="备注" span={2}>
                    {detail.note}
                  </Descriptions.Item>
                )}
              </Descriptions>

              <Card size="small" title={`领果记录（${detail.pickups.length}）`} style={{ marginTop: 16 }}>
                {detail.pickups.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无领果记录，批次仍在待领果" />
                ) : (
                  <Timeline
                    items={detail.pickups.map((p) => ({
                      color: 'green',
                      children: (
                        <div>
                          <div style={{ fontWeight: 600 }}>
                            领果 {fmtKg(p.quantity)}
                            <Tag color="green" style={{ marginInlineStart: 8 }}>
                              {p.operatorName}
                            </Tag>
                          </div>
                          <div className="muted small">{fmtDateTime(p.at)}</div>
                          {p.note && <div className="small">{p.note}</div>}
                        </div>
                      ),
                    }))}
                  />
                )}
              </Card>

              <Card size="small" title="出油与等级" style={{ marginTop: 16 }}>
                {!detail.pressing ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未登记出油信息（需榨油坊记账员操作）" />
                ) : (
                  <div className="detail-stack">
                    {detail.pressing.review && (
                      <Alert
                        type="warning"
                        showIcon
                        message="出油率超出合理区间（4%–15%），已标黄待复核"
                        description={detail.pressing.note || '请核对出油量与累计领果量口径'}
                      />
                    )}
                    <Descriptions bordered size="small" column={2}>
                      <Descriptions.Item label="出油量">{fmtKg(detail.pressing.oilOutput)}</Descriptions.Item>
                      <Descriptions.Item label="出油率">
                        <YieldRateCell rate={detail.pressing.yieldRate} review={detail.pressing.review} />
                      </Descriptions.Item>
                      <Descriptions.Item label="油品等级">
                        <GradeTag grade={detail.pressing.grade} />
                      </Descriptions.Item>
                      <Descriptions.Item label="登记人">{detail.pressing.operatorName}</Descriptions.Item>
                      <Descriptions.Item label="登记时间" span={2}>
                        {fmtDateTime(detail.pressing.at)}
                      </Descriptions.Item>
                      {detail.pressing.note && (
                        <Descriptions.Item label="备注" span={2}>
                          {detail.pressing.note}
                        </Descriptions.Item>
                      )}
                    </Descriptions>
                  </div>
                )}
              </Card>
            </div>
          )}
        </Spin>
      </Drawer>
    </div>
  )
}

/** 状态筛选下拉（本页内联，避免再多一个文件） */
function SelectStatus({ value, onChange }: { value?: BatchStatus; onChange: (v: BatchStatus | undefined) => void }) {
  return (
    <Select
      allowClear
      placeholder="批次状态"
      style={{ width: 150 }}
      value={value}
      onChange={onChange}
      options={(Object.keys(BATCH_STATUS_TEXT) as BatchStatus[]).map((k) => ({
        value: k,
        label: (
          <span>
            <Tag color={k === 'pending' ? 'orange' : k === 'pressing' ? 'blue' : 'green'} style={{ marginInlineEnd: 6 }}>
              {BATCH_STATUS_TEXT[k]}
            </Tag>
          </span>
        ),
      }))}
    />
  )
}
