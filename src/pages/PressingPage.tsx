import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import {
  Card,
  Table,
  Button,
  Space,
  Tag,
  Modal,
  Form,
  Input,
  InputNumber,
  Select,
  Drawer,
  Descriptions,
  Timeline,
  Alert,
  Steps,
  Tooltip,
  App as AntdApp,
  Empty,
  Segmented,
  Row,
  Col,
  Spin,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  ExperimentOutlined,
  EyeOutlined,
  WarningFilled,
  InboxOutlined,
  FireOutlined,
  LogoutOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import { api } from '../api/client'
import { isApiError, type ApiError } from '../api/http'
import { useApi } from '../hooks/useApi'
import { useAuth } from '../auth/AuthContext'
import { API_CONTRACT } from '../api/generated/contract-types'
import type { Batch, BatchStatus, OilGrade } from '../api/generated/contract-types'
import { BatchStatusTag, GradeTag, YieldRateCell, ROLE_TEXT } from '../components/StatusTags'
import { fmtDateTime, fmtKg, fmtPercent } from '../utils/format'

const YIELD_MIN = API_CONTRACT.constants.oilYieldMin
const YIELD_MAX = API_CONTRACT.constants.oilYieldMax
const GRADES: OilGrade[] = ['一级', '二级', '三级']

type StatusTab = BatchStatus | 'all'

interface PickupFormValues {
  quantity: number
  note?: string
}
interface PressingFormValues {
  oilOutput: number
  grade: OilGrade
  note?: string
}

export default function PressingPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, logout } = useAuth()
  const { message } = AntdApp.useApp()
  const isMill = user?.role === 'mill'

  const [tab, setTab] = useState<StatusTab>('all')
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const [pickupTarget, setPickupTarget] = useState<Batch | null>(null)
  const [pickupOpen, setPickupOpen] = useState(false)
  const [pickupSubmitting, setPickupSubmitting] = useState(false)
  const [pickupServerError, setPickupServerError] = useState<string | null>(null)
  const [pickupForm] = Form.useForm<PickupFormValues>()

  const [pressingTarget, setPressingTarget] = useState<Batch | null>(null)
  const [pressingOpen, setPressingOpen] = useState(false)
  const [pressingSubmitting, setPressingSubmitting] = useState(false)
  const [pressingForm] = Form.useForm<PressingFormValues>()
  const watchOil = Form.useWatch('oilOutput', pressingForm)
  const watchGrade = Form.useWatch('grade', pressingForm)

  const [detailId, setDetailId] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)

  const statusParam = tab === 'all' ? undefined : tab
  const listQuery = useApi(
    () => api.batchList({ status: statusParam, keyword: keyword || undefined, page, pageSize }),
    [statusParam, keyword, page, pageSize],
  )
  const priceQuery = useApi(() => api.gradePrices(), [])
  const detailQuery = useApi(() => (detailId ? api.batchDetail(detailId) : Promise.resolve(null)), [detailId], {
    enabled: detailId !== null,
  })
  const detail = detailQuery.data ?? null

  const priceMap = useMemo(() => {
    const m = new Map<OilGrade, number>()
    ;(priceQuery.data?.prices ?? []).forEach((p) => m.set(p.grade, p.unitPrice))
    return m
  }, [priceQuery.data])

  // 从批次登记页跳转 ?batchId=xxx 时打开详情
  useEffect(() => {
    const bid = searchParams.get('batchId')
    if (bid) {
      setDetailId(bid)
      setDetailOpen(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function switchAccount() {
    await logout()
    navigate('/login', { replace: true })
  }

  function openPickup(record: Batch) {
    if (!isMill) {
      message.warning('仅「榨油坊记账员」账号可以登记领果，请切换账号')
      return
    }
    if (record.status === 'settled') {
      message.warning('该批次已结算，不能再领果')
      return
    }
    setPickupServerError(null)
    setPickupTarget(record)
    pickupForm.setFieldsValue({ quantity: undefined, note: '' })
    setPickupOpen(true)
  }

  function openPressing(record: Batch) {
    if (!isMill) {
      message.warning('仅「榨油坊记账员」账号可以登记出油信息，请切换账号')
      return
    }
    if (record.status === 'settled') {
      message.warning('该批次已结算，出油记录不可修改')
      return
    }
    if (record.pickedWeight <= 0) {
      message.error('该批次尚未领果，请先登记领果')
      openPickup(record)
      return
    }
    setPressingTarget(record)
    pressingForm.setFieldsValue({
      oilOutput: record.pressing?.oilOutput,
      grade: record.pressing?.grade ?? '二级',
      note: record.pressing?.note ?? '',
    })
    setPressingOpen(true)
  }

  async function submitPickup(values: PickupFormValues) {
    if (!pickupTarget) return
    setPickupSubmitting(true)
    setPickupServerError(null)
    try {
      const updated = await api.pickupBatch(pickupTarget.id, {
        quantity: Number(values.quantity),
        note: values.note?.trim() || undefined,
      })
      message.success(
        `领果 ${fmtKg(values.quantity)} 登记成功；批次 ${updated.code} 剩余可领 ${fmtKg(updated.remainingWeight)}`,
      )
      setPickupOpen(false)
      listQuery.reload()
    } catch (e) {
      const err = e as ApiError
      if (isApiError(e) && err.code === 'QUANTITY_EXCEEDED' && err.details) {
        const d = err.details as { remaining: number; fruitWeight: number; pickedWeight: number; requested: number }
        setPickupServerError(
          `领果被拦截：申请 ${fmtKg(d.requested)}，但批次总重 ${fmtKg(d.fruitWeight)}、已领 ${fmtKg(
            d.pickedWeight,
          )}、剩余可领仅 ${fmtKg(d.remaining)}。请修改数量。`,
        )
      } else {
        setPickupServerError(isApiError(e) ? e.message : '领果登记失败')
      }
    } finally {
      setPickupSubmitting(false)
    }
  }

  const liveRate = useMemo(() => {
    const oil = Number(watchOil)
    if (!pressingTarget || !oil || oil <= 0 || pressingTarget.pickedWeight <= 0) return null
    return oil / pressingTarget.pickedWeight
  }, [watchOil, pressingTarget])
  const rateOutOfRange = liveRate !== null && (liveRate < YIELD_MIN || liveRate > YIELD_MAX)

  async function submitPressing(values: PressingFormValues) {
    if (!pressingTarget) return
    setPressingSubmitting(true)
    try {
      const updated = await api.registerPressing(pressingTarget.id, {
        oilOutput: Number(values.oilOutput),
        grade: values.grade,
        note: values.note?.trim() || undefined,
      })
      if (updated.pressing?.review) {
        message.warning(
          `出油登记成功，但出油率 ${fmtPercent(updated.pressing.yieldRate, 2)} 超出合理区间（4%–15%），已标黄待复核`,
          6,
        )
      } else {
        message.success(
          `出油登记成功：出油 ${fmtKg(updated.pressing!.oilOutput)}，出油率 ${fmtPercent(
            updated.pressing!.yieldRate,
            2,
          )}，等级「${updated.pressing!.grade}」`,
        )
      }
      setPressingOpen(false)
      listQuery.reload()
    } catch (e) {
      message.error(isApiError(e) ? e.message : '出油登记失败')
    } finally {
      setPressingSubmitting(false)
    }
  }

  const columns: ColumnsType<Batch> = [
    {
      title: '批次号',
      dataIndex: 'code',
      width: 178,
      fixed: 'left',
      render: (code: string, r) => (
        <Button
          type="link"
          style={{ padding: 0, fontFamily: 'Consolas, monospace', fontWeight: 600 }}
          onClick={() => {
            setDetailId(r.id)
            setDetailOpen(true)
          }}
        >
          {code}
        </Button>
      ),
    },
    { title: '地块', dataIndex: 'plotName', width: 120 },
    { title: '状态', dataIndex: 'status', width: 176, render: (s: BatchStatus, r) => <BatchStatusTag status={s} review={r.pressing?.review} /> },
    { title: '批次重量', dataIndex: 'fruitWeight', width: 100, align: 'right', render: (n: number) => <span className="num-cell">{fmtKg(n)}</span> },
    { title: '已领', dataIndex: 'pickedWeight', width: 100, align: 'right', render: (n: number) => <span className="num-cell">{fmtKg(n)}</span> },
    {
      title: '剩余可领',
      dataIndex: 'remainingWeight',
      width: 110,
      align: 'right',
      render: (n: number) => (
        <span className="num-cell" style={{ color: n > 0 ? '#b45309' : '#999', fontWeight: n > 0 ? 700 : 400 }}>
          {fmtKg(n)}
        </span>
      ),
    },
    {
      title: '领果次数',
      key: 'pickupCount',
      width: 90,
      align: 'center',
      render: (_, r) => <Tag>{r.pickups.length} 次</Tag>,
    },
    {
      title: '出油信息（出油量 / 出油率 / 等级）',
      key: 'pressing',
      width: 260,
      render: (_, r) =>
        r.pressing ? (
          <Space size={8} wrap>
            <span className="num-cell" style={{ fontWeight: 600 }}>{fmtKg(r.pressing.oilOutput)}</span>
            <YieldRateCell rate={r.pressing.yieldRate} review={r.pressing.review} />
            <GradeTag grade={r.pressing.grade} />
          </Space>
        ) : (
          <span className="muted">未登记出油</span>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      width: 250,
      fixed: 'right',
      render: (_, r) => {
        const settled = r.status === 'settled'
        return (
          <Space size={2} wrap={false}>
            <Tooltip title={!isMill ? '仅记账员可操作' : settled ? '已结算' : '按批次登记领果'}>
              <Button
                type="link"
                size="small"
                icon={<InboxOutlined />}
                disabled={!isMill || settled}
                onClick={() => openPickup(r)}
              >
                领果
              </Button>
            </Tooltip>
            <Tooltip title={!isMill ? '仅记账员可操作' : settled ? '已结算' : r.pickedWeight <= 0 ? '请先领果' : '登记出油率与等级'}>
              <Button
                type="link"
                size="small"
                icon={<FireOutlined />}
                disabled={!isMill || settled || r.pickedWeight <= 0}
                onClick={() => openPressing(r)}
              >
                出油登记
              </Button>
            </Tooltip>
            <Button
              type="link"
              size="small"
              icon={<EyeOutlined />}
              onClick={() => {
                setDetailId(r.id)
                setDetailOpen(true)
              }}
            >
              详情
            </Button>
          </Space>
        )
      },
    },
  ]

  return (
    <div className="page-stack">
      <Card className="workflow-card">
        <Steps
          responsive
          current={0}
          items={[
            { title: '批次登记', description: '收果员 · 地块鲜果' },
            { title: '按批领果', description: '记账员 · 重量拦截' },
            { title: '出油登记', description: '出油率 · 等级复核' },
            { title: '结算出单', description: '理事长 · 金额核算' },
          ]}
        />
      </Card>

      {!isMill && (
        <Alert
          type="info"
          showIcon
          message={
            <Space wrap>
              <span>
                当前登录角色为「{user ? ROLE_TEXT[user.role] : ''}」，领果与出油登记仅对榨油坊记账员开放；
                可切换到记账员演示账号体验。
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
            <span>榨油工序批次</span>
            <Tag color="blue">共 {listQuery.data?.total ?? 0} 批</Tag>
          </Space>
        }
        extra={
          <Button
            icon={<ReloadOutlined />}
            onClick={() => {
              listQuery.reload()
              priceQuery.reload()
            }}
          >
            刷新
          </Button>
        }
      >
        <Space className="filter-bar" wrap size={[12, 12]} style={{ marginBottom: 16, width: '100%', justifyContent: 'space-between' }}>
          <Segmented
            value={tab}
            onChange={(v) => {
              setTab(v as StatusTab)
              setPage(1)
            }}
            options={[
              { label: '全部', value: 'all' },
              { label: '待领果', value: 'pending' },
              { label: '榨油中', value: 'pressing' },
              { label: '已结算', value: 'settled' },
            ]}
          />
          <Input.Search
            placeholder="搜索批次号 / 地块 / 品种"
            allowClear
            style={{ width: 280, maxWidth: '100%' }}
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
          scroll={{ x: 1400 }}
          rowClassName={(r) => (r.pressing?.review ? 'review-row' : '')}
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

      {/* 领果登记弹窗 */}
      <Modal
        title={pickupTarget ? `按批次领果 · ${pickupTarget.code}` : '领果登记'}
        open={pickupOpen}
        onCancel={() => setPickupOpen(false)}
        onOk={() => pickupForm.submit()}
        confirmLoading={pickupSubmitting}
        okText="确认领果"
        cancelText="取消"
        width={560}
      >
        {pickupTarget && (
          <div className="detail-stack">
            <Alert
              type="info"
              showIcon
              message={
                <Space wrap size={[8, 4]}>
                  <span>批次总重 <b>{fmtKg(pickupTarget.fruitWeight)}</b></span>
                  <span>已领 <b>{fmtKg(pickupTarget.pickedWeight)}</b></span>
                  <span style={{ color: '#b45309' }}>
                    剩余可领 <b style={{ fontSize: 16 }}>{fmtKg(pickupTarget.remainingWeight)}</b>
                  </span>
                </Space>
              }
            />
            {pickupServerError && (
              <Alert
                type="error"
                showIcon
                icon={<WarningFilled />}
                message="领果数量被拦截"
                description={pickupServerError}
              />
            )}
            <Form form={pickupForm} layout="vertical" onFinish={submitPickup} requiredMark="optional">
              <Form.Item
                name="quantity"
                label="本次领果数量（kg）"
                rules={[
                  { required: true, message: '请填写领果数量' },
                  {
                    validator: (_, value) => {
                      const n = Number(value)
                      if (value === undefined || value === null || Number.isNaN(n)) return Promise.reject(new Error('请填写数字'))
                      if (n <= 0) return Promise.reject(new Error('领果数量必须大于 0'))
                      if (n > pickupTarget.remainingWeight + 1e-6) {
                        return Promise.reject(
                          new Error(
                            `超出批次剩余可领量：剩余可领 ${fmtKg(pickupTarget.remainingWeight)}（批次总重 ${fmtKg(
                              pickupTarget.fruitWeight,
                            )}，已领 ${fmtKg(pickupTarget.pickedWeight)}）`,
                          ),
                        )
                      }
                      return Promise.resolve()
                    },
                  },
                ]}
              >
                <InputNumber
                  min={0.1}
                  step={1}
                  precision={1}
                  style={{ width: '100%' }}
                  placeholder={`本次领果数量；剩余可领 ${pickupTarget.remainingWeight} kg，超出将被拦截`}
                />
              </Form.Item>
              <Form.Item name="note" label="备注（车次 / 用途等）">
                <Input.TextArea rows={2} maxLength={200} placeholder="如：第一车、试榨投料" />
              </Form.Item>
            </Form>
          </div>
        )}
      </Modal>

      {/* 出油登记弹窗 */}
      <Modal
        title={pressingTarget ? `出油登记 · ${pressingTarget.code}` : '出油登记'}
        open={pressingOpen}
        onCancel={() => setPressingOpen(false)}
        onOk={() => pressingForm.submit()}
        confirmLoading={pressingSubmitting}
        okText="提交出油信息"
        cancelText="取消"
        width={600}
      >
        {pressingTarget && (
          <div className="detail-stack">
            <Alert
              type="info"
              showIcon
              message={
                <Space wrap size={[8, 4]}>
                  <span>投料基数（累计领果）：<b>{fmtKg(pressingTarget.pickedWeight)}</b></span>
                  <span>
                    合理出油率区间：<b>4%–15%</b>
                  </span>
                </Space>
              }
            />
            <Form form={pressingForm} layout="vertical" onFinish={submitPressing} requiredMark="optional">
              <RowLike>
                <Form.Item
                  name="oilOutput"
                  label="出油量（kg）"
                  rules={[
                    { required: true, message: '请填写出油量' },
                    {
                      validator: (_, value) =>
                        value === undefined || value === null || Number(value) <= 0
                          ? Promise.reject(new Error('出油量必须大于 0'))
                          : Promise.resolve(),
                    },
                  ]}
                >
                  <InputNumber min={0.1} max={100000} step={0.1} precision={2} style={{ width: '100%' }} placeholder="如 132" />
                </Form.Item>
                <Form.Item name="grade" label="油品等级" rules={[{ required: true, message: '请选择油品等级' }]}>
                  <Select
                    options={GRADES.map((g) => ({
                      value: g,
                      label: `${g}${priceMap.get(g) ? `（等级结算价 ¥${priceMap.get(g)}/kg）` : ''}`,
                    }))}
                  />
                </Form.Item>
              </RowLike>

              <div
                className={`yield-live ${rateOutOfRange ? 'yield-live-warn' : 'yield-live-ok'}`}
                style={{ marginBottom: 16 }}
              >
                <span>实时出油率（出油量 ÷ 累计领果）</span>
                <span className="yield-live-value">
                  {liveRate === null ? '—' : fmtPercent(liveRate, 2)}
                  {rateOutOfRange && <WarningFilled style={{ marginInlineStart: 8 }} />}
                </span>
              </div>

              {rateOutOfRange && (
                <Alert
                  type="warning"
                  showIcon
                  icon={<WarningFilled />}
                  style={{ marginBottom: 16 }}
                  message={`出油率 ${fmtPercent(liveRate!, 2)} 超出合理区间 4%–15%，请标黄复核`}
                  description="请核对出油量与领果重量口径（是否把茶籽/干果重量与鲜果重量混用）。确认无误仍可提交，批次将标记「待复核」，理事长结算时会看到黄色提示。"
                />
              )}

              <Form.Item name="note" label="备注">
                <Input.TextArea rows={2} maxLength={200} placeholder="压榨遍数、油品色泽气味、异常说明等" />
              </Form.Item>
            </Form>
          </div>
        )}
      </Modal>

      {/* 批次详情抽屉 */}
      <Drawer
        title={detail ? `工序详情 · ${detail.code}` : '工序详情'}
        width={580}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        destroyOnHidden
      >
        <SpinWrapper loading={detailQuery.loading}>
          {detail && (
            <div className="detail-stack">
              <BatchStatusTag status={detail.status} review={detail.pressing?.review} />
              <Descriptions bordered size="small" column={2}>
                <Descriptions.Item label="地块">{detail.plotName}</Descriptions.Item>
                <Descriptions.Item label="品种">{detail.variety}</Descriptions.Item>
                <Descriptions.Item label="批次重量">{fmtKg(detail.fruitWeight)}</Descriptions.Item>
                <Descriptions.Item label="剩余可领">{fmtKg(detail.remainingWeight)}</Descriptions.Item>
              </Descriptions>
              <Card size="small" title={`领果记录（${detail.pickups.length}）`}>
                {detail.pickups.length === 0 ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未领果" />
                ) : (
                  <Timeline
                    items={detail.pickups.map((p) => ({
                      color: 'green',
                      children: (
                        <div>
                          <b>领果 {fmtKg(p.quantity)}</b>
                          <Tag color="green" style={{ marginInlineStart: 8 }}>{p.operatorName}</Tag>
                          <div className="muted small">{fmtDateTime(p.at)}</div>
                          {p.note && <div className="small">{p.note}</div>}
                        </div>
                      ),
                    }))}
                  />
                )}
              </Card>
              <Card size="small" title="出油登记">
                {!detail.pressing ? (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未登记出油" />
                ) : (
                  <div className="detail-stack">
                    {detail.pressing.review && (
                      <Alert type="warning" showIcon message="出油率异常，已标黄待复核" />
                    )}
                    <Descriptions bordered size="small" column={2}>
                      <Descriptions.Item label="出油量">{fmtKg(detail.pressing.oilOutput)}</Descriptions.Item>
                      <Descriptions.Item label="出油率">
                        <YieldRateCell rate={detail.pressing.yieldRate} review={detail.pressing.review} />
                      </Descriptions.Item>
                      <Descriptions.Item label="等级"><GradeTag grade={detail.pressing.grade} /></Descriptions.Item>
                      <Descriptions.Item label="登记人">{detail.pressing.operatorName}</Descriptions.Item>
                    </Descriptions>
                  </div>
                )}
              </Card>
            </div>
          )}
        </SpinWrapper>
      </Drawer>
    </div>
  )
}

/** 弹窗内两列表单布局 */
function RowLike({ children }: { children: ReactNode }) {
  return (
    <Row gutter={16}>
      {Array.isArray(children) ? (
        children.map((c, i) => <Col span={12} key={i}>{c}</Col>)
      ) : (
        <Col span={24}>{children}</Col>
      )}
    </Row>
  )
}

function SpinWrapper({ loading, children }: { loading: boolean; children: ReactNode }) {
  return <Spin spinning={loading}>{children}</Spin>
}
