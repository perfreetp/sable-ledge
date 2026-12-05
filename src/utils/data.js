import { VARIETY_REGISTRY } from './validation.js'

/** 确定性伪随机, 保证每次刷新演示台账一致 */
function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const DISTRICTS = ['云岭片区', '翠峰片区', '清溪片区', '红岩片区', '北塬片区', '南溪片区']
export const VILLAGES = [
  '红光村', '先锋村', '青山村', '龙潭村', '永兴村', '太平村',
  '双河村', '石门村', '茶园村', '福星村', '新桥村', '永丰村'
]
export const TEAMS = ['第一作业组', '第二作业组', '第三作业组', '女子作业组']

/**
 * 生成演示地块台账 (默认 20000 行)。
 * 约 3% 的行故意植入不合规数据, 用于演示粘贴/核对校验标红。
 */
export function generateLedger(count = 20000, seed = 20261206) {
  const rand = mulberry32(seed)
  const rows = []
  const badKinds = ['variety', 'area', 'ratio-high', 'ratio-low', 'empty']

  for (let i = 0; i < count; i++) {
    const seq = i + 1
    const district = DISTRICTS[Math.floor(rand() * DISTRICTS.length)]
    const village = VILLAGES[Math.floor(rand() * VILLAGES.length)]
    const team = TEAMS[Math.floor(rand() * TEAMS.length)]
    const variety = VARIETY_REGISTRY[Math.floor(rand() * VARIETY_REGISTRY.length)]

    // 面积 3.5 ~ 68 亩, 保留一位小数
    const area = Math.round((3.5 + rand() * 64.5) * 10) / 10
    // 合理株数: 株面比 0.8 ~ 2.6 (落在 0.5~3 内)
    const ratio = 0.8 + rand() * 1.8
    let trees = Math.max(12, Math.round(area * ratio))

    const plotNo = `YT-${String(district.slice(0, 1))}${String(Math.floor(i / 500) + 1).padStart(2, '0')}-${String(seq).padStart(5, '0')}`

    const row = {
      id: `p-${seq}`,
      plotNo,
      district,
      village,
      team,
      // 台账原始值
      ledgerVariety: variety.code,
      ledgerArea: area,
      ledgerTrees: trees,
      // 核对值初始等于台账值 (测绘员逐行核对后产生改动)
      variety: variety.code,
      area,
      trees,
      // 台账导入批次
      batchNo: 'TZ-2026-0117',
      // 流程状态: pending(待核对) / checking(核对中-有暂存) / submitted(已提交待审核) / locked(审核确认锁定)
      status: 'pending',
      // 主管抽查批注
      comment: '',
      commentBy: '',
      commentAt: '',
      spotChecked: false,
      // 最近一次提交批次 id
      submitId: '',
      updatedAt: ''
    }

    // 植入少量异常行 (台账本身就有问题, 核对时需修正)
    const roll = rand()
    if (roll < 0.03) {
      const kind = badKinds[Math.floor(rand() * badKinds.length)]
      if (kind === 'variety') {
        row.variety = rand() < 0.5 ? 'YY-99' : '长林四号' // 错误代码 / 名称写错
        row.ledgerVariety = row.variety
      } else if (kind === 'area') {
        row.area = rand() < 0.5 ? 0 : -(Math.round(rand() * 20) + 1)
        row.ledgerArea = row.area
      } else if (kind === 'ratio-high') {
        row.trees = Math.round(area * (3.4 + rand() * 3))
        row.ledgerTrees = row.trees
      } else if (kind === 'ratio-low') {
        row.trees = Math.max(0, Math.round(area * (0.05 + rand() * 0.3)))
        row.ledgerTrees = row.trees
      } else if (kind === 'empty') {
        row.variety = ''
        row.area = ''
        row.trees = ''
        row.ledgerVariety = ''
        row.ledgerArea = ''
        row.ledgerTrees = ''
      }
    }
    rows.push(row)
  }
  return rows
}

/** 解析粘贴的 TSV 文本 -> 二维字符串数组 (支持 Excel 复制) */
export function parseTsv(text) {
  if (!text) return []
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n')
  // 去掉末尾由复制产生的空行
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop()
  return lines.map((line) => line.split('\t').map((c) => c.trim()))
}
