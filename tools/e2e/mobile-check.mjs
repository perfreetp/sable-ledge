import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-sandbox'],
})
const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
await context.addInitScript(() => {
  localStorage.setItem('eg_theme', 'dark')
  localStorage.setItem('eg_skin', 'nebula')
  localStorage.setItem('eg_identity_id', 'u_cap_1')
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' })
await page.waitForSelector('.hero-title', { timeout: 15000 })
await page.waitForTimeout(1200)

const chipVisible = await page.locator('.countdown-text').isVisible().catch(() => false)
const cd = await page.locator('.hero-countdown').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth, children: el.children.length }))
const heroOverflow = await page.locator('.season-hero').evaluate((el) => el.scrollWidth - el.clientWidth)
const pageOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
console.log('countdown-text visible (expect false):', chipVisible)
console.log('countdown row:', JSON.stringify(cd))
console.log('hero overflow px:', heroOverflow, '| page overflow px:', pageOverflow)
await page.screenshot({ path: './shots/mobile-hero-viewport.png' })

// 滚到报名页底部，确认底部标签栏不遮挡最后一张卡片的操作按钮
await page.locator('.bottom-tabbar .bottom-tab', { hasText: '报名中心' }).click()
await page.waitForSelector('.reg-cards .reg-card', { timeout: 10000 })
await page.waitForTimeout(800)
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
await page.waitForTimeout(600)
const lastBtn = page.locator('.reg-cards .reg-card').last().locator('button').first()
const box = await lastBtn.boundingBox()
const tab = await page.locator('.bottom-tabbar').boundingBox()
const overlap = box && tab ? !(box.y + box.height <= tab.y || box.y >= tab.y + tab.height) : 'unknown'
console.log('last card button box:', JSON.stringify(box))
console.log('tabbar box:', JSON.stringify(tab), '| overlap with last button:', overlap)
await page.screenshot({ path: './shots/mobile-regs-bottom.png' })

console.log('page errors:', errors.length ? errors.join(' | ') : 'none')
await browser.close()
const ok = !chipVisible && cd.sw <= cd.cw + 2 && pageOverflow <= 2 && errors.length === 0 && overlap === false
console.log(ok ? 'MOBILE FIX CHECK PASS' : 'MOBILE FIX CHECK FAIL')
process.exit(ok ? 0 : 1)
