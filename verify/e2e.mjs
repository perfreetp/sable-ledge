// 端到端交互验证（puppeteer-core + 本机 Chrome）：
// 断面页核算读数 → 平面页选中 CS-03 窄斑 → 拖拽顶点 → 回断面页核对核算变化 → 收集控制台错误
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173';
const SHOT = (name) => path.join(__dirname, 'shots', name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--window-size=1680,1050', '--force-device-scale-factor=1'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1680, height: 1050 });

const consoleErrors = [];
const pageErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => pageErrors.push(err.message));

const results = {};

// ---------- 1. 断面页（默认 #section，CS-03 典型） ----------
await page.goto(`${BASE}/#section`, { waitUntil: 'networkidle0' });
await sleep(1200);
await page.screenshot({ path: SHOT('e2e-1-section.png'), fullPage: true });

results.sectionBefore = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.account-table tbody tr')];
  const pick = (tr) => [...tr.querySelectorAll('td')].map((td) => td.innerText.replace(/\s+/g, ' ').trim());
  const csChip = document.querySelector('.sec-chip.active .cid')?.innerText.trim();
  const narrow = document.querySelector('.narrow-callout')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 120);
  return { activeSection: csChip, narrowCallout: narrow, rows: rows.map(pick) };
});

// ---------- 2. 进入平面页 ----------
await page.evaluate(() => [...document.querySelectorAll('.view-tab')].find((b) => b.innerText.includes('平面')).click());
await sleep(1800);
await page.screenshot({ path: SHOT('e2e-2-plan-overview.png') });

results.planStats = await page.evaluate(() =>
  [...document.querySelectorAll('.plan-toolbar .stat-chip')].map((c) => c.innerText.replace(/\s+/g, ' ').trim()));
results.vacancyCount = await page.evaluate(() => document.querySelectorAll('.vac-item').length);

// ---------- 3. 选中覆盖 CS-03 的苦草右岸窄斑 P-SP-VN-R-g0-t0-p5 并定位 ----------
const selected = await page.evaluate(() => {
  const app = window.__app;
  if (!app) return { ok: false, reason: 'no __app bridge' };
  app.selectPatch('P-SP-VN-R-g0-t0-p5');
  app.focusPatch('P-SP-VN-R-g0-t0-p5');
  return { ok: true, patch: app.state.patches.find((p) => p.id === 'P-SP-VN-R-g0-t0-p5')?.area };
});
await sleep(900);
await page.screenshot({ path: SHOT('e2e-3-patch-selected.png') });
results.selected = selected;

// ---------- 4. 找到最贴近 CS-03 断面线的手柄并沿断面法向拖拽 ----------
const dragInfo = await page.evaluate(() => {
  const sc = window.__planScene;
  const river = window.__river;
  if (!sc || !river) return { ok: false, reason: 'no scene' };
  const cs03 = river.SECTIONS.find((s) => s.id === 'CS-03');
  const C = cs03.center; const n = cs03.normal;
  // Paper 工程坐标 = (math.x, -math.y)；断面法向在工程坐标中的方向
  const dProj = { x: n.x, y: -n.y };
  const Cp = { x: C.x, y: -C.y };
  const view = sc.scope.view;
  let best = null;
  sc.handlePoints.forEach((hp, i) => {
    // 断面线方向为 dProj（=断面法向 n 的工程坐标映射）；
    // 顶点到断面线(w=0)的垂直距离取叉积，选距离最小的手柄（最贴近 CS-03 断面）
    const distLine = Math.abs((hp.x - Cp.x) * dProj.y - (hp.y - Cp.y) * dProj.x);
    const uCoord = (hp.x - Cp.x) * dProj.x + (hp.y - Cp.y) * dProj.y;
    if (!best || distLine < best.distLine) best = { i, distLine, uCoord, hp: { x: hp.x, y: hp.y } };
  });
  if (!best) return { ok: false, reason: 'no handles' };
  const sv = view.projectToView(sc.handlePoints[best.i]);
  const rect = sc.canvas.getBoundingClientRect();
  // 屏幕上的断面线方向（缩放无旋转）
  const z = view.zoom;
  return {
    ok: true,
    index: best.i,
    distLine: best.distLine,
    uCoord: best.uCoord,
    startX: rect.left + sv.x,
    startY: rect.top + sv.y,
    dirX: dProj.x * z,
    dirY: dProj.y * z,
    zoom: z,
    handleCount: sc.handlePoints.length,
  };
});
results.dragInfo = dragInfo;

if (dragInfo.ok) {
  const { startX, startY, dirX, dirY } = dragInfo;
  const len = Math.hypot(dirX, dirY) || 1;
  const dx = (dirX / len) * 46; // 沿断面法向拖 46 屏幕像素
  const dy = (dirY / len) * 46;
  await page.mouse.move(startX, startY);
  await sleep(120);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(startX + (dx * i) / 12, startY + (dy * i) / 12);
    await sleep(25);
  }
  await sleep(200);
  await page.mouse.up();
  await sleep(600);
  await page.screenshot({ path: SHOT('e2e-4-after-drag.png') });
  results.editedFlagInPlan = await page.evaluate(() => {
    const chip = document.querySelector('.patch-info');
    return chip?.innerText.replace(/\s+/g, ' ').trim();
  });
  results.storeEdited = await page.evaluate(() =>
    window.__state.patches.find((p) => p.id === 'P-SP-VN-R-g0-t0-p5')?.edited);
}

// ---------- 5. 回断面页核对核算变化 ----------
await page.evaluate(() => [...document.querySelectorAll('.view-tab')].find((b) => b.innerText.includes('断面')).click());
await sleep(1000);
await page.screenshot({ path: SHOT('e2e-5-back-section.png'), fullPage: true });

results.sectionAfter = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.account-table tbody tr')];
  const pick = (tr) => [...tr.querySelectorAll('td')].map((td) => td.innerText.replace(/\s+/g, ' ').trim());
  const editNote = document.querySelector('.edit-note')?.innerText.replace(/\s+/g, ' ').trim() ?? null;
  const syncPill = document.querySelector('.sync-pill')?.innerText.replace(/\s+/g, ' ').trim();
  return { editNote, syncPill, rows: rows.map(pick) };
});

// ---------- 6. 参数联动：把苦草水深上限改为 1.8（触发防抖重生成），平面版本应变化 ----------
const versionBefore = await page.evaluate(() => window.__state.planVersion);
await page.evaluate(() => window.__app.updateSpecies('SP-VN', { depthMax: 1.8 }));
await sleep(900);
const versionAfter = await page.evaluate(() => window.__state.planVersion);
results.paramRegen = { versionBefore, versionAfter, regenerated: versionAfter > versionBefore };

console.log(JSON.stringify(results, null, 2));
console.log('\n--- console errors ---');
console.log(consoleErrors.length ? consoleErrors.join('\n') : '(none)');
console.log('--- page errors ---');
console.log(pageErrors.length ? pageErrors.join('\n') : '(none)');

await browser.close();

const vnBefore = results.sectionBefore.rows[0];
const vnAfter = results.sectionAfter.rows[0];
const coveredBefore = parseFloat(vnBefore?.[2]);
const coveredAfter = parseFloat(vnAfter?.[2]);
const checks = [
  ['断面页默认选中 CS-03', results.sectionBefore.activeSection?.includes('CS-03')],
  ['窄带提示文案含 1.20m 与 15m', !!results.sectionBefore.narrowCallout?.includes('1.20') && !!results.sectionBefore.narrowCallout?.includes('15')],
  ['核算表 4 个品种行', results.sectionBefore.rows.length === 4],
  ['平面统计 74 斑 / 8886 m²', results.planStats.some((s) => s.includes('74')) && results.planStats.some((s) => s.includes('8886'))],
  ['避让留空列表 5 条', results.vacancyCount === 5],
  ['E2E 选中窄斑成功', results.selected?.ok === true],
  ['拖拽手柄定位成功', dragInfo.ok === true],
  ['拖拽后斑块标记 edited', results.storeEdited === true],
  ['回断面页出现编辑联动提示', !!results.sectionAfter.editNote],
  ['苦草 CS-03 实铺宽度随拖拽变化', Number.isFinite(coveredBefore) && Number.isFinite(coveredAfter) && Math.abs(coveredAfter - coveredBefore) > 0.15,
    `before=${coveredBefore} after=${coveredAfter}`],
  ['参数修改触发重新铺斑', results.paramRegen.regenerated === true],
  ['无控制台错误', consoleErrors.length === 0 && pageErrors.length === 0],
];
let fail = 0;
console.log('\n===== E2E CHECKS =====');
for (const [name, ok, detail] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`);
  if (!ok) fail++;
}
process.exit(fail ? 1 : 0);
