import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import {
  Row,
  Col,
  Card,
  Table,
  Button,
  Space,
  Tag,
  Modal,
  Input,
  InputNumber,
  Select,
  Alert,
  Statistic,
  App as AntdApp,
  Tooltip,
  Descriptions,
  Divider,
  Empty,
  Spin,
} from 'antd'
import type { ColumnsType } from 'antd/es/table'
import {
  AccountBookOutlined,
  PlusOutlined,
  ReloadOutlined,
  PrinterOutlined,
  SettingOutlined,
  DownloadOutlined,
  LogoutOutlined,
  WarningFilled,
  MoneyCollectOutlined,
  FileDoneOutlined,
} from '@ant-design/icons'
import { api } from '../api/client'
import { isApiError } from '../api/http'
import { useApi } from '../hooks/useApi'
import { useAuth } from '../auth/AuthContext'
import type { Batch, OilGrade, Settlement } from '../api/generated/contract-types'
import { GradeTag, YieldRateCell, ROLE_TEXT } from '../components/StatusTags'
import { fmtDateTime, fmtKg, fmtMoney, fmtPercent, toChineseAmount, round2 } from '../utils/format'
import { printSettlement, exportSettlementsCsv } from '../utils/doc'

const GRADES: OilGrade[] = ['一级', '二级', '三级']

export default function SettlementPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { user, logout } = useAuth()
  const { message } = AntdApp.useApp()
  const isChairman = user?.role === 'chairman'

  const [gradeFilter, setGradeFilter] = useState<OilGrade | undefined>(undefined)
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const [sheet, setSheet] = useState<Settlement | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  const [createOpen, setCreateOpen] = useState(false)
  const [createLoading, setCreateLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [eligible, setEligible] = useState<Batch[]>([])
  const [selectedBatchId, setSelectedBatchId] = useState<string | undefined>(undefined)
  const [unitPrice, setUnitPrice] = useState<number | undefined>(undefined)

  const [priceOpen, setPriceOpen] = useState(false)
  const [priceSaving, setPriceSaving] = useState(false)
  const [priceDraft, setPriceDraft] = useState<Record<OilGrade, number>>({ 一级: 168, 二级: 128, 三级: 96 })

  const [exporting, setExporting] = useState(false)

  const listQuery = useApi(
    () => api.settlementList({ grade: gradeFilter, keyword: keyword || undefined, page, pageSize }),
    [gradeFilter, keyword, page, pageSize],
  )
  const statsQuery = useApi(() => api.batchStats(), [])
  const priceQuery = useApi(() => api.gradePrices(), [])

  const urlSettlementId = searchParams.get('settlementId')
  const urlSheetQuery = useApi(
    () => (urlSettlementId ? api.settlementDetail(urlSettlementId) : Promise.resolve(null)),
    [urlSettlementId],
    { enabled: !!urlSettlementId },
  )
  useEffect(() => {
    if (urlSheetQuery.data) {
      setSheet(urlSheetQuery.data)
      setSheetOpen(true)
    }
  }, [urlSheetQuery.data])

  const priceMap = useMemo(() => {
    const m = new Map<OilGrade, number>()
    ;(priceQuery.data?.prices ?? []).forEach((p) => m.set(p.grade, p.unitPrice))
    return m
  }, [priceQuery.data])

  const selectedBatch = useMemo(
    () => eligible.find((b) => b.id === selectedBatchId) ?? null,
    [eligible, selectedBatchId],
  )
  const computedAmount = useMemo(() => {
    if (!selectedBatch?.pressing || !unitPrice || unitPrice <= 0) return null
    return round2(selectedBatch.pressing.oilOutput * unitPrice)
  }, [selectedBatch, unitPrice])

  async function switchAccount() {
    await logout()
    navigate('/login', { replace: true })
  }

  async function openCreate() {
    if (!isChairman) {
      message.warning('仅「理事长」账号可以出具结算单，请切换账号')
      return
    }
    setCreateOpen(true)
    setCreateLoading(true)
    setSelectedBatchId(undefined)
    setUnitPrice(undefined)
    try {
      const res = await api.batchList({ status: 'pressing', page: 1, pageSize: 100 })
      setEligible(res.list.filter((b) => b.pressing && !b.settlementId))
    } catch (e) {
      message.error(isApiError(e) ? e.message : '加载可结算批次失败')
    } finally {
      setCreateLoading(false)
    }
  }

  function onSelectBatch(id: string) {
    setSelectedBatchId(id)
    const b = eligible.find((x) => x.id === id)
    if (b?.pressing) {
      setUnitPrice(priceMap.get(b.pressing.grade) ?? undefined)
    }
  }

  async function submitSettlement() {
    if (!selectedBatch || !selectedBatch.pressing) {
      message.warning('请选择需要结算的批次')
      return
    }
    if (!unitPrice || unitPrice <= 0) {
      message.warning('请填写有效的等级单价')
      return
    }
    setSubmitting(true)
    try {
      const s = await api.createSettlement({ batchId: selectedBatch.id, unitPrice: round2(unitPrice) })
      message.success(`结算单 ${s.code} 已出具，金额 ${fmtMoney(s.amount)}；批次状态已变为「已结算」`)
      setCreateOpen(false)
      listQuery.reload()
      statsQuery.reload()
      setSheet(s)
      setSheetOpen(true)
    } catch (e) {
      message.error(isApiError(e) ? e.message : '出具结算单失败')
    } finally {
      setSubmitting(false)
    }
  }

  function openPriceSettings() {
    if (!isChairman) {
      message.warning('仅理事长可以调整等级价')
      return
    }
    const draft = { ...priceDraft }
    ;(priceQuery.data?.prices ?? []).forEach((p) => {
      draft[p.grade] = p.unitPrice
    })
    setPriceDraft(draft)
    setPriceOpen(true)
  }

  async function savePrices() {
    setPriceSaving(true)
    try {
      await api.updateGradePrices({
        prices: GRADES.map((g) => ({ grade: g, unitPrice: round2(Number(priceDraft[g])) })),
      })
      message.success('等级价格已保存，价格缓存已失效')
      setPriceOpen(false)
      priceQuery.reload()
    } catch (e) {
      message.error(isApiError(e) ? e.message : '保存等级价失败')
    } finally {
      setPriceSaving(false)
    }
  }

  async function handleExportCsv() {
    setExporting(true)
    try {
      const res = await api.settlementList({
        grade: gradeFilter,
        keyword: keyword || undefined,
        page: 1,
        pageSize: 100,
      })
      if (res.list.length === 0) {
        message.warning('当前筛选条件下没有可导出的结算单')
        return
      }
      exportSettlementsCsv(res.list)
      message.success(`已导出 ${res.list.length} 条结算单`)
    } catch (e) {
      message.error(isApiError(e) ? e.message : '导出失败')
    } finally {
      setExporting(false)
    }
  }

  const columns: ColumnsType<Settlement> = [
    {
      title: '结算单号',
      dataIndex: 'code',
      width: 180,
      fixed: 'left',
      render: (code: string, r) => (
        <Button
          type="link"
          style={{ padding: 0, fontFamily: 'Consolas, monospace', fontWeight: 700 }}
          onClick={() => {
            setSheet(r)
            setSheetOpen(true)
          }}
        >
          {code}
        </Button>
      ),
    },
    { title: '批次号', dataIndex: 'batchCode', width: 170, render: (c: string) => <span className="mono">{c}</span> },
    { title: '地块', dataIndex: 'plotName', width: 120 },
    {
      title: '出油量',
      dataIndex: 'oilOutput',
      width: 100,
      align: 'right',
      render: (n: number) => <span className="num-cell">{fmtKg(n)}</span>,
    },
    {
      title: '出油率',
      dataIndex: 'yieldRate',
      width: 110,
      render: (rate: number, r) => <YieldRateCell rate={rate} review={r.review} />,
    },
    { title: '等级', dataIndex: 'grade', width: 80, render: (g: OilGrade) => <GradeTag grade={g} /> },
    {
      title: '单价(元/kg)',
      dataIndex: 'unitPrice',
      width: 110,
      align: 'right',
      render: (n: number) => <span className="num-cell">{fmtMoney(n, false)}</span>,
    },
    {
      title: '结算金额',
      dataIndex: 'amount',
      width: 140,
      align: 'right',
      sorter: (a, b) => a.amount - b.amount,
      render: (n: number) => <span className="amount-text">{fmtMoney(n)}</span>,
    },
    { title: '理事长', dataIndex: 'chairmanName', width: 90 },
    {
      title: '结算时间',
      dataIndex: 'settledAt',
      width: 160,
      render: (iso: string) => <span className="small">{fmtDateTime(iso)}</span>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 170,
      fixed: 'right',
      render: (_, r) => (
        <Space size={2}>
          <Button
            type="link"
            size="small"
            icon={<FileDoneOutlined />}
            onClick={() => {
              setSheet(r)
              setSheetOpen(true)
            }}
          >
            结算单
          </Button>
          <Button type="link" size="small" icon={<PrinterOutlined />} onClick={() => printSettlement(r)}>
            打印
          </Button>
        </Space>
      ),
    },
  ]

  return (
    <div className="page-stack">
      <Row gutter={[16, 16]}>
        <Col xs={12} md={8}>
          <Card className="stat-card">
            <Statistic
              title="已出具结算单"
              value={statsQuery.data?.settledCount ?? listQuery.data?.total ?? 0}
              prefix={<AccountBookOutlined style={{ color: '#2f7d5b' }} />}
              suffix="张"
            />
          </Card>
        </Col>
        <Col xs={12} md={8}>
          <Card className="stat-card">
            <Statistic
              title="结算金额合计"
              value={statsQuery.data?.amountTotal ?? 0}
              precision={2}
              prefix={<MoneyCollectOutlined style={{ color: '#b45309' }} />}
              formatter={(v) => `¥ ${Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`}
            />
          </Card>
        </Col>
        <Col xs={12} md={8}>
          <Card className="stat-card">
            <Statistic
              title="累计出油（已结算批次）"
              value={statsQuery.data?.oilTotal ?? 0}
              precision={1}
              suffix="kg"
              prefix={<FileDoneOutlined style={{ color: '#1677ff' }} />}
            />
          </Card>
        </Col>
      </Row>

      {!isChairman && (
        <Alert
          type="info"
          showIcon
          message={
            <Space wrap>
              <span>
                当前登录角色为「{user ? ROLE_TEXT[user.role] : ''}」，出具结算单 / 调整等级价仅对理事长开放；
                可切换到理事长演示账号体验（列表与结算单仍可查看、打印）。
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
            <span>结算单台账</span>
            <Tag color="gold">共 {listQuery.data?.total ?? 0} 张</Tag>
          </Space>
        }
        extra={
          <Space wrap>
            <Button icon={<DownloadOutlined />} loading={exporting} onClick={handleExportCsv}>
              导出 CSV
            </Button>
            <Button icon={<SettingOutlined />} onClick={openPriceSettings} disabled={!isChairman}>
              等级价设置
            </Button>
            <Button icon={<ReloadOutlined />} onClick={() => { listQuery.reload(); statsQuery.reload() }}>
              刷新
            </Button>
            <Tooltip title={isChairman ? '为已出油、未结算的批次出具结算单' : '仅理事长角色可出具'}>
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate} disabled={!isChairman}>
                出具结算单
              </Button>
            </Tooltip>
          </Space>
        }
      >
        <Space className="filter-bar" wrap size={[12, 12]} style={{ marginBottom: 16 }}>
          <Select
            allowClear
            placeholder="油品等级"
            style={{ width: 140 }}
            value={gradeFilter}
            onChange={(v) => {
              setGradeFilter(v)
              setPage(1)
            }}
            options={GRADES.map((g) => ({ value: g, label: <GradeTag grade={g} /> }))}
          />
          <Input.Search
            placeholder="搜索单号 / 批次号 / 地块 / 人员"
            allowClear
            style={{ width: 320, maxWidth: '100%' }}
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

        <Table<Settlement>
          rowKey="id"
          columns={columns}
          dataSource={listQuery.data?.list ?? []}
          loading={listQuery.loading}
          scroll={{ x: 1500 }}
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

      {/* 出具结算单弹窗 */}
      <Modal
        title="出具结算单"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={submitSettlement}
        confirmLoading={submitting}
        okText="确认出具结算单"
        cancelText="取消"
        width={640}
      >
        <SpinLike loading={createLoading}>
          <div className="detail-stack">
            <Alert
              type="info"
              showIcon
              message="结算金额 = 出油量 × 油品等级单价；单价默认取等级价设置，理事长可在出具时调整。"
            />
            <div>
              <div className="form-label">选择待结算批次（已登记出油且未结算）</div>
              <Select
                showSearch
                placeholder={eligible.length === 0 ? '没有可结算批次（先在榨油工序登记出油）' : '选择批次'}
                style={{ width: '100%' }}
                value={selectedBatchId}
                onChange={onSelectBatch}
                optionFilterProp="label"
                options={eligible.map((b) => ({
                  value: b.id,
                  label: `${b.code}｜${b.plotName}｜出油 ${fmtKg(b.pressing?.oilOutput ?? 0)}｜${b.pressing?.grade}${
                    b.pressing?.review ? '｜⚠待复核' : ''
                  }`,
                }))}
              />
            </div>

            {selectedBatch?.pressing && (
              <>
                {selectedBatch.pressing.review && (
                  <Alert
                    type="warning"
                    showIcon
                    icon={<WarningFilled />}
                    message={`该批次出油率 ${fmtPercent(selectedBatch.pressing.yieldRate, 2)} 超出合理区间，已标记复核`}
                    description="请理事长核对出油登记数据后再出具结算单；结算单将保留复核标记。"
                  />
                )}
                <Descriptions bordered size="small" column={2}>
                  <Descriptions.Item label="批次号"><span className="mono">{selectedBatch.code}</span></Descriptions.Item>
                  <Descriptions.Item label="地块">{selectedBatch.plotName}</Descriptions.Item>
                  <Descriptions.Item label="出油量">{fmtKg(selectedBatch.pressing.oilOutput)}</Descriptions.Item>
                  <Descriptions.Item label="出油率">
                    <YieldRateCell rate={selectedBatch.pressing.yieldRate} review={selectedBatch.pressing.review} />
                  </Descriptions.Item>
                  <Descriptions.Item label="油品等级"><GradeTag grade={selectedBatch.pressing.grade} /></Descriptions.Item>
                  <Descriptions.Item label="默认等级价">{fmtMoney(priceMap.get(selectedBatch.pressing.grade) ?? 0)}/kg</Descriptions.Item>
                </Descriptions>
                <div>
                  <div className="form-label">结算单价（元/kg）</div>
                  <InputNumber
                    min={0.01}
                    max={100000}
                    step={1}
                    precision={2}
                    style={{ width: '100%' }}
                    value={unitPrice}
                    onChange={(v) => setUnitPrice(typeof v === 'number' ? v : undefined)}
                  />
                </div>
                <div className="amount-preview">
                  <span>结算金额预览</span>
                  <span className="amount-preview-value">
                    {computedAmount === null ? '—' : fmtMoney(computedAmount)}
                  </span>
                </div>
                {computedAmount !== null && (
                  <div className="muted small" style={{ textAlign: 'right' }}>
                    人民币大写：{toChineseAmount(computedAmount)}
                  </div>
                )}
              </>
            )}
          </div>
        </SpinLike>
      </Modal>

      {/* 等级价设置弹窗 */}
      <Modal
        title="油品等级价格设置（元 / kg 出油）"
        open={priceOpen}
        onCancel={() => setPriceOpen(false)}
        onOk={savePrices}
        confirmLoading={priceSaving}
        okText="保存价格"
        cancelText="取消"
        width={480}
      >
        <Alert type="success" showIcon style={{ marginBottom: 16 }} message="等级价用于结算单金额自动计算，保存后列表与出具弹窗即时使用新价。" />
        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          {GRADES.map((g) => (
            <div key={g} className="price-row">
              <GradeTag grade={g} />
              <InputNumber
                min={1}
                max={100000}
                precision={2}
                addonAfter="元/kg"
                style={{ flex: 1 }}
                value={priceDraft[g]}
                onChange={(v) => setPriceDraft((d) => ({ ...d, [g]: Number(v) || 0 }))}
              />
            </div>
          ))}
        </Space>
      </Modal>

      {/* 结算单单据查看 */}
      <SettlementSheetModal
        settlement={sheet}
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
      />
    </div>
  )
}

function SpinLike({ loading, children }: { loading: boolean; children: ReactNode }) {
  return <SpinWrapper loading={loading}>{children}</SpinWrapper>
}

function SpinWrapper({ loading, children }: { loading: boolean; children: ReactNode }) {
  return <Spin spinning={loading}>{children}</Spin>
}

/** 屏幕上的正式结算单单据 */
function SettlementSheetModal({
  settlement,
  open,
  onClose,
}: {
  settlement: Settlement | null
  open: boolean
  onClose: () => void
}) {
  return (
    <Modal
      title={null}
      open={open}
      onCancel={onClose}
      width={880}
      footer={
        settlement ? (
          <Space>
            <Button icon={<PrinterOutlined />} type="primary" onClick={() => printSettlement(settlement)}>
              打印 / 另存 PDF
            </Button>
            <Button onClick={onClose}>关闭</Button>
          </Space>
        ) : null
      }
    >
      {settlement ? (
        <div className="settlement-sheet" id="settlement-print-sheet">
          <div className="sheet-coop">青岭油茶专业合作社</div>
          <div className="sheet-title">油茶鲜果批次榨油结算单</div>
          <div className="sheet-sub">Camellia Oil Batch Settlement</div>
          <div className="sheet-meta">
            <span>结算单号：<b className="mono">{settlement.code}</b></span>
            <span>出具时间：{fmtDateTime(settlement.settledAt)}</span>
          </div>
          <Descriptions bordered size="small" column={2} className="sheet-desc">
            <Descriptions.Item label="批次编号" span={2}><span className="mono">{settlement.batchCode}</span></Descriptions.Item>
            <Descriptions.Item label="地块">{settlement.plotName}</Descriptions.Item>
            <Descriptions.Item label="品种">{settlement.variety}</Descriptions.Item>
            <Descriptions.Item label="采收日期">{settlement.harvestDate}</Descriptions.Item>
            <Descriptions.Item label="收果员">{settlement.collectorName}</Descriptions.Item>
            <Descriptions.Item label="鲜果重量">{fmtKg(settlement.fruitWeight)}</Descriptions.Item>
            <Descriptions.Item label="累计领果">{fmtKg(settlement.pickedWeight)}</Descriptions.Item>
            <Descriptions.Item label="出油量"><b>{fmtKg(settlement.oilOutput)}</b></Descriptions.Item>
            <Descriptions.Item label="出油率">{fmtPercent(settlement.yieldRate, 2)}</Descriptions.Item>
            <Descriptions.Item label="油品等级"><GradeTag grade={settlement.grade} /></Descriptions.Item>
            <Descriptions.Item label="等级单价">{fmtMoney(settlement.unitPrice)}/kg</Descriptions.Item>
            <Descriptions.Item label="结算金额" span={2}>
              <span className="sheet-amount">{fmtMoney(settlement.amount)}</span>
              <span className="muted small" style={{ marginInlineStart: 12 }}>
                ＝ {fmtKg(settlement.oilOutput)} × {fmtMoney(settlement.unitPrice)}/kg
              </span>
            </Descriptions.Item>
          </Descriptions>
          <div className="sheet-cn">人民币大写：{toChineseAmount(settlement.amount)}</div>
          {settlement.review && (
            <Alert
              style={{ marginTop: 12 }}
              type="warning"
              showIcon
              message="该批次出油率超出合理区间（4%–15%），已经理事长复核后结算。"
            />
          )}
          {settlement.note && !settlement.review && (
            <div className="sheet-note">备注：{settlement.note}</div>
          )}
          <Divider />
          <div className="sheet-sign">
            <span>收果员签字：__________</span>
            <span>榨油坊记账员：__________</span>
            <span>理事长签字：{settlement.chairmanName}（盖章）</span>
          </div>
        </div>
      ) : (
        <Empty description="结算单加载中…" />
      )}
    </Modal>
  )
}
