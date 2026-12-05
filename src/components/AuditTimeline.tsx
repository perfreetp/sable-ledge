import { Timeline, Tag, Empty } from 'antd'
import {
  UploadOutlined, EditOutlined, SendOutlined, RollbackOutlined, CheckCircleOutlined,
  FileAddOutlined, ClockCircleOutlined,
} from '@ant-design/icons'
import { ACTION_META, formatTime } from '../utils/align'
import type { AuditEvent } from '../types'

const ACTION_ICONS: Record<string, React.ReactNode> = {
  create_case: <FileAddOutlined />,
  upload_version: <UploadOutlined />,
  calibrate_peak: <EditOutlined />,
  submit: <SendOutlined />,
  reject: <RollbackOutlined />,
  approve: <CheckCircleOutlined />,
}

function actorColor(role: string | null) {
  return role === 'supervisor' ? '#6d5dfc' : 'var(--brand)'
}

function DetailBlock({ ev }: { ev: AuditEvent }) {
  if (!ev.detail) return null
  let d: Record<string, unknown> = {}
  try { d = JSON.parse(ev.detail) } catch { return null }

  const changes = Array.isArray(d.changes) ? (d.changes as Array<{ label: string; from: unknown; to: unknown }>) : null
  const comment = typeof d.comment === 'string' ? d.comment : null
  const snapshot = d.snapshot as { MS1?: string; MS2?: string } | undefined

  return (
    <div className="audit-detail">
      {changes?.map((ch, i) => (
        <div className="change-line" key={i}>
          <span style={{ color: 'var(--text-3)' }}>{ch.label}</span>
          <span className="change-from">{String(ch.from)}</span>
          <span style={{ color: 'var(--text-3)' }}>→</span>
          <span className="change-to">{String(ch.to)}</span>
        </div>
      ))}
      {snapshot && (
        <div className="change-line">
          <span style={{ color: 'var(--text-3)' }}>提交快照版本：</span>
          {Object.entries(snapshot).filter(([, vid]) => !!vid).map(([lv, vid]) => (
            <Tag key={lv} className="ver-chip" style={{ marginInlineEnd: 4 }}>
              {lv} · {String(vid).match(/-v(\d+)(?:-|$)/) ? `v${RegExp.$1}` : String(vid).split('-').pop()}
            </Tag>
          ))}
        </div>
      )}
      {typeof d.warnRows === 'number' && (
        <div className="change-line"><span>对齐黄行</span><b style={{ color: 'var(--warn-row-text)' }}>{d.warnRows} 行</b></div>
      )}
      {comment && (
        <div className={`audit-comment-block ${ev.action === 'reject' ? '' : 'audit-comment-ok'}`}>
          {ev.action === 'reject' ? '退回意见：' : '复核意见：'}{comment}
        </div>
      )}
    </div>
  )
}

export default function AuditTimeline({ events, emptyText = '暂无操作记录' }: { events: AuditEvent[]; emptyText?: string }) {
  const list = [...events].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  if (!list.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />

  return (
    <Timeline className="audit-timeline"
      items={list.map((ev) => {
        const meta = ACTION_META[ev.action] ?? { label: ev.action, cls: '' }
        return {
          key: ev.id,
          dot: (
            <span className="audit-avatar" style={{ background: actorColor(ev.role), width: 30, height: 30, flexBasis: 30, fontSize: 12 }}>
              {ev.actorName?.slice(0, 1) ?? '系'}
            </span>
          ),
          children: (
            <div className="audit-item">
              <div className="audit-body">
                <div className="audit-line1">
                  <span className="audit-actor">{ev.actorName ?? '系统'}</span>
                  {ev.role && (
                    <span className={`audit-role-tag ${ev.role}`}>{ev.role === 'supervisor' ? '主管' : '分析员'}</span>
                  )}
                  <span className={`audit-action-tag ${meta.cls}`}>
                    {ACTION_ICONS[ev.action]} {meta.label}
                  </span>
                  <span className="audit-time"><ClockCircleOutlined /> {formatTime(ev.createdAt)}</span>
                </div>
                <div className="audit-summary">{ev.summary}</div>
                <DetailBlock ev={ev} />
              </div>
            </div>
          ),
        }
      })}
    />
  )
}
