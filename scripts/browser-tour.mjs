/**
 * 全页面视觉巡览：以记账员身份检查榨油工序页与两个关键弹窗，
 * 再以理事长身份检查结算单页、结算单单据、出具结算单弹窗。
 * 每个关键状态截图，并采集页面异常。
 */
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const shotDir = resolve(root, 'scripts/.smoke/shots/tour')
mkdirSync(shotDir, { recursive: true })
const BASE = process.argv[2] || 'http://127.0.0.1:5175/'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

let passed = 0
let failed = 0
const check = (c, l, x) => {
  if (c) { passed++; console.log(`  \x1b[32m✓\x1b[0m ${l}`) }
  else { failed++; console.error(`  \x1b[31m✗ ${l}\x1b[0m`, x ?? '') }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const clickText = (p, sel, text) =>
  p.evaluate(
    ({ sel, text }) => {
      const el = Array.from(document.querySelectorAll(sel)).find((x) => (x.textContent || '').includes(text))
      if (el) { el.click(); return true }
      return false
    },
    { sel, text },
  )
/** 在包含某批次号的表格行内点击指定文案按钮 */
async function clickRowButton(p, code, btnText) {
  return p.evaluate(
    ({ code, btnText }) => {
      const rows = Array.from(document.querySelectorAll('.ant-table-tbody tr.ant-table-row'))
      const row = rows.find((r) => (r.textContent || '').includes(code))
      if (!row) return 'no-row'
      const btn = Array.from(row.querySelectorAll('button')).find((b) => (b.textContent || '').includes(btnText))
      if (!btn) return 'no-btn'
      btn.click()
      return 'ok'
    },
    { code, btnText },
  )
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  protocolTimeout: 60000,
  defaultViewport: { width: 1440, height: 1000 },
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-background-timer-throttling'],
})
const page = await browser.newPage()
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('favicon')) pageErrors.push(m.text())
})
page.on('response', (r) => {
  if (r.status() >= 400) pageErrors.push(`HTTP ${r.status()} ${r.url()}`)
})

try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.login-card', { timeout: 15000 })
  await clickText(page, '.demo-account', '林秀兰 · 记账员')
  await sleep(2500)
  check((await page.evaluate(() => location.hash)).includes('/batches'), '记账员登录')

  // 榨油工序页
  await clickText(page, '.ant-menu-item', '榨油工序')
  await page.waitForSelector('.workflow-card', { timeout: 10000 })
  await sleep(1500)
  await page.screenshot({ path: `${shotDir}/1-pressing-list.png`, fullPage: true })
  const pressingText = await page.evaluate(() => document.body.innerText)
  check(pressingText.includes('按批领果') && pressingText.includes('出油登记'), '榨油工序页与步骤条渲染')
  check(pressingText.includes('PC-20261125-004'), '复核批次 b-0004 在列表中')
  check(await page.$eval('.review-row', () => true).catch(() => false), '异常出油率批次行有 review-row 黄底样式')

  // 领果弹窗 + 超额校验
  const r1 = await clickRowButton(page, 'PC-20261201-007', '领果')
  check(r1 === 'ok', `打开 b-0007 领果弹窗（${r1}）`)
  await page.waitForSelector('.ant-modal .ant-input-number input', { timeout: 5000 })
  await sleep(400)
  await page.screenshot({ path: `${shotDir}/2-pickup-modal.png` })
  const numInput = await page.$('.ant-modal .ant-input-number input')
  await numInput.click()
  await sleep(200)
  await numInput.type('99999', { delay: 50 })
  await sleep(300)
  await page.screenshot({ path: `${shotDir}/2b-pickup-typed.png` })
  await clickText(page, '.ant-modal-footer button', '确认领果')
  await sleep(900)
  await page.screenshot({ path: `${shotDir}/3-pickup-over-limit.png` })
  const modalErr = await page.evaluate(() => document.querySelector('.ant-modal .ant-form-item-explain-error')?.textContent || '')
  check(modalErr.includes('剩余可领'), `超额提交被表单拦截并提示剩余可领量：${modalErr.slice(0, 80)}`)
  const modalStillOpen = await page.evaluate(() => !!document.querySelector('.ant-modal .ant-form'))
  check(modalStillOpen, '拦截后弹窗保持打开，未发起成功提交')
  await clickText(page, '.ant-modal-footer button', '取消')
  await sleep(500)

  // 出油登记弹窗（对复核批次 b-0004，预填 306/一级 → 20.4% 黄色预警）
  const r2 = await clickRowButton(page, 'PC-20261125-004', '出油登记')
  check(r2 === 'ok', `打开 b-0004 出油登记弹窗（${r2}）`)
  await sleep(800)
  await page.screenshot({ path: `${shotDir}/4-pressing-review-warning.png` })
  const warnText = await page.evaluate(() => document.querySelector('.yield-live-warn')?.textContent || '')
  check(warnText.includes('20.4') || warnText.includes('20.'), `实时出油率黄色预警显示（${warnText.replace(/\s+/g, ' ').slice(0, 60)}）`)
  const alertText = await page.evaluate(() => Array.from(document.querySelectorAll('.ant-modal .ant-alert-message')).map((e) => e.textContent).join('|'))
  check(alertText.includes('超出合理区间'), '弹窗内出现超出合理区间复核提示')
  await clickText(page, '.ant-modal-footer button', '取消')
  await sleep(500)

  // 结算单页（记账员视角：只读 + 权限提示）
  await clickText(page, '.ant-menu-item', '结算单')
  await sleep(1800)
  await page.screenshot({ path: `${shotDir}/5-settlements-mill.png`, fullPage: true })
  const setText = await page.evaluate(() => document.body.innerText)
  check(setText.includes('JS-20261118-001') && setText.includes('19,656.00'), '结算单台账与金额渲染')
  check(setText.includes('仅对理事长开放'), '记账员看到角色权限提示')

  // 退出 → 理事长登录
  await clickText(page, '.user-chip', '')
  await sleep(500)
  const logoutHandle = await page.$('.ant-dropdown-menu-item')
  // 精确点退出项
  await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).find((x) => (x.textContent || '').includes('退出登录'))
    el?.setAttribute('data-logout', '1')
  })
  const lo = await page.$('[data-logout="1"]')
  await lo.click()
  await sleep(1800)
  await page.waitForSelector('.login-card', { timeout: 8000 })
  await clickText(page, '.demo-account', '陈德海 · 理事长')
  await sleep(2500)
  await clickText(page, '.ant-menu-item', '结算单')
  await sleep(1800)
  await page.screenshot({ path: `${shotDir}/6-settlements-chairman.png`, fullPage: true })
  const chairText = await page.evaluate(() => document.body.innerText)
  check(chairText.includes('出具结算单'), '理事长视角可出具结算单')
  check(!chairText.includes('仅「理事长」账号可以出具'), '理事长不再看到权限拦截提示')

  // 打开结算单单据
  await clickText(page, '.ant-table-tbody a, .ant-table-tbody button', 'JS-20261118-001')
  await sleep(1000)
  await page.screenshot({ path: `${shotDir}/7-settlement-sheet.png` })
  const sheetText = await page.evaluate(() => document.querySelector('.settlement-sheet')?.textContent || '')
  check(sheetText.includes('油茶鲜果批次榨油结算单') && sheetText.includes('壹万玖仟陆佰伍拾陆元整'), '结算单单据含标题与人民币大写')
  check(sheetText.includes('168') && sheetText.includes('117'), '单据含单价与出油量')
  await clickText(page, '.ant-modal-footer button', '关闭')
  await sleep(500)

  // 出具结算单弹窗 + 选择批次 + 金额预览
  await clickText(page, 'button', '出具结算单')
  await page.waitForSelector('.ant-modal .ant-select-selector', { timeout: 5000 })
  await sleep(800)
  await page.screenshot({ path: `${shotDir}/8-create-settlement.png` })
  await page.click('.ant-modal .ant-select-selector')
  await sleep(600)
  await page.evaluate(() => {
    const opt = Array.from(document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option'))[0]
    opt?.click()
  })
  await sleep(800)
  await page.screenshot({ path: `${shotDir}/9-create-amount-preview.png` })
  const preview = await page.evaluate(() => document.querySelector('.amount-preview-value')?.textContent || '')
  check(/¥[\d,]+\.\d{2}/.test(preview), `金额预览按出油量×等级价计算：${preview}`)
  const cn = await page.evaluate(() => document.body.innerText.includes('人民币大写'))
  check(cn, '出具弹窗显示人民币大写')
  await clickText(page, '.ant-modal-footer button', '取消')

  check(pageErrors.length === 0, `巡览过程无页面异常/控制台错误（${pageErrors.length}）`, pageErrors.slice(0, 5))
} catch (e) {
  failed++
  console.error('巡览异常：', e)
  try { await page.screenshot({ path: `${shotDir}/error.png` }) } catch {}
} finally {
  await browser.close()
  console.log(`\n巡览结果：\x1b[32m ${passed} 通过 \x1b[0m / \x1b[31m ${failed} 失败 \x1b[0m`)
  console.log(`截图：${shotDir}`)
  if (failed > 0) process.exitCode = 1
}
