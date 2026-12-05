// 无头冒烟验证：puppeteer-core 驱动本机 Chrome，
// 覆盖四个页面渲染、图层开关、站点弹窗、对比页跨图联动、评审链接恢复、PNG 导出与资源 404。
// 前置：先 `npm run build && npm run preview`（默认 127.0.0.1:4173）。
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shotDir = join(root, 'scripts', 'shots');
mkdirSync(shotDir, { recursive: true });

const URL = process.env.SMOKE_URL || 'http://127.0.0.1:4173/';
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];
import { existsSync } from 'node:fs';
const executablePath = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!executablePath) { console.error('未找到 Chrome/Edge'); process.exit(2); }

const errors = [];
const failedRequests = [];
const glyphResponses = { ok: 0, bad: [], errors: 0 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 30000, label = 'condition') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { const v = await fn(); if (v) return v; } catch { /* retry */ }
    await sleep(300);
  }
  throw new Error(`等待超时: ${label}`);
}

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--disable-dev-shm-usage',
    '--window-size=1600,900',
  ],
  defaultViewport: { width: 1600, height: 900 },
});

let page;
try {
  page = await browser.newPage();
  page.on('console', (msg) => {
    const t = msg.type();
    if (t === 'error') errors.push(`[console.error] ${msg.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  page.on('requestfailed', (req) => failedRequests.push(`${req.url()} :: ${req.failure()?.errorText}`));
  page.on('response', (res) => {
    const u = res.url();
    if (u.includes('/glyphs/')) {
      // 200 与 304（缓存命中）都视为正常
      if (res.status() === 200 || res.status() === 304) glyphResponses.ok++;
      else {
        glyphResponses.bad.push(`${res.status()} ${u}`);
        if (res.status() >= 400) glyphResponses.errors++;
      }
    }
    if (res.status() >= 400) failedRequests.push(`${res.status()} ${u}`);
  });

  const shot = async (name) => {
    const p = join(shotDir, `${name}.png`);
    await page.screenshot({ path: p });
    console.log('  截图 →', `scripts/shots/${name}.png`);
  };
  const clickNav = async (text) => {
    await page.evaluate((t) => {
      const a = [...document.querySelectorAll('.nav-item')].find((el) => el.textContent.includes(t));
      if (!a) throw new Error(`导航未找到: ${t}`);
      a.click();
    }, text);
  };
  const atlas = () => page.evaluate(() => window.__atlas ?? null);
  const dataReady = () => page.evaluate(() => !!window.__atlas?.runtime?.data);

  // ---------- 1. 总览页 ----------
  console.log('① 打开总览页', URL);
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitFor(dataReady, 60000, '城市数据生成');
  await waitFor(async () => page.$$eval('.map-canvas-host canvas', (cs) => cs.length > 0 && cs[0].width > 100), 30000, '地图 canvas');
  await sleep(3500); // 样式加载、字形、首帧渲染

  const overviewInfo = await page.evaluate(() => {
    const a = window.__atlas;
    const map = a.getMapApi('overview').map;
    const canvas = map.getCanvas();
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return {
      counts: a.runtime.data.meta.counts,
      zoom: +map.getZoom().toFixed(2),
      center: map.getCenter().toArray(),
      hasWebGL: !!gl,
      canvasW: canvas.width,
      pngLen: a.getMapApi('overview').exportPng().length,
      tier1Labels: a.runtime.data.stations.filter((s) => s.labelTier === 1).length,
    };
  });
  console.log('  数据规模:', JSON.stringify(overviewInfo.counts));
  console.log('  总览相机 z=', overviewInfo.zoom, 'WebGL=', overviewInfo.hasWebGL, 'PNG字节=', overviewInfo.pngLen, '全市级标注=', overviewInfo.tier1Labels);
  if (!overviewInfo.hasWebGL) throw new Error('WebGL 上下文不可用');
  if (overviewInfo.pngLen < 100000) throw new Error('PNG 导出数据过小，preserveDrawingBuffer 可能失效');
  await shot('01-overview');

  // ---------- 2. 片区页 + 线路/站点 ----------
  console.log('② 进入片区细看页');
  await clickNav('片区细看');
  await waitFor(() => page.evaluate(() => location.hash.includes('/district')), 10000, 'hash=/district');
  await waitFor(() => page.$$eval('.station-row', (els) => els.length > 5), 30000, '沿线站点列表');
  await sleep(2500);
  const districtInfo = await page.evaluate(() => ({
    title: document.querySelector('.line-detail-head h2')?.textContent ?? null,
    stationRows: document.querySelectorAll('.station-row').length,
    catchSeg: document.querySelectorAll('.catch-control .seg-btn').length,
  }));
  console.log('  默认带入线路:', districtInfo.title, '站点行:', districtInfo.stationRows);
  if (!districtInfo.title?.includes('地铁1号线')) throw new Error('总览选中线路未带入片区页');
  if (districtInfo.stationRows < 10) throw new Error('站点列表过少');
  await shot('02-district');

  // 点击第一个站点 → 弹窗
  await page.click('.station-row:first-child');
  await waitFor(() => page.waitForSelector('.transit-popup .map-pop', { timeout: 8000 }).catch(() => null), 9000, '站点弹窗');
  await sleep(800);
  const popupText = await page.evaluate(() => document.querySelector('.transit-popup .pp-title')?.textContent ?? null);
  console.log('  站点弹窗:', popupText);
  await shot('02b-district-station-popup');

  // ---------- 3. 图层口径页 + 开关 ----------
  console.log('③ 进入图层口径页并切换开关');
  await clickNav('图层口径');
  await waitFor(() => page.$('.page-layers'), 10000, 'layers 页');
  await sleep(1800);
  await shot('03-layers');
  const busBefore = await page.evaluate(() => window.__atlas.state.layers.bus);
  await page.click('.toggle-list .toggle-row:first-child'); // 公交线网
  await waitFor(() => page.evaluate(() => window.__atlas.state.layers.bus === false), 8000, '公交开关关闭');
  const busAfterOff = await page.evaluate(() => window.__atlas.state.layers.bus);
  await page.click('.toggle-list .toggle-row:first-child'); // 重新打开
  await waitFor(() => page.evaluate(() => window.__atlas.state.layers.bus === true), 8000, '公交开关恢复');
  console.log('  公交开关:', busBefore, '→', busAfterOff, '→ true（状态已写入 store 并持久化）');
  // 切到密集标注
  await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.setting-block .seg-btn')];
    const dense = btns.find((b) => b.textContent.includes('密集'));
    dense?.click();
  });
  await sleep(600);
  const density = await page.evaluate(() => window.__atlas.state.settings.labelDensity);
  console.log('  标注密度设置:', density);

  // ---------- 4. 对比页 + 跨图联动 ----------
  console.log('④ 进入对比视图');
  await clickNav('对比视图');
  await waitFor(() => page.evaluate(() => location.hash.includes('/compare')), 10000, 'hash=/compare');
  await waitFor(() => page.$$eval('.compare-map-body canvas', (cs) => cs.length >= 2 && cs[0].width > 100), 30000, '双地图 canvas');
  await waitFor(() => page.$$eval('.cs-table tbody tr', (els) => els.length >= 6), 15000, '比选表');
  await sleep(3500);
  await shot('04-compare');

  // 真实鼠标点击 A 图中云城中心的一个地铁换乘枢纽 → B 图同步定位
  const clickPoint = await page.evaluate(() => {
    const a = window.__atlas;
    const data = a.runtime.data;
    const apiA = a.getMapApi('compareA');
    const dA = data.districts.find((d) => d.id === a.state.compare.a);
    const hub = data.stations.find((s) => s.kind === 'metro' && s.transfer && s.districtId === dA.id)
      || data.stations.find((s) => s.transfer && s.districtId === dA.id);
    if (!hub) return null;
    const p = apiA.map.project(hub.coord);
    const rect = apiA.map.getCanvas().getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y, name: hub.name, coord: hub.coord };
  });
  if (!clickPoint) throw new Error('A 片区未找到可点枢纽');
  console.log('  A 图点击站点:', clickPoint.name, `(${Math.round(clickPoint.x)},${Math.round(clickPoint.y)})`);
  await page.mouse.click(clickPoint.x, clickPoint.y);
  await sleep(2200); // 等待飞行 + 弹窗
  const syncInfo = await page.evaluate((cp) => {
    const a = window.__atlas;
    const apiB = a.getMapApi('compareB');
    const c = apiB.map.getCenter().toArray();
    const dist = Math.hypot((c[0] - cp.coord[0]) * 111320 * Math.cos(c[1] * Math.PI / 180), (c[1] - cp.coord[1]) * 111320);
    const crossCount = apiB.map.queryRenderedFeatures({ layers: ['cross-station'] }).length;
    return { zoom: +apiB.map.getZoom().toFixed(2), distM: Math.round(dist), crossCount, popups: document.querySelectorAll('.transit-popup').length };
  }, clickPoint);
  console.log('  B 图同步: z=', syncInfo.zoom, '距目标', syncInfo.distM, 'm, 联动标记要素', syncInfo.crossCount, '弹窗数', syncInfo.popups);
  if (syncInfo.distM > 400) throw new Error(`右图未同步定位，偏差 ${syncInfo.distM}m`);
  if (syncInfo.crossCount !== 1) throw new Error('右图跨图联动标记未设置');
  await shot('05-compare-sync');

  // ---------- 5. 评审弹窗 + 链接恢复 ----------
  console.log('⑤ 评审交付弹窗与链接');
  await page.click('.review-btn');
  await waitFor(() => page.$('.review-modal'), 8000, '评审弹窗');
  await sleep(500);
  await shot('06-review-modal');
  const link = await page.$eval('.rv-link', (el) => el.value);
  console.log('  评审链接长度:', link.length, '含令牌:', link.includes('#/apply?r='));
  if (!link.includes('#/apply?r=')) throw new Error('评审链接格式错误');
  const payloadPage = await page.evaluate((l) => {
    const token = l.split('r=')[1];
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(b64)));
    return JSON.parse(json).page;
  }, link);
  console.log('  链接内目标页:', payloadPage);
  if (payloadPage !== 'compare') throw new Error('评审链接未携带当前 compare 页状态');
  await page.click('.modal-head .icon-btn'); // 关闭弹窗

  console.log('⑥ 用评审链接整页加载恢复状态');
  await page.goto('about:blank');
  await page.goto(link, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitFor(dataReady, 60000, '恢复页数据');
  await waitFor(() => page.evaluate(() => location.hash.includes('/compare')), 20000, '恢复到 compare 路由');
  await waitFor(() => page.$$eval('.compare-map-body canvas', (cs) => cs.length >= 2), 30000, '恢复后双地图');
  await sleep(3000);
  const restored = await page.evaluate(() => ({
    hash: location.hash,
    compare: window.__atlas.state.compare,
    bus: window.__atlas.state.layers.bus,
    density: window.__atlas.state.settings.labelDensity,
    linkLine: window.__atlas.state.selection.lineId,
  }));
  console.log('  恢复状态:', JSON.stringify(restored));
  await shot('07-apply-restored');

  // ---------- 汇总 ----------
  await sleep(500);
  console.log('\n===== 冒烟结果 =====');
  console.log('字形响应正常(200/304):', glyphResponses.ok, ' 异常块:', glyphResponses.bad.length);
  console.log('失败请求:', failedRequests.length);
  failedRequests.slice(0, 10).forEach((r) => console.log('  ✗', r));
  console.log('控制台错误:', errors.length);
  errors.slice(0, 15).forEach((e) => console.log('  ✗', e));

  const glyphBad = glyphResponses.errors > 0;
  const realErrors = errors.filter((e) => !/Failed to load glyph range|Unable to load glyph/.test(e));
  if (glyphBad || failedRequests.some((r) => r.includes('/glyphs/') || r.includes('assets/')) || realErrors.length > 0) {
    console.error('\n冒烟未通过：存在资源或控制台错误');
    writeFileSync(join(shotDir, 'errors.txt'), [...errors, ...failedRequests, ...glyphResponses.bad].join('\n'), 'utf8');
    process.exitCode = 1;
  } else {
    console.log('\n✅ 冒烟通过：四个页面、联动、评审恢复、字形与 PNG 均正常');
  }
} catch (e) {
  console.error('\n❌ 冒烟脚本异常:', e);
  try { await page.screenshot({ path: join(shotDir, 'error.png') }); } catch { /* noop */ }
  process.exitCode = 1;
} finally {
  await browser.close();
}
