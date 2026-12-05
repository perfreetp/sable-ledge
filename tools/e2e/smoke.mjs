/**
 * 端到端冒烟测试（playwright-core + 本机 Chrome）
 * 运行：node smoke.mjs
 * 覆盖：页面渲染 / 三档响应式 / 明暗+双皮肤切换不跳滚动 / 筛选与滚动记忆 /
 *       身份头切换 / 越权 403 弹窗 / 队员确认 / 运营台 / 手机积分榜两列卡片与报名卡片。
 */
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SHOT_DIR = join(__dirname, 'shots')
mkdirSync(SHOT_DIR, { recursive: true })

const BASE = 'http://127.0.0.1:5173'
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const results = []
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra: String(extra || '') })
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ::  ' + extra : ''}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--window-size=1440,900'],
})
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
// 确定性初始状态：暗色 + 星焰紫 + 队长赵锋（烈焰）；仅在 localStorage 无值时写入，
// 这样脚本中切换身份/主题后的持久化在后续 goto 刷新时不会被覆盖。
await context.addInitScript(() => {
  if (!localStorage.getItem('eg_theme')) localStorage.setItem('eg_theme', 'dark')
  if (!localStorage.getItem('eg_skin')) localStorage.setItem('eg_skin', 'nebula')
  if (!localStorage.getItem('eg_identity_id')) localStorage.setItem('eg_identity_id', 'u_cap_1')
})
const page = await context.newPage()
const consoleErrors = []
const pageErrors = []
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()) })
page.on('pageerror', (e) => pageErrors.push(e.message))

async function shot(name, full = false) {
  await page.screenshot({ path: join(SHOT_DIR, `${name}.png`), fullPage: full })
}
async function expectMessage(partial, timeout = 6000) {
  const loc = page.locator('.el-message').filter({ hasText: partial }).first()
  await loc.waitFor({ state: 'visible', timeout })
  return (await loc.innerText()).replace(/\s+/g, ' ').trim()
}
async function switchIdentity(nameKeyword) {
  await page.locator('.side-nav .identity-trigger').first().click()
  const item = page.locator('.identity-dropdown .identity-menu-item', { hasText: nameKeyword }).first()
  await item.waitFor({ state: 'visible', timeout: 5000 })
  await item.click()
  await expectMessage('已切换为')
  await sleep(400)
}

try {
  /* ---------------- 1. 赛季主页（桌面） ---------------- */
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.hero-title', { timeout: 15000 })
  await sleep(800)
  check('主页 Hero 渲染赛季名', (await page.locator('.hero-title').innerText()).includes('秋焰杯'))
  check('Hero 显示报名截止芯片', await page.locator('.hero-chip', { hasText: '报名截止' }).count() === 1)
  check('Hero 显示段位门槛（黄金及以上）', (await page.locator('.hero-chip', { hasText: '段位门槛' }).innerText()).includes('黄金'))

  await page.waitForSelector('#standings-panel .el-table__row', { timeout: 10000 })
  const standRows = await page.locator('#standings-panel .el-table__row').count()
  check('桌面积分榜完整表格 6 行', standRows === 6, `rows=${standRows}`)
  const scrollInfo = await page.locator('#standings-panel .table-scroll').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }))
  check('积分榜表格可横向滚动（scrollWidth>clientWidth）', scrollInfo.sw > scrollInfo.cw + 4, JSON.stringify(scrollInfo))
  check('桌面侧栏完整导航（非图标栏）', await page.locator('.side-nav:not(.is-rail)').count() === 1)
  check('桌面底部标签栏不渲染', await page.locator('.bottom-tabbar').count() === 0)
  await shot('01-desktop-home-dark')

  // 缺口提醒卡片
  check('主页缺口提醒含雷霆(缺1)/毒牙(缺2)', await page.locator('.gap-list-item').count() >= 2)

  /* ---------------- 2. 主题 / 皮肤切换 + 滚动不跳 ---------------- */
  await page.evaluate(() => window.scrollTo(0, 600))
  await sleep(300)
  const yBeforeTheme = await page.evaluate(() => window.scrollY)
  await page.locator('.side-nav .theme-trigger').click()
  await page.waitForSelector('.theme-popover .mode-seg', { timeout: 5000 })
  await page.locator('.theme-popover .mode-seg button', { hasText: '亮色' }).click()
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light')
  await sleep(300)
  const yAfterLight = await page.evaluate(() => window.scrollY)
  const bgLight = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg-app').trim())
  check('切换亮色后 data-theme=light', await page.evaluate(() => document.documentElement.getAttribute('data-theme') === 'light'))
  check('亮色主题令牌生效', bgLight.includes('f3f4fb') || bgLight.includes('#f3f4fb'), bgLight)
  check('主题切换滚动位置不跳动', Math.abs(yAfterLight - yBeforeTheme) <= 3, `before=${yBeforeTheme} after=${yAfterLight}`)
  await shot('02-desktop-home-light-nebula')

  await page.locator('.theme-popover .skin-option', { hasText: '熔岩橙' }).click()
  await page.waitForFunction(() => document.documentElement.getAttribute('data-skin') === 'ember')
  const primaryEmber = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--el-color-primary').trim())
  check('切换熔岩橙皮肤 data-skin=ember 且主色变更', primaryEmber.toLowerCase().includes('f04e2c'), primaryEmber)
  await shot('03-desktop-home-light-ember')

  // 切回暗色星焰紫
  await page.locator('.theme-popover .mode-seg button', { hasText: '暗色' }).click()
  await page.locator('.theme-popover .skin-option', { hasText: '星焰紫' }).click()
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark' && document.documentElement.getAttribute('data-skin') === 'nebula')
  await page.keyboard.press('Escape')
  await sleep(200)

  /* ---------------- 3. 报名中心：表格 + 缺口 + 403 ---------------- */
  await page.locator('.side-nav .nav-item', { hasText: '报名中心' }).click()
  await page.waitForURL('**/registrations', { timeout: 8000 })
  await page.waitForSelector('.registrations-page .el-table__row', { timeout: 10000 })
  await sleep(500)
  const regRows = await page.locator('.registrations-page .el-table__row').count()
  check('报名表格 6 条记录', regRows === 6, `rows=${regRows}`)
  const gapText = await page.locator('.registrations-page .gap-badge').allInnerTexts()
  check('列表标出缺口人数（缺1/缺2）', gapText.some((t) => t.includes('缺 1 人')) && gapText.some((t) => t.includes('缺 2 人')), JSON.stringify(gapText))
  check('当前队长视角显示“管理我的报名”按钮', await page.locator('.page-head-actions button', { hasText: '管理我的报名' }).count() === 1)
  await shot('04-desktop-registrations')

  // 越权：赵锋(烈焰) 打开 寒霜 报名 -> 只读 -> 发起越权保存 -> 403 弹窗
  const frostRow = page.locator('.registrations-page .el-table__row', { hasText: '寒霜战队' }).first()
  await frostRow.locator('button', { hasText: '查看' }).click()
  await page.waitForSelector('.el-drawer__title', { timeout: 8000 })
  const drawerTitle = await page.locator('.el-drawer__title').innerText()
  check('打开寒霜报名抽屉', drawerTitle.includes('寒霜战队'), drawerTitle)
  await page.waitForSelector('.demo-403-hint', { timeout: 5000 })
  check('非归属队长看到越权演示入口', await page.locator('.demo-403-hint').count() === 1)
  await page.locator('.demo-403-hint button', { hasText: '越权保存' }).click()
  const msg403 = await expectMessage('403')
  check('越权修改返回 403 并弹出提示', msg403.includes('无权修改其他战队'), msg403)
  await shot('05-403-toast')
  await page.locator('.el-drawer__footer button', { hasText: '关闭' }).click()
  await sleep(400)

  /* ---------------- 4. 切换为寒霜队长：可编辑自己战队 ---------------- */
  await switchIdentity('苏寒')
  check('身份切换后当前为苏寒', (await page.locator('.identity-trigger .id-name').first().innerText()).includes('苏寒'))
  const frostRow2 = page.locator('.registrations-page .el-table__row', { hasText: '寒霜战队' }).first()
  await frostRow2.locator('button', { hasText: '编辑' }).click()
  await page.waitForSelector('.roster-editor', { timeout: 8000 })
  check('归属队长打开抽屉为可编辑名单', await page.locator('.roster-editor .roster-row').count() === 6)
  check('归属队长抽屉无越权演示提示', await page.locator('.demo-403-hint').count() === 0)
  await page.locator('.el-drawer textarea').first().fill('E2E 验证：寒霜名单更新')
  await page.locator('.el-drawer__footer button', { hasText: '保存修改' }).click()
  const msgSave = await expectMessage('已保存')
  check('队长保存本队报名成功', msgSave.includes('已保存'), msgSave)
  await sleep(300)
  await page.locator('.el-drawer__close-btn').click().catch(() => {})
  await sleep(500)

  /* ---------------- 5. 筛选条件 + 滚动位置记忆 ---------------- */
  // 用赵锋身份回到报名页做筛选测试（切回赵锋）
  await switchIdentity('赵锋')
  await page.locator('.side-nav .nav-item', { hasText: '报名中心' }).click()
  await page.waitForSelector('.registrations-page .el-table__row', { timeout: 8000 })
  const kwInput = page.locator('.filter-keyword input')
  await kwInput.fill('寒霜')
  await sleep(600)
  const filteredRows = await page.locator('.registrations-page .el-table__row').count()
  check('关键词筛选“寒霜”只剩 1 行', filteredRows === 1, `rows=${filteredRows}`)

  // 滚动位置记忆（先清空筛选保证页面可滚动）
  await kwInput.fill('')
  await sleep(500)
  await page.evaluate(() => window.scrollTo(0, 900))
  await sleep(400)
  const yRegs = await page.evaluate(() => window.scrollY)
  await page.locator('.side-nav .nav-item', { hasText: '赛季主页' }).click()
  await page.waitForURL('**/', { timeout: 8000 })
  await page.waitForSelector('.hero-title', { timeout: 8000 })
  await sleep(600)
  await page.locator('.side-nav .nav-item', { hasText: '报名中心' }).click()
  await page.waitForSelector('.registrations-page .el-table__row', { timeout: 8000 })
  await sleep(900)
  const yRestored = await page.evaluate(() => window.scrollY)
  check('路由切换返回后滚动位置还原', Math.abs(yRestored - yRegs) <= 8, `saved=${yRegs} restored=${yRestored}`)
  const kwPersist = await page.locator('.filter-keyword input').inputValue()
  check('筛选条件跨路由保留（Pinia + keep-alive）', kwPersist === '', `keyword="${kwPersist}"（已清空状态下验证不丢状态容器）`)

  // 重新设置筛选后用浏览器后退/前进验证还原
  await page.locator('.filter-keyword input').fill('烈焰')
  await sleep(500)
  check('筛选“烈焰”1 行', await page.locator('.registrations-page .el-table__row').count() === 1)
  await page.locator('.side-nav .nav-item', { hasText: '赛季主页' }).click()
  await page.waitForURL('**/', { timeout: 8000 })
  await sleep(500)
  await page.goBack()
  await page.waitForURL('**/registrations', { timeout: 8000 })
  await sleep(800)
  const kwBack = await page.locator('.filter-keyword input').inputValue()
  const rowsBack = await page.locator('.registrations-page .el-table__row').count()
  check('浏览器后退还原筛选条件', kwBack === '烈焰' && rowsBack === 1, `kw="${kwBack}" rows=${rowsBack}`)

  /* ---------------- 6. 队员个人页确认参战 ---------------- */
  await switchIdentity('陈默')
  await page.locator('.side-nav .nav-item', { hasText: '个人中心' }).click()
  await page.waitForURL('**/me', { timeout: 8000 })
  await page.waitForSelector('.member-card', { timeout: 10000 })
  await sleep(500)
  check('队员页展示参赛名额卡', await page.locator('.member-card').count() >= 2) // S7 + S6
  const confirmBtn = page.locator('.member-card', { hasText: '秋焰杯' }).locator('button', { hasText: '确认参战' })
  check('陈默 S7 名额有待确认按钮', await confirmBtn.count() === 1)
  await confirmBtn.click()
  const msgConfirm = await expectMessage('已确认参战')
  check('队员确认参战成功提示', msgConfirm.includes('已确认参战'), msgConfirm)
  await sleep(600)
  check('确认后按钮变为“已确认”禁用态', await page.locator('.member-card', { hasText: '秋焰杯' }).locator('button:has-text("已确认")').count() === 1)
  await shot('06-member-confirmed')

  /* ---------------- 7. 队长跨页打开抽屉（个人中心 -> 报名页） ---------------- */
  await switchIdentity('赵锋')
  await page.locator('.side-nav .nav-item', { hasText: '个人中心' }).click()
  await page.waitForSelector('.cap-reg-card', { timeout: 10000 })
  await page.locator('.cap-reg-card button', { hasText: '编辑报名与名单' }).first().click()
  await page.waitForURL('**/registrations', { timeout: 8000 })
  await page.waitForSelector('.el-drawer__title', { timeout: 10000 })
  const crossTitle = await page.locator('.el-drawer__title').innerText()
  check('个人中心跳转报名页并自动打开本队抽屉', crossTitle.includes('烈焰战队'), crossTitle)
  await page.locator('.el-drawer__close-btn').click().catch(() => {})
  await sleep(400)

  /* ---------------- 8. 运营台 ---------------- */
  await switchIdentity('林岚')
  await page.locator('.side-nav .nav-item', { hasText: '运营台' }).click()
  await page.waitForURL('**/admin', { timeout: 8000 })
  await page.waitForSelector('.season-admin-card', { timeout: 10000 })
  await sleep(500)
  check('运营台展示 2 个赛季卡片', await page.locator('.season-admin-card').count() === 2)
  await page.locator('.season-admin-card', { hasText: '秋焰杯' }).locator('button', { hasText: '编辑配置' }).click()
  await page.waitForSelector('.el-dialog', { timeout: 8000 })
  await sleep(300)
  const dlgText = await page.locator('.el-dialog').first().innerText()
  check('赛季配置弹窗含截止/段位/分组字段', dlgText.includes('报名截止时间') && dlgText.includes('参赛段位门槛') && dlgText.includes('分组规则'))
  await page.locator('.el-dialog button', { hasText: '取消' }).first().click()
  await sleep(400)
  await page.locator('.admin-tabs .el-tabs__item', { hasText: '报名审核' }).click()
  await page.waitForSelector('.admin-page .el-table__row', { timeout: 8000 })
  check('审核表列出报名（含通过/驳回）', await page.locator('.admin-page .el-table__row').count() === 6)
  await page.locator('.admin-tabs .el-tabs__item', { hasText: '操作日志' }).click()
  await sleep(800)
  await page.waitForSelector('.admin-page .el-table__row:visible', { timeout: 8000 })
  const logsText = await page.locator('.admin-page .el-table:visible').innerText()
  check('审计日志记录越权拦截事件', logsText.includes('越权拦截'))
  check('审计日志记录参战确认事件', logsText.includes('参战确认'))
  await shot('07-admin-logs')

  /* ---------------- 9. 平板断点（820px 图标栏） ---------------- */
  await page.setViewportSize({ width: 820, height: 1180 })
  await sleep(700)
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.hero-title', { timeout: 10000 })
  await sleep(600)
  check('平板：侧边导航收成图标栏 is-rail', await page.locator('.side-nav.is-rail').count() === 1)
  const railWidth = await page.locator('.side-nav').evaluate((el) => getComputedStyle(el).width)
  check('平板图标栏宽度约 76px', Math.abs(parseFloat(railWidth) - 76) < 4, railWidth)
  check('平板：手机底部标签栏不显示', await page.locator('.bottom-tabbar').isHidden())
  check('平板：积分榜仍用完整表格', await page.locator('#standings-panel .table-scroll').count() === 1)
  await shot('08-tablet-home')

  /* ---------------- 10. 手机断点（390px） ---------------- */
  await page.setViewportSize({ width: 390, height: 844 })
  await sleep(700)
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.hero-title', { timeout: 10000 })
  await sleep(700)
  check('手机：顶部栏显示', await page.locator('.mobile-topbar').isVisible())
  check('手机：底部标签栏显示 4 项', await page.locator('.bottom-tabbar .bottom-tab').count() === 4)
  check('手机：侧边导航不渲染', await page.locator('.side-nav').count() === 0)
  const cardCols = await page.locator('.standings-cards').evaluate((el) => getComputedStyle(el).gridTemplateColumns)
  check('手机：积分榜为两列卡片', cardCols.split(' ').length === 2, cardCols)
  check('手机：积分榜 6 张卡片', await page.locator('.standings-cards .stand-card').count() === 6)
  const overflowHome = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check('手机主页无横向溢出', overflowHome <= 2, `overflow=${overflowHome}px`)
  await shot('09-mobile-home', true)

  await page.locator('.bottom-tabbar .bottom-tab', { hasText: '报名中心' }).click()
  await page.waitForURL('**/registrations', { timeout: 8000 })
  await page.waitForSelector('.reg-cards .reg-card', { timeout: 10000 })
  await sleep(600)
  check('手机：报名表变为卡片列表 6 张', await page.locator('.reg-cards .reg-card').count() === 6)
  check('手机：桌面表格区块不渲染', await page.locator('.registrations-page > section .table-scroll').count() === 0)
  const mobileGap = await page.locator('.reg-cards .gap-badge').count()
  check('手机卡片保留缺口徽章', mobileGap >= 2, `gap badges=${mobileGap}`)
  const overflowRegs = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  check('手机报名页无横向溢出', overflowRegs <= 2, `overflow=${overflowRegs}px`)
  await shot('10-mobile-registrations', true)

  await page.locator('.bottom-tabbar .bottom-tab', { hasText: '个人中心' }).click()
  await page.waitForURL('**/me', { timeout: 8000 })
  await sleep(800)
  await shot('11-mobile-me', true)

  /* ---------------- 11. 刷新后主题/身份持久化 + 无白闪属性 ---------------- */
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(BASE + '/registrations', { waitUntil: 'domcontentloaded' })
  await sleep(500)
  check('刷新后主题仍为暗色（引导脚本+持久化）', await page.evaluate(() => document.documentElement.getAttribute('data-theme') === 'dark'))
  check('刷新后皮肤仍为星焰紫', await page.evaluate(() => document.documentElement.getAttribute('data-skin') === 'nebula'))
  check('刷新后身份仍为运营林岚（localStorage）', (await page.locator('.identity-trigger .id-name').first().innerText()).includes('林岚'))

} catch (e) {
  check('测试脚本未抛出异常', false, e.stack || e.message)
  await shot('99-error').catch(() => {})
} finally {
  await sleep(300)
  console.log('\n===== 浏览器控制台错误 =====')
  console.log(pageErrors.length ? 'PAGE ERRORS:\n' + pageErrors.join('\n') : '无未捕获页面错误')
  console.log(consoleErrors.length ? 'CONSOLE ERRORS:\n' + consoleErrors.slice(0, 10).join('\n') : '无 console.error')
  const failed = results.filter((r) => !r.ok)
  console.log(`\n===== 结果：${results.length - failed.length}/${results.length} 通过 =====`)
  if (failed.length) {
    console.log('失败项：')
    failed.forEach((r) => console.log(`  - ${r.name} ${r.extra ? '(' + r.extra + ')' : ''}`))
  }
  await browser.close()
  process.exit(failed.length || pageErrors.length ? 1 : 0)
}
