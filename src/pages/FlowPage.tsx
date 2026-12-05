import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button, Spin, Empty, App, Steps, Input, Select, Modal, Alert, Tag, Divider,
} from 'antd'
import {
  SendOutlined, RollbackOutlined, SafetyCertificateOutlined, AuditOutlined,
  UserOutlined, FileSearchOutlined, CheckCircleOutlined,
} from '@ant-design/icons'
import { useCaseData } from '../store/CaseDataContext'
import { useWorkspace } from '../store/WorkspaceContext'
import { useUsers } from '../store/UsersContext'
import { api, emitCasesChanged, emitDataChanged } from '../api/client'
import { formatTime, LEVEL_META } from '../utils/align'
import CaseHero from '../components/CaseHero'
import AuditTimeline from '../components/AuditTimeline'
import SignaturePad, { type SignaturePadHandle } from '../components/SignaturePad'
import type { Level } from '../types'

export default function FlowPage() {
  const navigate = useNavigate()
  const { message } = App.useApp()
  const { detail, loading, error, reload } = useCaseData()
  const ws = useWorkspace()
  const { currentUser } = useUsers()

  const [note, setNote] = useState('')
  const [comment, setComment] = useState('')
  const [rejectLevel, setRejectLevel] = useState<Level>('MS1')
  const [signOpen, setSignOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const signRef = useRef<SignaturePadHandle>(null)

  const derived = useMemo(() => {
    if (!detail) return null
    const rejectActions = detail.actions.filter((a) => a.type === 'reject')
    const approveAction = [...detail.actions].reverse().find((a) => a.type === 'approve') ?? null
    const submitAction = [...detail.actions].reverse().find((a) => a.type === 'submit') ?? null
    const hasCalibration = detail.versions.some((v) => v.acquisitions.some((a) => a.peaks.some((p) => p.calibrated === 1)))
    let stepCurrent = 0
    if (detail.status === 'approved') stepCurrent = 5
    else if (detail.status === 'pending') stepCurrent = 3
    else if (detail.status === 'rejected') stepCurrent = 3
    else stepCurrent = hasCalibration ? 2 : detail.versions.length ? 1 : 0
    return { rejectActions, approveAction, submitAction, hasCalibration, stepCurrent }
  }, [detail])

  const refreshAll = (caseId: string) => {
    emitDataChanged(caseId)
    emitCasesChanged()
  }

  const doSubmit = async () => {
    if (!detail) return
    setBusy(true)
    try {
      await api.submit(detail.id, currentUser.id, note.trim() || undefined)
      message.success('已提交复核单，进入待复核状态')
      setNote('')
      refreshAll(detail.id)
    } catch (e) {
      message.error(e instanceof Error ? e.message : '提交失败')
    } finally {
      setBusy(false)
    }
  }

  const doReject = async () => {
    if (!detail) return
    if (comment.trim().length < 4) {
      message.warning('退回必须填写复核意见（至少 4 个字）')
      return
    }
    const latestVersion = detail.versions
      .filter((v) => v.level === rejectLevel)
      .sort((a, b) => b.versionNo - a.versionNo)[0]
    if (!latestVersion) {
      message.error(`该案件尚未上传 ${rejectLevel} 谱图版本，无法针对该级别退回`)
      return
    }
    setBusy(true)
    try {
      await api.review(detail.id, {
        actorId: currentUser.id, decision: 'reject', comment: comment.trim(),
        level: rejectLevel, versionId: latestVersion.id,
      })
      message.success(`已退回，意见挂载在 ${rejectLevel} v${latestVersion.versionNo} 版本上`)
      setComment('')
      refreshAll(detail.id)
    } catch (e) {
      message.error(e instanceof Error ? e.message : '退回失败')
    } finally {
      setBusy(false)
    }
  }

  const doApprove = async () => {
    if (!detail) return
    const sig = signRef.current?.toDataURL()
    if (!sig) {
      message.warning('请先在签字板上手写签名')
      return
    }
    setBusy(true)
    try {
      await api.review(detail.id, {
        actorId: currentUser.id, decision: 'approve',
        comment: comment.trim() || '谱图叠加一致，峰表对齐与丰度偏差复核通过，同意放行。',
        signature: sig,
      })
      message.success('复核通过，已签字放行归档')
      setSignOpen(false)
      setComment('')
      refreshAll(detail.id)
    } catch (e) {
      message.error(e instanceof Error ? e.message : '签字放行失败')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="page-loading"><Spin size="large" /></div>
  if (error || !detail || !derived) {
    return (
      <section className="panel-card empty-state-card">
        <Empty description={error ?? '未找到复核单'}>
          <Button type="primary" onClick={reload}>重新加载</Button>
        </Empty>
      </section>
    )
  }

  const isAnalyst = currentUser.role === 'analyst'
  const isSupervisor = currentUser.role === 'supervisor'
  const versionOptions = (['MS1', 'MS2'] as Level[]).map((lv) => {
    const vs = detail.versions.filter((v) => v.level === lv).sort((a, b) => b.versionNo - a.versionNo)
    return {
      value: lv,
      label: `${LEVEL_META[lv].label}（最新 v${vs[0]?.versionNo ?? '—'}${vs.length > 1 ? `，共 ${vs.length} 版` : ''}）`,
    }
  })

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title"><span className="title-icon"><AuditOutlined /></span>复核流转</h1>
          <p className="page-sub">
            分析员校峰后提交 → 主管审阅谱图与峰表 → 手写签字放行，或退回并填写意见；每条退回记录都挂在对应谱图版本上，谁在什么时间改了什么可在审计时间线中追溯。
          </p>
        </div>
        <div className="page-actions">
          <Button icon={<FileSearchOutlined />} onClick={() => navigate('/spectrum')}>查看谱图</Button>
          <Button icon={<AuditOutlined />} onClick={() => navigate('/peaks')}>峰表比对</Button>
        </div>
      </div>

      <CaseHero detail={detail} />

      <div className="flow-grid">
        {/* 左列: 步骤 + 退回记录 + 审计 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <section className="panel-card flow-steps-card">
            <div className="panel-head"><div className="panel-title"><AuditOutlined />流转进度</div></div>
            <div className="panel-body">
              <Steps
                current={derived.stepCurrent}
                responsive
                status={detail.status === 'rejected' ? 'error' : detail.status === 'approved' ? 'finish' : 'process'}
                items={[
                  { title: '上传谱图', description: `${detail.versions.length} 个版本` },
                  { title: '校准峰表', description: derived.hasCalibration ? '已有校峰记录' : '待校峰' },
                  { title: '提交复核', description: derived.submitAction ? formatTime(derived.submitAction.createdAt).slice(5, 16) : '未提交' },
                  { title: '主管复核', description: detail.status === 'pending' ? '待主管处理' : detail.status === 'rejected' ? '已退回' : detail.status === 'approved' ? '已通过' : '等待提交' },
                  { title: '签字放行', description: detail.status === 'approved' ? `${detail.signedBy ?? ''} 已签` : '—' },
                ]}
              />
              {detail.status === 'rejected' && (
                <Alert
                  style={{ marginTop: 16 }}
                  type="error" showIcon
                  message="复核单已被退回，分析员可查看挂在历史版本上的退回意见，整改后重新提交"
                />
              )}
            </div>
          </section>

          {derived.rejectActions.length > 0 && (
            <section className="panel-card">
              <div className="panel-head">
                <div className="panel-title"><RollbackOutlined />退回记录（挂载于谱图版本）</div>
                <span className="summary-chip chip-warn">{derived.rejectActions.length} 条</span>
              </div>
              <div className="panel-body">
                {derived.rejectActions.map((r) => (
                  <div className="reject-record-item" key={r.id}>
                    <div className="rri-head">
                      <RollbackOutlined />
                      {r.actorName}（主管）退回
                      <Tag color="error" style={{ marginInlineEnd: 0 }}>
                        {r.level} · {r.versionId?.match(/-v(\d+)(?:-|$)/) ? `v${RegExp.$1}` : (r.versionId?.split('-').pop() ?? '版本')}
                      </Tag>
                    </div>
                    <div className="rri-comment">{r.comment}</div>
                    <div className="rri-meta">
                      <span><UserOutlined /> {formatTime(r.createdAt)}</span>
                      {r.versionId && (
                        <Button size="small" type="link" style={{ padding: 0 }}
                          onClick={() => { ws.focusVersion(r.level ?? 'MS1', r.versionId!); navigate('/spectrum') }}>
                          查看该谱图版本 →
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="panel-card">
            <div className="panel-head"><div className="panel-title"><FileSearchOutlined />操作审计时间线</div>
              <span className="panel-extra" style={{ fontSize: 12, color: 'var(--text-3)' }}>{detail.audit.length} 条记录</span>
            </div>
            <div className="panel-body">
              <AuditTimeline events={detail.audit} />
            </div>
          </section>
        </div>

        {/* 右列: 角色操作面板 */}
        <aside className="flow-side-col">
          <section className="panel-card action-card">
            <div className="panel-head">
              <div className="panel-title">
                {isAnalyst ? <UserOutlined /> : <SafetyCertificateOutlined />}
                {isAnalyst ? '分析员操作' : '主管复核操作'}
              </div>
            </div>
            <div className="panel-body">
              <div className="action-role-banner">
                {isAnalyst ? <UserOutlined /> : <SafetyCertificateOutlined />}
                当前身份：{currentUser.name} · {isAnalyst ? '质谱分析员' : '实验室主管'}
              </div>

              {/* ---------- 分析员 ---------- */}
              {isAnalyst && (
                <>
                  {(detail.status === 'draft' || detail.status === 'rejected') && (
                    <>
                      {detail.status === 'rejected' && derived.rejectActions[derived.rejectActions.length - 1] && (
                        <Alert
                          type="error" showIcon style={{ marginBottom: 12 }}
                          message="最近一次退回意见"
                          description={derived.rejectActions[derived.rejectActions.length - 1].comment}
                        />
                      )}
                      <Input.TextArea
                        rows={3} value={note} onChange={(e) => setNote(e.target.value)}
                        placeholder="提交说明（可选）：如已按退回意见重新积分、校准 RT 等"
                        style={{ marginBottom: 12 }}
                      />
                      <Button type="primary" size="large" block loading={busy} icon={<SendOutlined />} onClick={doSubmit}>
                        {detail.status === 'rejected' ? '整改完成 · 重新提交复核' : '提交复核单'}
                      </Button>
                      <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 10 }}>
                        提交后案件进入「待复核」，主管将在流转页看到待办角标。
                      </div>
                    </>
                  )}
                  {detail.status === 'pending' && (
                    <Alert type="info" showIcon
                      message="复核单已提交，等待主管复核"
                      description={derived.submitAction ? `${derived.submitAction.actorName} 于 ${formatTime(derived.submitAction.createdAt)} 提交：${derived.submitAction.comment ?? ''}` : ''}
                    />
                  )}
                  {detail.status === 'approved' && (
                    <div>
                      <Alert type="success" showIcon message="复核单已放行归档" style={{ marginBottom: 12 }} />
                      <div className="signature-preview">
                        {detail.signature ? <img src={detail.signature} alt="主管签字" /> : <CheckCircleOutlined style={{ fontSize: 40, color: 'var(--success)' }} />}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
                        签字人：<b>{detail.signedBy}</b> · {formatTime(detail.approvedAt)}
                      </div>
                      {detail.signComment && <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 6 }}>复核意见：{detail.signComment}</div>}
                    </div>
                  )}
                </>
              )}

              {/* ---------- 主管 ---------- */}
              {isSupervisor && (
                <>
                  {detail.status === 'pending' && (
                    <>
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 13, fontWeight: 650, marginBottom: 6 }}>退回对象（意见挂载版本）</div>
                        <Select
                          value={rejectLevel} onChange={setRejectLevel} options={versionOptions} style={{ width: '100%' }}
                        />
                      </div>
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontSize: 13, fontWeight: 650, marginBottom: 6 }}>复核意见</div>
                        <Input.TextArea
                          rows={4} value={comment} onChange={(e) => setComment(e.target.value)}
                          placeholder="退回时必填：说明峰表 / 谱图问题与整改要求；通过时可留空使用默认意见"
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <Button danger size="large" block loading={busy} icon={<RollbackOutlined />} onClick={doReject}>
                          退回并填意见
                        </Button>
                        <Button type="primary" size="large" block loading={busy} icon={<SafetyCertificateOutlined />} onClick={() => setSignOpen(true)}>
                          复核签字放行
                        </Button>
                      </div>
                      <Divider style={{ margin: '14px 0 10px' }} />
                      <div style={{ fontSize: 12, color: 'var(--text-3)', lineHeight: 1.7 }}>
                        复核前建议：<a onClick={() => navigate('/spectrum')}>审阅叠加谱线与缩放</a>、
                        <a onClick={() => navigate('/peaks')}>逐行核对峰表黄行</a>。
                      </div>
                    </>
                  )}
                  {detail.status === 'rejected' && (
                    <Alert type="error" showIcon message="该单已退回分析员"
                      description={derived.rejectActions[derived.rejectActions.length - 1]?.comment} />
                  )}
                  {detail.status === 'draft' && (
                    <Alert type="warning" showIcon message="分析员尚未提交复核单" description="校峰完成并提交后，这里会出现复核操作。" />
                  )}
                  {detail.status === 'approved' && (
                    <div>
                      <Alert type="success" showIcon message="已签字放行" style={{ marginBottom: 12 }} />
                      <div className="signature-preview">
                        {detail.signature ? <img src={detail.signature} alt="主管签字" /> : <CheckCircleOutlined style={{ fontSize: 40, color: 'var(--success)' }} />}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-2)' }}>
                        签字人：<b>{detail.signedBy}</b> · {formatTime(detail.approvedAt)}
                      </div>
                      {detail.signComment && <div style={{ fontSize: 12.5, color: 'var(--text-3)', marginTop: 6 }}>{detail.signComment}</div>}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </aside>
      </div>

      {/* 签字弹窗 */}
      <Modal
        title="主管复核签字"
        open={signOpen}
        onCancel={() => setSignOpen(false)}
        width={600}
        footer={[
          <Button key="cancel" onClick={() => setSignOpen(false)}>取消</Button>,
          <Button key="ok" type="primary" loading={busy} icon={<SafetyCertificateOutlined />} onClick={doApprove}>
            确认签字并放行
          </Button>,
        ]}
        destroyOnHidden
      >
        <p style={{ color: 'var(--text-2)', fontSize: 13 }}>
          请在下方区域手写签名（{currentUser.name} · 主管）。签字后复核单状态变为「已放行」并归档，签名与意见写入审计记录。
        </p>
        <SignaturePad ref={signRef} height={190} />
        {comment.trim() && (
          <Alert style={{ marginTop: 12 }} type="info" showIcon message={`复核意见：${comment.trim()}`} />
        )}
      </Modal>
    </div>
  )
}
