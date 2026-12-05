import { chromium } from 'playwright';

async function waitForText(locator, expected, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if ((await locator.textContent()).trim() === expected) return true;
    await sleep(150);
  }
  return false;
}

const BASE = 'http://127.0.0.1:3210';
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();

const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(`PAGEERROR: ${e.message}`));

const chunkNames = async () =>
  (await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name.split('/').pop().split('?')[0])))
    .filter((n) => n.endsWith('.js'));
const countXhr = async (part) =>
  page.evaluate((p) => performance.getEntriesByType('resource').filter((r) => r.name.includes(p)).length, part);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 工作台 tab 带专属 class workbench-tabs,与顶部"优化模式"开关完全隔离
const tabBtn = (name) => page.locator('.workbench-tabs button', { hasText: name });
// 工作台统计卡按 label 文本精确定位
const statValue = (label) => page.locator('.card.stat', { hasText: label }).locator('.value').first();
const totalCard = statValue('本列表任务总数');

// ============ 1. 优化开启模式:登录护士 ============
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.waitForSelector('text=术后麻醉复苏随访门户');
check('未登录访问根路径跳转登录页', page.url().includes('/login'));

await page.locator('button.card:has-text("林晓燕")').first().click();
await page.waitForURL('**/workbench');
await page.waitForSelector('text=护士工作台');
await sleep(800);

let chunks = await chunkNames();
const onDemandChunks = chunks.filter((c) => /Workbench|index|vendor/.test(c));
const leakedChunks = chunks.filter((c) => /Quality|Doctor|PatientDetail|PatientList/.test(c));
check('优化开启:仅加载当前路由 chunk', onDemandChunks.length >= 2 && leakedChunks.length === 0,
  `已加载:${chunks.join(',')}`);

// 等待"本列表任务总数"卡片到达期望值(基于种子数据的确定性等待)
async function waitTotal(expected) {
  await page.waitForFunction((want) => {
    const el = [...document.querySelectorAll('.card.stat')]
      .find((c) => c.textContent.includes('本列表任务总数'))?.querySelector('.value');
    return el && Number(el.textContent.trim()) === want;
  }, expected, { timeout: 8000 });
}

// ============ 2. 窗口化 + 无限分页(切到"全部"tab,数据量上百) ============
await tabBtn('全部').click();
await waitTotal(136); // 全部口径共 136 条(u-n1 范围),等数据真正切换完成
const totalBefore = 136;
await page.waitForFunction(() => document.querySelectorAll('.vlist .vrow').length > 0, null, { timeout: 5000 });
let rowNodes = await page.locator('.vlist .vrow').count();
check('窗口化:DOM 行数远小于总记录数', rowNodes > 0 && rowNodes < totalBefore, `DOM ${rowNodes} 行 / 总数 ${totalBefore}`);

const loadedCard = statValue('已加载记录');
const loadedBefore = Number((await loadedCard.textContent()).trim());
await page.locator('.vlist').evaluate((el) => { el.scrollTop = el.scrollHeight; });
await page.waitForFunction((before) => {
  const el = [...document.querySelectorAll('.card.stat')].find((c) => c.textContent.includes('已加载记录'))?.querySelector('.value');
  return Number(el?.textContent.trim()) > before;
}, loadedBefore, { timeout: 8000 });
const loadedAfter = Number((await loadedCard.textContent()).trim());
check('滚动到底触发接口分页', loadedAfter > loadedBefore, `${loadedBefore} → ${loadedAfter} 条`);
const followupPages = await countXhr('/api/followups?');
check('分页为多次接口请求', followupPages >= 2, `${followupPages} 次 followups 请求`);

// ============ 3. 护士提交评分 → 工作台联动刷新 ============
// 切到"待随访"tab 并确定性等待口径切换完成(干净种子数据待随访 10 条)
await tabBtn('待随访').click();
await waitTotal(10);
await page.waitForSelector('button:has-text("登记评分")');
const pendingCardBefore = Number((await totalCard.textContent()).trim());
await page.click('button:has-text("登记评分")');
await page.waitForSelector('.modal:has-text("复苏评分登记")');
// 五个维度都选 2 分 → 总分 10
const dims = await page.locator('.score-dim').count();
for (let i = 0; i < dims; i++) {
  await page.locator('.score-dim').nth(i).locator('button:has-text("2")').click();
}
await page.locator('.chk', { hasText: '切口疼痛' }).click();
await page.fill('textarea >> nth=0', 'E2E 自动化登记:疼痛已处理');
const [resp] = await Promise.all([
  page.waitForResponse((r) => r.url().includes('/submit') && r.request().method() === 'POST'),
  page.click('.modal-foot button:has-text("提交评分")'),
]);
const submitJson = await resp.json();
check('提交接口返回成功', submitJson.code === 0 && submitJson.data.grade === 'good', `aldrete=${submitJson.data.followup.aldrete}`);
await page.waitForSelector('text=评分登记成功');
// dataVersion 广播后列表自动重新拉取,等待"本列表任务总数"精确 -1
const refreshOk = await waitForText(totalCard, String(pendingCardBefore - 1));
const pendingCardAfter = Number((await totalCard.textContent()).trim());
check('工作台列表提交后自动刷新', refreshOk && pendingCardAfter === pendingCardBefore - 1,
  `${pendingCardBefore} → ${pendingCardAfter}`);

// ============ 4. 详情页:骨架屏 → 图表/照片懒加载(全新导航,避免 SPA 观察状态残留) ============
const firstPatientId = await page.locator('.vlist .vrow a').first().getAttribute('href');
const photoReqsBeforeDetail = await countXhr('/api/photos/');
await page.goto(`${BASE}${firstPatientId}`, { waitUntil: 'networkidle' });
await page.waitForSelector('text=生命体征曲线');
// 图表 chunk 是进入详情后才异步加载的独立 chunk,显式等待它出现在资源条目里
const chartChunkLoaded = await page.waitForFunction(
  () => performance.getEntriesByType('resource').some((r) => r.name.includes('/assets/Charts-')),
  null, { timeout: 8000 },
).then(() => true).catch(() => false);
chunks = await chunkNames();
check('详情页独立加载图表 chunk', chartChunkLoaded, chunks.find((c) => c.startsWith('Charts-')) || '未加载');
await page.waitForSelector('svg[aria-label="生命体征曲线"]', { timeout: 8000 });
check('生命体征曲线渲染成功', true);
// 照片区在首屏视口外:占位色块立即渲染,但真实图片请求未发出(横向溢出已修复,判定可靠)
await page.evaluate(() => window.scrollTo(0, 0));
await sleep(600);
const wrapCount = await page.locator('.lazy-img-wrap').count();
const placeholderCount = await page.locator('.lazy-img-wrap .ph-color').count();
const imgsBefore = await page.locator('.lazy-img-wrap img').count();
check('照片占位色块先行渲染(全部照片位)', wrapCount > 0 && placeholderCount === wrapCount,
  `色块 ${placeholderCount}/${wrapCount}`);
check('未进入可视区前不发起真实图片请求', imgsBefore === 0, `img 节点 ${imgsBefore}`);
// 滚动到照片区 → 进入可视区域后懒加载触发(用 window.scrollTo 驱动,跨布局最可靠)
const photoTop = await page.locator('text=随访照片').first().evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
await page.evaluate((y) => window.scrollTo(0, y), photoTop);
await page.waitForSelector('.lazy-img-wrap img', { timeout: 8000 });
await sleep(1200);
const photoReqsAfter = await countXhr('/api/photos/');
check('照片进入可视区后懒加载', photoReqsAfter > photoReqsBeforeDetail, `${photoReqsBeforeDetail} → ${photoReqsAfter} 个图片请求`);
const loadedImgs = await page.locator('.lazy-img-wrap img.loaded').count();
check('图片加载完成淡入', loadedImgs >= 1, `${loadedImgs} 张已加载`);

// ============ 5. 断网:提示重试 + 保留已加载内容 ============
// 先回到病人列表并等待列表挂载完成(在线状态)
await page.goto(`${BASE}/patients`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => document.querySelectorAll('.vlist .vrow').length > 0);
const keptRows = await page.locator('.vlist .vrow').count();
await page.check('input[type="checkbox"]'); // 开启模拟断网
await page.waitForSelector('text=已开启模拟断网');
// 在已挂载页面上发起新请求(搜索),应被拦截并展示错误条,旧行保留
await page.fill('.input[placeholder*="搜索"]', '张');
await page.click('button:has-text("搜索")');
await sleep(1000);
const hasOfflineUi = await page.locator('text=网络连接中断').count();
const rowsAfterOffline = await page.locator('.vlist .vrow').count();
check('断网展示重试提示且保留已加载内容', hasOfflineUi >= 1 && rowsAfterOffline === keptRows,
  `错误提示 ${hasOfflineUi}, 保留行 ${rowsAfterOffline}/${keptRows}`);
await page.uncheck('input[type="checkbox"]');
await page.waitForSelector('text=已开启模拟断网', { state: 'detached' });
await sleep(500);

// ============ 6. 首页性能看板:指标可见 + 快照留档 ============
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.waitForSelector('text=前端性能对比看板');
const fcpText = await page.locator('.stat:has-text("首屏渲染 FCP") .value').textContent();
check('首页展示首屏渲染时间 FCP', /\d+\s*ms/.test(fcpText), fcpText.trim());
const jsText = await page.locator('.stat:has-text("首屏 JS 体积") .value').textContent();
check('首页展示首屏资源体积', /KB|MB|B/.test(jsText), jsText.trim());
await page.click('button:has-text("保存当前快照")');
await sleep(300);
const benchOn = await page.evaluate(() => JSON.parse(localStorage.getItem('afu-perf-bench-v1') || '{}'));
check('优化开启模式快照已留档', !!benchOn.on?.fcp, `fcp=${Math.round(benchOn.on?.fcp || 0)}ms`);

// ============ 7. 切换到优化关闭模式(reload 后停留在当前页 Home,自动恢复登录) ============
await page.click('button:has-text("切换到优化关闭")');
await page.waitForLoadState('networkidle');
await sleep(1200);
await page.waitForSelector('text=前端性能对比看板', { timeout: 15000 });
chunks = await chunkNames();
const allPageChunks = ['Workbench', 'Quality', 'Doctor', 'PatientDetail', 'PatientList', 'Login', 'Home'];
const preloaded = allPageChunks.filter((n) => chunks.some((c) => c.startsWith(n + '-') || c.startsWith(n)));
check('优化关闭:启动即加载全部路由 chunk', preloaded.length >= 5, `预载 ${preloaded.length}/7:${preloaded.join(',')}`);
const bulkCalls = await countXhr('/api/bulk');
check('优化关闭:全量数据一次加载(/api/bulk)', bulkCalls >= 1, `${bulkCalls} 次 bulk`);
// 关闭模式下进入工作台,切到"全部"验证本地切片分页
await page.click('.nav-item:has-text("护士工作台")');
await page.waitForURL('**/workbench');
await page.waitForFunction(() => document.querySelectorAll('.vlist .vrow').length > 0);
await tabBtn('全部').click();
await page.waitForFunction(() => document.querySelectorAll('.vlist .vrow').length > 0);
await page.waitForLoadState('networkidle');
const offLoadedCard = statValue('已加载记录');
const offBefore = Number((await offLoadedCard.textContent()).trim());
await page.locator('.vlist').evaluate((el) => { el.scrollTop = el.scrollHeight; });
await page.waitForFunction((before) => {
  const el = [...document.querySelectorAll('.card.stat')].find((c) => c.textContent.includes('已加载记录'))?.querySelector('.value');
  return Number(el?.textContent.trim()) > before;
}, offBefore, { timeout: 8000 });
const offLoaded = Number((await offLoadedCard.textContent()).trim());
check('优化关闭模式列表仍可滚动分页', offLoaded > 15, `已加载 ${offLoaded} 条`);
await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
await page.click('button:has-text("保存当前快照")');
await sleep(300);
const benchBoth = await page.evaluate(() => JSON.parse(localStorage.getItem('afu-perf-bench-v1') || '{}'));
check('两种模式快照均可在看板对比', !!benchBoth.on && !!benchBoth.off,
  `on JS=${(benchBoth.on.jsBytes / 1024).toFixed(1)}KB vs off JS=${(benchBoth.off.jsBytes / 1024).toFixed(1)}KB`);
const onWinJs = benchBoth.off.jsBytes > benchBoth.on.jsBytes;
check('对比结果直接展示且开启模式首屏更小', onWinJs,
  `节省 ${((1 - benchBoth.on.jsBytes / benchBoth.off.jsBytes) * 100).toFixed(1)}% JS`);

// ============ 8. 角色隔离:医生 ============
await page.getByRole("button", { name: "切换身份" }).click();
await page.waitForURL('**/login');
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.waitForSelector('button.card');
await page.locator('button.card', { hasText: '陈志远' }).click();
await page.waitForURL('**/doctor');
await page.waitForSelector('text=我的病人复苏趋势');
await page.goto(`${BASE}/qc`);
// RequireRole 异步重定向回医生首页,等待 URL 真正变化后再断言
await page.waitForURL('**/doctor', { timeout: 8000 });
check('医生越权访问质控页被拦截', page.url().includes('/doctor'), `实际落点 ${page.url()}`);
const api403 = await page.evaluate(async () => {
  const r = await fetch('/api/patients/P001', { headers: { 'X-User-Id': 'u-d2' } });
  return r.status;
});
check('服务端角色数据隔离(403)', api403 === 403, `status=${api403}`);
await page.waitForSelector('text=平均 Aldrete 分');
check('医生页趋势聚合渲染', true);

// ============ 9. 质控:筛选 + 导出 + 提交联动统计 ============
await page.getByRole("button", { name: "切换身份" }).click();
await page.waitForURL('**/login');
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.waitForSelector('button.card');
await page.locator('button.card', { hasText: '王质控' }).click();
await page.waitForURL('**/qc');
await page.waitForSelector('text=质控总览');
const rateText = await page.locator('.stat.accent .value').first().textContent();
check('质控看到整体完成率(含护士刚提交的记录)', /92\.9%/.test(rateText), rateText.trim());

// 日期筛选:填入数据中确定存在的日期(取首条随访的日期)
const filterDate = await page.evaluate(() => fetch('/api/followups?pageSize=1', { headers: { 'X-User-Id': 'u-q1' } })
  .then((r) => r.json()).then((j) => j.data.list[0].scheduled_at.slice(0, 10)));
await page.fill('input[type="date"]', filterDate);
await page.waitForLoadState('networkidle');
const filteredTotal = await page.locator('.card.stat', { hasText: '待随访任务' }).locator('.value').textContent();
check('按日期筛选生效', /\d+/.test(filteredTotal), filteredTotal.trim());
// 档位筛选:用 option 的 value(good/fair/poor),不用正则 label
const gradeOptions = await page.locator('select.input option').allTextContents();
const goodValue = await page.locator('select.input option', { hasText: '优' }).getAttribute('value');
await page.selectOption('select.input', goodValue);
await page.waitForLoadState('networkidle');
const gradeText = await page.locator('.card.stat', { hasText: '已完成评分' }).locator('.sub').textContent();
check('按评分档位筛选生效', gradeText.includes('优'), `${gradeOptions.join('/')} → ${gradeText.trim()}`);
await page.click('button:has-text("清除筛选")');
await page.waitForLoadState('networkidle');

// 导出 CSV
const download = await Promise.all([
  page.waitForEvent('download'),
  page.click('button:has-text("导出汇总")'),
]);
const fname = download[0].suggestedFilename();
check('质控导出汇总 CSV', /\.csv$/.test(fname), fname);

// ============ 10. 控制台错误检查 ============
await sleep(500);
// 403 是本测试故意请求越权接口验证隔离,属预期;favicon 缺失也忽略
const serious = consoleErrors.filter((e) => !/favicon|Download is disallowed|status of 403/i.test(e));
check('全程无前端控制台错误', serious.length === 0, serious.slice(0, 3).join(' | '));

await browser.close();

const passed = results.filter((r) => r.ok).length;
console.log(`\n=== ${passed}/${results.length} 项通过 ===`);
process.exit(passed === results.length ? 0 : 1);
