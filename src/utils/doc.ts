/** 结算单打印（独立窗口，自带样式）与 CSV 导出 */
import type { Settlement } from '../api/generated/contract-types'
import { fmtDateTime, fmtKg, fmtMoney, fmtPercent, toChineseAmount } from './format'

function escapeHtml(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 打开新窗口输出正式结算单并调起打印 */
export function printSettlement(s: Settlement): void {
  const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/><title>${escapeHtml(s.code)} 结算单</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif; color: #1f2d28; margin: 0; padding: 32px; background: #fff; }
  .sheet { max-width: 820px; margin: 0 auto; }
  .coop { text-align: center; color: #2f7d5b; font-size: 22px; letter-spacing: 4px; font-weight: 700; }
  .title { text-align: center; font-size: 30px; font-weight: 800; letter-spacing: 10px; margin: 10px 0 4px; }
  .sub { text-align: center; color: #66756f; font-size: 13px; margin-bottom: 20px; }
  .meta { display: flex; justify-content: space-between; font-size: 13px; color: #445; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  th, td { border: 1px solid #9fb3aa; padding: 9px 10px; text-align: left; }
  th { background: #eef5f1; width: 130px; color: #274d3e; font-weight: 600; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .amount-row td { background: #f7faf8; font-size: 16px; font-weight: 700; }
  .amount-big { color: #b45309; font-size: 20px; }
  .cn { margin-top: 14px; font-size: 15px; font-weight: 600; }
  .sign { display: flex; justify-content: space-between; margin-top: 56px; font-size: 14px; }
  .sign div { width: 30%; }
  .seal { display: inline-block; margin-left: 8px; color: #c0392b; border: 2px solid #c0392b; border-radius: 50%; width: 84px; height: 84px; line-height: 1.3; text-align: center; font-size: 12px; padding-top: 18px; transform: rotate(-12deg); opacity: .8; }
  .review { margin-top: 12px; padding: 8px 12px; border: 1px solid #f0c36d; background: #fff8e6; color: #9a6b00; font-size: 13px; border-radius: 6px; }
  @media print { body { padding: 0; } .no-print { display: none; } }
</style></head>
<body>
  <div class="sheet">
    <div class="coop">青岭油茶专业合作社</div>
    <div class="title">油茶鲜果批次榨油结算单</div>
    <div class="sub">Camellia Oil Batch Settlement · 本单由采收批次与榨油结算系统出具</div>
    <div class="meta">
      <span>结算单号：<b>${escapeHtml(s.code)}</b></span>
      <span>出具时间：${escapeHtml(fmtDateTime(s.settledAt))}</span>
    </div>
    <table>
      <tr><th>批次编号</th><td>${escapeHtml(s.batchCode)}</td><th>地块</th><td>${escapeHtml(s.plotName)}</td></tr>
      <tr><th>油茶品种</th><td>${escapeHtml(s.variety)}</td><th>采收日期</th><td>${escapeHtml(s.harvestDate)}</td></tr>
      <tr><th>收果员</th><td>${escapeHtml(s.collectorName)}</td><th>理事长</th><td>${escapeHtml(s.chairmanName)}</td></tr>
      <tr><th>鲜果重量</th><td class="num">${fmtKg(s.fruitWeight)}</td><th>累计领果</th><td class="num">${fmtKg(s.pickedWeight)}</td></tr>
      <tr><th>出油量</th><td class="num"><b>${fmtKg(s.oilOutput)}</b></td><th>出油率</th><td class="num">${fmtPercent(s.yieldRate, 2)}</td></tr>
      <tr><th>油品等级</th><td>${escapeHtml(s.grade)}</td><th>等级单价</th><td class="num">${fmtMoney(s.unitPrice)}/kg</td></tr>
      <tr class="amount-row"><th>结算金额</th><td colspan="3" class="num"><span class="amount-big">${fmtMoney(s.amount)}</span>（出油量 × 等级价）</td></tr>
    </table>
    <div class="cn">人民币大写：${escapeHtml(toChineseAmount(s.amount))}</div>
    ${s.review ? `<div class="review">注：该批次出油率超出合理区间（4%–15%），已经理事长复核后结算。${s.note ? `复核说明：${escapeHtml(s.note)}` : ''}</div>` : ''}
    ${s.note && !s.review ? `<div class="review" style="border-color:#b9d8c8;background:#f1f8f4;color:#2f6b4f">备注：${escapeHtml(s.note)}</div>` : ''}
    <div class="sign">
      <div>收果员签字：__________</div>
      <div>榨油坊记账员：__________</div>
      <div>理事长签字：__________<span class="seal">青岭油茶<br/>合作社<br/>财务专用</span></div>
    </div>
    <div class="no-print" style="text-align:center;margin-top:28px">
      <button onclick="window.print()" style="padding:10px 28px;font-size:15px;border:0;border-radius:8px;background:#2f7d5b;color:#fff;cursor:pointer">打印 / 另存为 PDF</button>
    </div>
  </div>
</body></html>`

  const win = window.open('', '_blank', 'width=900,height=700')
  if (!win) {
    // 弹窗被拦截时退化为当前页打印提示
    alert('浏览器拦截了打印窗口，请允许弹出窗口后重试')
    return
  }
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  // 等样式与内容就绪后调起打印
  setTimeout(() => {
    try {
      win.print()
    } catch {
      /* 用户可手动点按钮 */
    }
  }, 350)
}

/** 导出结算单列表为 CSV（带 BOM，Excel 中文不乱码） */
export function exportSettlementsCsv(rows: Settlement[]): void {
  const headers = ['结算单号', '批次号', '地块', '品种', '收果员', '出油量(kg)', '出油率', '油品等级', '单价(元/kg)', '金额(元)', '理事长', '结算时间', '复核标记']
  const lines = rows.map((s) =>
    [
      s.code,
      s.batchCode,
      s.plotName,
      s.variety,
      s.collectorName,
      s.oilOutput,
      (s.yieldRate * 100).toFixed(2) + '%',
      s.grade,
      s.unitPrice,
      s.amount.toFixed(2),
      s.chairmanName,
      fmtDateTime(s.settledAt),
      s.review ? '出油率异常已复核' : '',
    ]
      .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
      .join(','),
  )
  const csv = '﻿' + [headers.join(','), ...lines].join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `油茶结算单_${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
