// 与服务端 server.js 中的字典保持一致
export const RANK_OPTIONS = [
  { value: 'bronze', label: '青铜', order: 0, color: '#cd7f4a' },
  { value: 'silver', label: '白银', order: 1, color: '#9fb0c8' },
  { value: 'gold', label: '黄金', order: 2, color: '#e8b73d' },
  { value: 'platinum', label: '铂金', order: 3, color: '#4fd1c5' },
  { value: 'diamond', label: '钻石', order: 4, color: '#56b6f7' },
  { value: 'master', label: '大师', order: 5, color: '#b07cff' },
  { value: 'king', label: '王者', order: 6, color: '#ff6b4a' },
]

export const rankLabel = (key) => RANK_OPTIONS.find((r) => r.value === key)?.label || key || '未定段'
export const rankColor = (key) => RANK_OPTIONS.find((r) => r.value === key)?.color || '#8b91ad'
export const rankOrder = (key) => RANK_OPTIONS.find((r) => r.value === key)?.order ?? -1

export const POSITION_OPTIONS = [
  { value: 'top', label: '上单' },
  { value: 'jungle', label: '打野' },
  { value: 'mid', label: '中单' },
  { value: 'adc', label: '下路' },
  { value: 'support', label: '辅助' },
  { value: 'sub', label: '替补' },
]
export const positionLabel = (key) => POSITION_OPTIONS.find((p) => p.value === key)?.label || key || '队员'

export const ROLE_META = {
  operator: { label: '公会运营', tagType: 'primary', icon: 'Setting' },
  captain: { label: '战队队长', tagType: 'info', icon: 'Flag' },
  member: { label: '参赛队员', tagType: 'success', icon: 'User' },
}

export const REG_STATUS_META = {
  draft: { label: '草稿', type: 'info' },
  submitted: { label: '待审核', type: 'warning' },
  approved: { label: '已通过', type: 'success' },
  rejected: { label: '已驳回', type: 'danger' },
  withdrawn: { label: '已撤回', type: 'info' },
}
export const regStatusLabel = (s) => REG_STATUS_META[s]?.label || s
export const regStatusType = (s) => REG_STATUS_META[s]?.type || 'info'

export const SEASON_STATUS_META = {
  draft: { label: '未发布', type: 'info' },
  open: { label: '报名中', type: 'success' },
  closed: { label: '已截止', type: 'warning' },
  finished: { label: '已结束', type: 'info' },
}

export const GROUP_RULE_OPTIONS = [
  { value: 'rank_band', label: '按段位区间分组', hint: '按队员最高段位自动归入不同组别（如黄金/铂金 A 组，钻石及以上 S 组）' },
  { value: 'strength', label: '按积分蛇形分组', hint: '按战队历史积分蛇形编排，均衡各组实力' },
  { value: 'manual', label: '运营手动指定', hint: '由运营在审核时为每支战队指定分组' },
]

export const SKIN_OPTIONS = [
  { value: 'nebula', label: '星焰紫', desc: '霓虹紫 × 电光蓝', swatch: 'linear-gradient(135deg,#7c6cff,#4aa8ff)' },
  { value: 'ember', label: '熔岩橙', desc: '烈焰橙 × 熔金', swatch: 'linear-gradient(135deg,#ff6b4a,#ffc24a)' },
]

// 本地时间 -> datetime-local 输入框值（YYYY-MM-DDTHH:mm）
export function toLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// ISO -> 'MM-DD HH:mm'
export function fmtDateTime(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function fmtDate(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 倒计时文本
export function countdown(deadlineIso, now = Date.now()) {
  const diff = new Date(deadlineIso).getTime() - now
  if (Number.isNaN(diff)) return null
  if (diff <= 0) return { ended: true, days: 0, hours: 0, minutes: 0, seconds: 0, text: '报名已截止' }
  const days = Math.floor(diff / 86400000)
  const hours = Math.floor((diff % 86400000) / 3600000)
  const minutes = Math.floor((diff % 3600000) / 60000)
  const seconds = Math.floor((diff % 60000) / 1000)
  return { ended: false, days, hours, minutes, seconds, text: `距截止 ${days}天 ${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}` }
}

export function avatarInitial(name) {
  return (name || '?').trim().slice(0, 1).toUpperCase()
}
