/**
 * 真实浏览器（本机 Chrome + puppeteer-core）端到端冒烟：
 * 登录 → 批次页渲染 → 第二个页签共享会话 → 刷新持久化 →
 * 请求监控演练（过期排队/重放、合并）→ 一个页签退出、另一个页签同步登出 →
 * 收果员角色的登记弹窗。采集 console error / pageerror 并截图。
 *
 * 运行: node scripts/browser-smoke.mjs [baseUrl]
 */
import puppeteer from 'puppeteer-core'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const shotDir = resolve(root, 'scripts/.smoke/shots')
mkdirSync(shotDir, { recursive: true })

const BASE = process.argv[2] || 'http://127.0.0.1:5175/'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

let passed = 0
let failed = 0
const errors = []
function check(cond, label, extra) {
  if (cond) {
    passed += 1
    console.log(`  \x1b[32m✓\x1b[0m ${label}`)
  } else {
    failed += 1
    console.error(`  \x1b[31m✗ ${label}\x1b[0m`, extra ?? '')
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 全部用页面内 click()，避免 Puppeteer 元素句柄滚动导致的 CDP 超时 */
async function clickByText(page, selector, text) {
  return page.evaluate(
    ({ selector, text }) => {
      const els = Array.from(document.querySelectorAll(selector))
      const el = text ? els.find((x) => (x.textContent || '').includes(text)) : els[0]
      if (el) {
        el.click()
        return true
      }
      return false
    },
    { selector, text },
  )
}
const bodyText = (page) => page.evaluate(() => document.body.innerText)
async function waitForText(page, text, timeout = 15000) {
  await page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text)
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  protocolTimeout: 90000,
  defaultViewport: { width: 1440, height: 900 },
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
})

let page1
let page2
try {
  page1 = await browser.newPage()
  page1.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[page1 console.error] ${msg.text()}`)
  })
  page1.on('pageerror', (e) => errors.push(`[page1 pageerror] ${e.message}`))

  console.log('\n=== B1. 登录页渲染 ===')
  await page1.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page1.waitForSelector('.login-card', { timeout: 15000 })
  await sleep(700)
  await page1.screenshot({ path: `${shotDir}/01-login.png` })
  const loginText = await bodyText(page1)
  check(loginText.includes('青岭油茶专业合作社'), '登录页显示合作社名称')
  check(loginText.includes('演示账号'), '登录页显示三个演示账号')
  check(loginText.includes('shouguo') && loginText.includes('zhayou') && loginText.includes('lishizhang'), '三个角色账号可见')

  console.log('\n=== B2. 理事长一键登录 → 批次登记页 ===')
  check(await clickByText(page1, '.demo-account', '陈德海 · 理事长'), '点击理事长演示账号按钮')
  await page1.waitForFunction(() => location.hash.includes('/batches'), { timeout: 15000 })
  await waitForText(page1, 'PC-2026')
  await sleep(1200)
  await page1.screenshot({ path: `${shotDir}/02-batches-chairman.png` })
  const batchText = await bodyText(page1)
  check(batchText.includes('PC-2026'), '批次表格渲染种子批次号')
  check(batchText.includes('东坡一号地块') && batchText.includes('南坑三号地块'), '地块数据渲染')
  check(batchText.includes('批次总数'), '统计卡片渲染')
  check(batchText.includes('结算单') && batchText.includes('请求监控'), '四个导航入口齐全')
  check(batchText.includes('仅「理事长」账号') || batchText.includes('理事长'), '角色权限提示/角色标签渲染')

  console.log('\n=== B3. 第二个页签打开同一应用（共享登录态） ===')
  page2 = await browser.newPage()
  page2.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[page2 console.error] ${msg.text()}`)
  })
  page2.on('pageerror', (e) => errors.push(`[page2 pageerror] ${e.message}`))
  await page2.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page2.waitForFunction(() => location.hash.includes('/batches'), { timeout: 15000 })
  await waitForText(page2, 'PC-2026')
  await sleep(800)
  await page2.screenshot({ path: `${shotDir}/03-tab2-session.png` })
  check(page2.url().includes('#/batches'), '页签2 直接进入批次页（localStorage 会话共享）')

  console.log('\n=== B4. 刷新后数据/登录态仍在（本地持久化） ===')
  await page2.reload({ waitUntil: 'domcontentloaded' })
  await page2.waitForFunction(() => location.hash.includes('/batches'), { timeout: 15000 })
  await waitForText(page2, 'PC-2026', 15000)
  check(true, '刷新后批次数据仍在（localStorage 持久化）')

  console.log('\n=== B5. 请求监控页 + 过期排队/重放演练 ===')
  check(await clickByText(page1, '.ant-menu-item', '请求监控'), '点击请求监控菜单')
  await page1.waitForFunction(() => location.hash.includes('/monitor'), { timeout: 10000 })
  await page1.waitForSelector('.drill-card', { timeout: 10000 })
  await sleep(800)
  await page1.screenshot({ path: `${shotDir}/04-monitor-initial.png` })
  check((await bodyText(page1)).includes('请求逐条记录'), '监控页事件表渲染')
  check((await bodyText(page1)).includes('接口契约'), '契约端点面板渲染')

  check(await clickByText(page1, 'button', 'Token 过期并发排队'), '点击“Token 过期并发排队”演练按钮')
  await sleep(5200)
  await page1.screenshot({ path: `${shotDir}/05-monitor-expiry.png` })
  const monExpiry = await bodyText(page1)
  check(monExpiry.includes('排队'), '监控列表出现“排队”标记')
  check(monExpiry.includes('重放'), '监控列表出现“重放”标记')
  check(monExpiry.includes('刷新令牌'), '监控列表出现刷新令牌事件')
  const queueTags = await page1.$$eval('.ant-tag', (els) => els.map((e) => e.textContent || ''))
  check(queueTags.some((t) => t.includes('排队') && t.includes('ms')), '排队标签带等待毫秒数')
  check(queueTags.some((t) => t.includes('重放')), '存在重放标签')

  console.log('\n=== B6. 重复触发合并演练 ===')
  check(await clickByText(page1, 'button', '重复触发合并'), '点击“重复触发合并 ×6”演练按钮')
  await sleep(2200)
  await page1.screenshot({ path: `${shotDir}/06-monitor-merge.png` })
  const monMerge = await bodyText(page1)
  check(monMerge.includes('已合并 → #'), '合并事件指向主请求序号并逐条列出')

  console.log('\n=== B7. 一个页签退出 → 另一个页签同步登出 ===')
  check(await clickByText(page1, '.user-chip', ''), '打开页头用户菜单')
  await sleep(600)
  await page1.screenshot({ path: `${shotDir}/07-user-menu.png` })
  check(await clickByText(page1, '.ant-dropdown-menu-item', '退出登录'), '点击“退出登录”')
  await page1.waitForFunction(() => location.hash.includes('/login'), { timeout: 10000 })
  check(page1.url().includes('#/login'), '页签1 回到登录页')
  let synced = false
  for (let i = 0; i < 24; i += 1) {
    await sleep(300)
    if (page2.url().includes('#/login')) {
      synced = true
      break
    }
  }
  check(synced, '页签2 在 7s 内同步跳转到登录页（跨页签 storage 同步）', page2.url())
  await sleep(800)
  await page2.screenshot({ path: `${shotDir}/08-tab2-synced-logout.png` })
  check((await bodyText(page2)).includes('账号登录'), '页签2 显示登录界面')

  console.log('\n=== B8. 收果员角色登录与登记弹窗 ===')
  await page1.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page1.waitForSelector('.login-card', { timeout: 10000 })
  check(await clickByText(page1, '.demo-account', '周建国 · 收果员'), '点击收果员演示账号')
  await page1.waitForFunction(() => location.hash.includes('/batches'), { timeout: 15000 })
  await waitForText(page1, 'PC-2026')
  await sleep(800)
  check(await clickByText(page1, 'button', '登记鲜果批次'), '收果员可点击“登记鲜果批次”')
  await page1.waitForSelector('.ant-modal .ant-form', { timeout: 5000 })
  await sleep(500)
  await page1.screenshot({ path: `${shotDir}/09-collector-create.png` })
  const modalText = await bodyText(page1)
  check(modalText.includes('地块名称') && modalText.includes('鲜果重量'), '登记弹窗字段完整')
  await clickByText(page1, '.ant-modal-footer button', '取消')

  console.log('\n=== B9. 控制台错误检查 ===')
  const realErrors = errors.filter(
    (e) => !e.includes('favicon') && !e.includes('React DevTools') && !e.includes('Download the React'),
  )
  check(realErrors.length === 0, `浏览器控制台无未预期错误（采集 ${realErrors.length} 条）`, realErrors.slice(0, 5))
  if (realErrors.length) console.log(realErrors.join('\n'))
} catch (e) {
  failed += 1
  console.error('浏览器冒烟执行异常：', e)
  try {
    if (page1) await page1.screenshot({ path: `${shotDir}/error.png` })
  } catch {}
} finally {
  await browser.close()
  console.log(`\n========================================`)
  console.log(`浏览器冒烟结果：\x1b[32m ${passed} 通过 \x1b[0m / \x1b[31m ${failed} 失败 \x1b[0m`)
  console.log(`截图目录：${shotDir}`)
  if (failed > 0) process.exitCode = 1
}
