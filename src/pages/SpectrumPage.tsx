import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Tabs, Select, Button, Spin, Empty, App, Popconfirm, Grid, Alert, Tooltip,
} from 'antd'
import {
  UploadOutlined, SendOutlined, AuditOutlined, RollbackOutlined, FileAddOutlined,
} from '@ant-design/icons'
import { useCaseData } from '../store/CaseDataContext'
import { useWorkspace } from '../store/WorkspaceContext'
import { useUsers } from '../store/UsersContext'
import { api, emitCasesChanged, emitDataChanged } from '../api/client'
import { alignPeaks, LEVEL_META, formatTime } from '../utils/align'
import SpectrumChart from '../components/SpectrumChart'
import PeakCompare from '../components/PeakCompare'
import CaseHero from '../components/CaseHero'
import UploadVersionModal from '../components/UploadVersionModal'
import type { Level } from '../types'

export default function SpectrumPage() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const screens = Grid.useBreakpoint()
  const { detail, loading, error, reload } = useCaseData()
  const ws = useWorkspace()
  const { currentUser } = useUsers()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const chartH = screens.xl ? 460 : screens.md ? 380 : 320

  const versions = useMemo(
    () => detail?.versions.filter((v) => v.level === ws.level).sort((a, b) => b.versionNo - a.versionNo) ?? [],
    [detail, ws.level],
  )
  const version = versions.find((v) => v.id === ws.selectedVersionId) ?? versions[0]

  const rows = useMemo(() => {
    if (!version) return []
    const a = version.acquisitions.find((x) => x.side === 'A')?.peaks ?? []
    const b = version.acquisitions.find((x) => x.side === 'B')?.peaks ?? []
    return alignPeaks(a, b, 0.15)
  }, [version])

  const doSubmit = async () => {
    if (!detail) return
    setSubmitting(true)
    try {
      await api.submit(detail.id, currentUser.id, '谱图与峰表已校准完成，提交主管复核。')
      message.success('复核单已提交，状态变为「待复核」')
      emitDataChanged(detail.id)
      emitCasesChanged()
    } catch (e) {
      message.error(e instanceof Error ? e.message : '提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return <div className="page-loading"><Spin size="large" /></div>
  }
  if (error || !detail) {
    return (
      <section className="panel-card empty-state-card">
        <Empty description={error ?? '未找到复核单'}>
          <Button type="primary" onClick={reload}>重新加载</Button>
        </Empty>
      </section>
    )
  }

  const isAnalyst = currentUser.role === 'analyst'
  const canSubmit = isAnalyst && (detail.status === 'draft' || detail.status === 'rejected')
  const canReview = currentUser.role === 'supervisor' && detail.status === 'pending'
  const latestRejection = version?.rejections?.[version.rejections.length - 1]

  return (
    <div>
      <CaseHero
        detail={detail}
        actions={
          <>
            {isAnalyst && (
              <Button type="primary" icon={<UploadOutlined />} onClick={() => setUploadOpen(true)}>
                上传{ws.level === 'MS1' ? '一级' : '二级'}新版本
              </Button>
            )}
            {canSubmit && (
              <Popconfirm
                title="提交复核单？"
                description="提交后进入「待复核」，主管可在复核流转页签字或退回。"
                onConfirm={doSubmit}
                disabled={submitting}
              >
                <Button type="primary" ghost loading={submitting} icon={<SendOutlined />}>提交复核</Button>
              </Popconfirm>
            )}
            {canReview && (
              <Button type="primary" icon={<AuditOutlined />} onClick={() => navigate('/flow')}>去复核签字</Button>
            )}
            <Button icon={<AuditOutlined />} onClick={() => navigate('/flow')}>复核流转</Button>
          </>
        }
      />

      {/* 级别 + 版本切换 */}
      <section className="panel-card">
        <div className="panel-body" style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', paddingBlock: 12 }}>
          <Tabs
            activeKey={ws.level}
            onChange={(k) => ws.setLevel(k as Level)}
            size="large"
            items={([['MS1', LEVEL_META.MS1], ['MS2', LEVEL_META.MS2]] as const).map(([lv, meta]) => ({
              key: lv,
              label: (
                <span>
                  <b style={{ fontFamily: 'var(--font-mono)' }}>{meta.short}</b>
                  <span style={{ marginLeft: 7 }}>{meta.label}</span>
                </span>
              ),
            }))}
            style={{ marginBottom: 0 }}
          />
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: 12.5, color: 'var(--text-3)' }}>谱图版本</span>
          <Select
            value={version?.id}
            onChange={(id) => ws.selectVersion(id)}
            style={{ minWidth: 300, maxWidth: '100%' }}
            placeholder="选择版本"
            options={versions.map((v) => ({
              value: v.id,
              label: `v${v.versionNo} · ${v.source === 'upload' ? '上传版本' : '初始版本'} · ${formatTime(v.createdAt).slice(5, 16)}${v.rejections.length ? ` · 退回${v.rejections.length}` : ''}`,
            }))}
          />
        </div>
      </section>

      {/* 退回意见挂在当前版本上 */}
      {latestRejection && (
        <div className="reject-banner">
          <RollbackOutlined className="rb-icon" />
          <div className="rb-body">
            <div className="rb-title">
              该版本（{ws.level} v{version?.versionNo}）曾被主管退回
              <span className="ver-chip has-reject">{latestRejection.actorName} · {formatTime(latestRejection.createdAt)}</span>
            </div>
            <p className="rb-comment">{latestRejection.comment}</p>
            <div className="rb-meta">
              <span>退回记录已挂载到版本 {version?.id}</span>
              <Button size="small" type="link" style={{ padding: 0 }} onClick={() => navigate('/flow')}>前往复核流转查看 →</Button>
            </div>
          </div>
        </div>
      )}

      {!version ? (
        <section className="panel-card empty-state-card">
          <Empty description={`该复核单尚未上传${LEVEL_META[ws.level].label}谱图`}>
            {isAnalyst ? (
              <Button type="primary" icon={<FileAddOutlined />} onClick={() => setUploadOpen(true)}>
                上传{LEVEL_META[ws.level].label}
              </Button>
            ) : (
              <Alert type="warning" showIcon message="分析员尚未上传该级别谱图" style={{ maxWidth: 420 }} />
            )}
          </Empty>
        </section>
      ) : (
        <>
          <SpectrumChart
            version={version}
            rows={rows}
            selectedKey={ws.selectedRowKey}
            onSelectRow={ws.setSelectedRowKey}
            normalize={ws.normalize}
            onNormalizeChange={(v) => ws.toggleNormalize(v)}
            height={chartH}
          />
          <PeakCompare version={version} rows={rows} />
        </>
      )}

      <UploadVersionModal
        open={uploadOpen}
        mode="version"
        caseId={detail.id}
        level={ws.level}
        onClose={() => setUploadOpen(false)}
      />
    </div>
  )
}
