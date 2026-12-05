/** 展示格式化工具 */
import dayjs from 'dayjs'

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000
}

/** 重量：保留 1 位小数 + 千分位 */
export function fmtKg(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  return `${n.toLocaleString('zh-CN', { maximumFractionDigits: 1 })} kg`
}

/** 金额：¥12,345.67 */
export function fmtMoney(n: number | null | undefined, withSymbol = true): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—'
  const text = n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return withSymbol ? `¥${text}` : text
}

/** 比例 → 百分比文本，rate 为 0.066 这种小数 */
export function fmtPercent(rate: number | null | undefined, digits = 1): string {
  if (rate === null || rate === undefined || Number.isNaN(rate)) return '—'
  return `${(rate * 100).toFixed(digits)}%`
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = dayjs(iso)
  return d.isValid() ? d.format('YYYY-MM-DD') : iso
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const d = dayjs(iso)
  return d.isValid() ? d.format('YYYY-MM-DD HH:mm:ss') : iso
}

/** 监控时间戳：时:分:秒.毫秒 */
export function fmtClock(ts: number): string {
  return dayjs(ts).format('HH:mm:ss.SSS')
}

const CN_DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖']
const CN_UNITS = ['', '拾', '佰', '仟']
const CN_BIG_UNITS = ['', '万', '亿', '兆']

/**
 * 人民币金额大写（结算单用），支持到分。
 * 例如 19656 → 壹万玖仟陆佰伍拾陆元整；1234.56 → 壹仟贰佰叁拾肆元伍角陆分
 */
export function toChineseAmount(money: number): string {
  if (!Number.isFinite(money)) return '—'
  if (money === 0) return '零元整'
  const negative = money < 0
  let value = Math.abs(money)
  // 四舍五入到分
  const cents = Math.round((value + Number.EPSILON) * 100)
  const integerPart = Math.floor(cents / 100)
  const jiao = Math.floor((cents % 100) / 10)
  const fen = cents % 10

  let integerText = ''
  if (integerPart > 0) {
    const intStr = String(integerPart)
    const groups: string[] = []
    for (let i = intStr.length; i > 0; i -= 4) {
      groups.unshift(intStr.slice(Math.max(0, i - 4), i))
    }
    groups.forEach((group, gi) => {
      let groupText = ''
      let zeroPending = false
      const len = group.length
      for (let i = 0; i < len; i += 1) {
        const digit = Number(group[i])
        const unit = CN_UNITS[len - 1 - i]
        if (digit === 0) {
          zeroPending = true
        } else {
          if (zeroPending) {
            groupText += '零'
            zeroPending = false
          }
          groupText += CN_DIGITS[digit] + unit
        }
      }
      const bigUnit = CN_BIG_UNITS[groups.length - 1 - gi]
      if (groupText) integerText += groupText + bigUnit
      else if (integerText && !integerText.endsWith('零')) integerText += '零'
    })
    integerText += '元'
  }

  let decimalText = ''
  if (jiao === 0 && fen === 0) {
    decimalText = '整'
  } else {
    if (jiao > 0) decimalText += CN_DIGITS[jiao] + '角'
    else if (integerPart > 0 && fen > 0) decimalText += '零'
    if (fen > 0) decimalText += CN_DIGITS[fen] + '分'
  }

  return `${negative ? '负' : ''}${integerText}${decimalText}`
}
