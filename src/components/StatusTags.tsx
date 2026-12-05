/** 业务状态 / 等级 / 角色的统一标签与颜色 */
import { Tag, Tooltip } from 'antd'
import { WarningFilled } from '@ant-design/icons'
import { API_CONTRACT } from '../api/generated/contract-types'
import type { BatchStatus, OilGrade, Role } from '../api/generated/contract-types'
import { fmtPercent } from '../utils/format'

export const BATCH_STATUS_COLOR: Record<BatchStatus, string> = {
  pending: 'orange',
  pressing: 'blue',
  settled: 'green',
}

export const BATCH_STATUS_TEXT: Record<BatchStatus, string> = API_CONTRACT.labels.BatchStatus as Record<
  BatchStatus,
  string
>

export const GRADE_COLOR: Record<OilGrade, string> = {
  一级: 'gold',
  二级: 'blue',
  三级: 'default',
}

export const GRADE_TEXT: Record<OilGrade, string> = API_CONTRACT.labels.OilGrade as Record<OilGrade, string>

export const ROLE_COLOR: Record<Role, string> = {
  collector: 'green',
  mill: 'blue',
  chairman: 'purple',
}

export const ROLE_TEXT: Record<Role, string> = API_CONTRACT.labels.Role as Record<Role, string>

export function BatchStatusTag({ status, review }: { status: BatchStatus; review?: boolean }) {
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', rowGap: 4 }}>
      <Tag color={BATCH_STATUS_COLOR[status]} style={{ marginInlineEnd: 0 }}>
        {BATCH_STATUS_TEXT[status]}
      </Tag>
      {review && (
        <Tooltip title="出油率超出合理区间，已标黄提示复核">
          <Tag color="warning" icon={<WarningFilled />} style={{ marginInlineEnd: 0 }}>
            待复核
          </Tag>
        </Tooltip>
      )}
    </span>
  )
}

export function GradeTag({ grade }: { grade: OilGrade }) {
  return (
    <Tag color={GRADE_COLOR[grade]} style={{ marginInlineEnd: 0, fontWeight: 600 }}>
      {GRADE_TEXT[grade]}
    </Tag>
  )
}

export function RoleTag({ role }: { role: Role }) {
  return (
    <Tag color={ROLE_COLOR[role]} style={{ marginInlineEnd: 0 }}>
      {ROLE_TEXT[role]}
    </Tag>
  )
}

/** 出油率展示：超出契约合理区间时琥珀色 + 警告图标（黄标提示复核） */
export function YieldRateCell({ rate, review }: { rate: number; review?: boolean }) {
  const { oilYieldMin, oilYieldMax } = API_CONTRACT.constants
  const outOfRange = rate < oilYieldMin || rate > oilYieldMax
  const warn = review || outOfRange
  return (
    <Tooltip
      title={
        warn
          ? `合理区间 ${(oilYieldMin * 100).toFixed(0)}%–${(oilYieldMax * 100).toFixed(0)}%，该值超出区间，请复核`
          : `合理区间 ${(oilYieldMin * 100).toFixed(0)}%–${(oilYieldMax * 100).toFixed(0)}%`
      }
    >
      <span
        className={warn ? 'yield-warn' : 'yield-ok'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          padding: '2px 8px',
          borderRadius: 6,
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          background: warn ? '#fff3d6' : '#e9f6ee',
          color: warn ? '#b45309' : '#1f7a4d',
          border: `1px solid ${warn ? '#f0c36d' : '#b7e0c8'}`,
        }}
      >
        {warn && <WarningFilled />}
        {fmtPercent(rate, 1)}
      </span>
    </Tooltip>
  )
}
