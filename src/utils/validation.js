/**
 * 品种在册目录与核对规则
 * 规则:
 *  1. 品种代码必须在在册目录中
 *  2. 面积必须为正数
 *  3. 株数 / 面积 比值必须在 [0.5, 3] 区间
 */

export const VARIETY_REGISTRY = [
  { code: 'CL-04', name: '长林4号', category: '长林系列' },
  { code: 'CL-53', name: '长林53号', category: '长林系列' },
  { code: 'CL-18', name: '长林18号', category: '长林系列' },
  { code: 'GW-01', name: '赣无1号', category: '赣系' },
  { code: 'GW-08', name: '赣无8号', category: '赣系' },
  { code: 'XL-01', name: '湘林1号', category: '湘林系列' },
  { code: 'XL-27', name: '湘林27号', category: '湘林系列' },
  { code: 'CR-02', name: '岑软2号', category: '岑软系列' },
  { code: 'CR-03', name: '岑软3号', category: '岑软系列' },
  { code: 'GZ-08', name: '赣州油8号', category: '赣州油系列' },
  { code: 'RZ-03', name: '软枝3号', category: '软枝系列' },
  { code: 'HS-01', name: '华硕', category: '优选品种' }
]

export const VARIETY_MAP = new Map(VARIETY_REGISTRY.map((v) => [v.code, v]))
export const VARIETY_NAME_MAP = new Map(VARIETY_REGISTRY.map((v) => [v.name, v]))

export const RATIO_MIN = 0.5
export const RATIO_MAX = 3

/** 把任意输入解析为有限数字; 空串/非法返回 null */
export function toNumber(v) {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v).trim().replace(/,/g, '')
  if (s === '') return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

export function varietyOf(code) {
  const c = String(code ?? '').trim()
  return VARIETY_MAP.get(c) || VARIETY_NAME_MAP.get(c) || null
}

/** 把代码或品种名归一为在册代码; 无法识别返回去空格原值 */
export function normalizeVarietyCode(v) {
  const c = String(v ?? '').trim()
  if (!c) return ''
  if (VARIETY_MAP.has(c)) return c
  const byName = VARIETY_NAME_MAP.get(c)
  return byName ? byName.code : c
}

/**
 * 解析一个地块当前生效的三要素 (草稿优先于台账/已提交值)
 * draft: { variety?: string, area?: string|number, trees?: string|number }
 */
export function resolveTriple(plot, draft) {
  const d = draft || {}
  return {
    variety: d.variety !== undefined ? d.variety : plot.variety,
    area: d.area !== undefined ? d.area : plot.area,
    trees: d.trees !== undefined ? d.trees : plot.trees
  }
}

/**
 * 校验三要素, 返回错误数组 [{ field: 'variety'|'area'|'trees'|'ratio', message }]
 */
export function validateTriple(triple) {
  const errors = []
  const variety = String(triple.variety ?? '').trim()
  if (!variety) {
    errors.push({ field: 'variety', message: '品种代码为空' })
  } else if (!VARIETY_MAP.has(variety)) {
    const byName = VARIETY_NAME_MAP.get(variety)
    if (!byName) {
      errors.push({ field: 'variety', message: `品种代码「${variety}」不在在册品种目录中` })
    }
  }

  const area = toNumber(triple.area)
  if (area === null) {
    errors.push({ field: 'area', message: '面积不能为空且必须是数字' })
  } else if (area <= 0) {
    errors.push({ field: 'area', message: `面积 ${area} 不是正数` })
  }

  const trees = toNumber(triple.trees)
  if (trees === null) {
    errors.push({ field: 'trees', message: '株数不能为空且必须是数字' })
  } else if (trees < 0) {
    errors.push({ field: 'trees', message: '株数不能为负数' })
  }

  if (area !== null && area > 0 && trees !== null && trees >= 0) {
    const ratio = trees / area
    if (ratio < RATIO_MIN || ratio > RATIO_MAX) {
      errors.push({
        field: 'ratio',
        message: `株数/面积比值为 ${ratio.toFixed(2)}，超出允许区间 ${RATIO_MIN}~${RATIO_MAX}`
      })
    }
  }
  return errors
}

/** 便捷: 直接对 plot + draft 校验 */
export function errorsForPlot(plot, draft) {
  return validateTriple(resolveTriple(plot, draft))
}

export function formatNumber(n, digits = 2) {
  const v = toNumber(n)
  if (v === null) return '—'
  return v.toLocaleString('zh-CN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits
  })
}

export function ratioOf(plot, draft) {
  const t = resolveTriple(plot, draft)
  const area = toNumber(t.area)
  const trees = toNumber(t.trees)
  if (area === null || area <= 0 || trees === null) return null
  return trees / area
}
