import type { ReactNode } from 'react'
import {
  ExperimentOutlined, HomeOutlined, UserOutlined, ClockCircleOutlined, SafetyCertificateOutlined,
} from '@ant-design/icons'
import { STATUS_META, formatTime } from '../utils/align'
import type { CaseDetail } from '../types'

export default function CaseHero({ detail, actions }: { detail: CaseDetail; actions?: ReactNode }) {
  const st = STATUS_META[detail.status]
  return (
    <div className="case-hero">
      <div style={{ minWidth: 0 }}>
        <div className="hero-code">
          <ExperimentOutlined /> {detail.code}
          <span className={`status-tag ${st.cls}`} style={{ marginLeft: 10 }}>{st.label}</span>
        </div>
        <h2>{detail.sampleName} <span style={{ color: 'var(--text-3)', fontWeight: 500, fontSize: 15 }}>· {detail.analyte}</span></h2>
        <div className="hero-meta">
          <span className="meta-item"><HomeOutlined /> 基质：{detail.matrix || '—'}</span>
          <span className="meta-item"><ExperimentOutlined /> {detail.instrument || '—'}</span>
          <span className="meta-item"><UserOutlined /> 分析员：{detail.analyst?.name ?? '—'}</span>
          <span className="meta-item"><ClockCircleOutlined /> 更新：{formatTime(detail.updatedAt)}</span>
          {detail.status === 'approved' && detail.signedBy && (
            <span className="meta-item" style={{ color: 'var(--success)' }}>
              <SafetyCertificateOutlined /> 主管签字：{detail.signedBy} · {formatTime(detail.approvedAt)}
            </span>
          )}
        </div>
      </div>
      {actions && <div className="hero-actions">{actions}</div>}
    </div>
  )
}
