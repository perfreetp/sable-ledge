/**
 * 聚焦验证：真实 Chrome 两个页签的登录态共享与“一个退出、另一个同步登出”，
 * 以及刷新持久化。使用手动 URL 轮询，规避 waitForFunction 的 rAF 轮询节流。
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
const check = (c, l, x) => {
  if (c) { passed++; console.log(`  \x1b[32m✓\x1b[0m ${l}`) }
  else { failed++; console.error(`  \x1b[31m✗ ${l}\x1b[0m`, x ?? '') }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const hashOf = (p) => p.evaluate(() => location.hash)
const clickText = (p, sel, text) =>
  p.evaluate(
    ({ sel, text }) => {
      const el = Array.from(document.querySelectorAll(sel)).find((x) => (x.textContent || '').includes(text))
      if (el) { el.click(); return true }
      return false
    },
    { sel, text },
  )

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  protocolTimeout: 60000,
  defaultViewport: { width: 1440, height: 900 },
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
})

try {
  const tabA = await browser.newPage()
  const errs = []
  tabA.on('pageerror', (e) => errs.push(e.message))
  await tabA.goto(BASE, { waitUntil: 'domcontentloaded' })
  await tabA.waitForSelector('.login-card', { timeout: 15000 })
  await clickText(tabA, '.demo-account', '陈德海 · 理事长')
  await sleep(2500)
  check((await hashOf(tabA)).includes('/batches'), '页签A 理事长登录进入批次页', await hashOf(tabA))
  await tabA.screenshot({ path: `${shotDir}/crosstab-1-a-loggedin.png` })

  // 页签B：同浏览器上下文，localStorage 共享 → 应直接是登录态
  const tabB = await browser.newPage()
  tabB.on('pageerror', (e) => errs.push(`B:${e.message}`))
  await tabB.goto(BASE, { waitUntil: 'domcontentloaded' })
  await sleep(2500)
  check((await hashOf(tabB)).includes('/batches'), '页签B 打开即共享登录态进入批次页', await hashOf(tabB))
  const bHasData = await tabB.evaluate(() => document.body.innerText.includes('PC-2026'))
  check(bHasData, '页签B 能看到本地批次数据')
  await tabB.screenshot({ path: `${shotDir}/crosstab-2-b-shared.png` })

  // 页签B 刷新 → 持久化
  await tabB.reload({ waitUntil: 'domcontentloaded' })
  await sleep(2500)
  check((await hashOf(tabB)).includes('/batches'), '页签B 刷新后仍登录', await hashOf(tabB))
  const bAfterReload = await tabB.evaluate(() => document.body.innerText.includes('PC-2026'))
  check(bAfterReload, '刷新后业务数据仍在')

  // 回到页签A，走真实 CDP 点击打开用户菜单并退出
  await tabA.bringToFront()
  await sleep(300)
  await tabA.click('.user-chip')
  await tabA.waitForSelector('.ant-dropdown-menu-item', { timeout: 5000 })
  await sleep(300)
  await tabA.screenshot({ path: `${shotDir}/crosstab-3-menu.png` })
  // 用 CDP 可信点击退出项（先拿到元素句柄）
  const logoutItem = await tabA.$$eval('.ant-dropdown-menu-item', (els) => {
    const el = els.find((x) => (x.textContent || '').includes('退出登录'))
    if (el) { el.setAttribute('data-test-logout', '1'); return true }
    return false
  })
  check(logoutItem, '找到退出登录菜单项')
  const logoutHandle = await tabA.$('[data-test-logout="1"]')
  await logoutHandle.click()

  // 手动轮询两个页签的 hash
  let aLogout = false
  let bSync = false
  for (let i = 0; i < 30; i += 1) {
    await sleep(300)
    const ha = await hashOf(tabA).catch(() => '')
    const hb = await hashOf(tabB).catch(() => '')
    if (ha.includes('/login')) aLogout = true
    if (hb.includes('/login')) bSync = true
    if (aLogout && bSync) break
  }
  check(aLogout, '页签A 退出后回到登录页')
  check(bSync, '页签B 经 storage 事件同步登出（核心跨页签要求）')
  await sleep(1000)
  await tabA.screenshot({ path: `${shotDir}/crosstab-4-a-logout.png` })
  await tabB.bringToFront()
  await sleep(500)
  await tabB.screenshot({ path: `${shotDir}/crosstab-5-b-synced.png` })
  const bLoginVisible = await tabB.evaluate(() => !!document.querySelector('.login-card'))
  check(bLoginVisible, '页签B 显示登录卡片')

  check(errs.length === 0, `无页面未捕获异常（${errs.length}）`, errs.slice(0, 3))
} catch (e) {
  failed++
  console.error('跨页签验证异常：', e)
} finally {
  await browser.close()
  console.log(`\n跨页签结果：\x1b[32m ${passed} 通过 \x1b[0m / \x1b[31m ${failed} 失败 \x1b[0m`)
  if (failed > 0) process.exitCode = 1
}
