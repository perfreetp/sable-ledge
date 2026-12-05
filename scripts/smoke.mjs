// 浏览器冒烟 + 交互验证脚本（puppeteer-core 驱动本机 Chrome）
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '..', 'test-shots');
fs.mkdirSync(outDir, { recursive: true });
// 清理上一轮的 CSV 产物，避免同名下载干扰
for (const f of fs.readdirSync(outDir).filter((x) => x.endsWith('.csv'))) {
  fs.rmSync(path.join(outDir, f), { force: true });
}
const csvPath = path.join(outDir, 'export-stakeout.csv');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:4174/';

const logs = [];
const errors = [];
function log(...a) {
  const line = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ');
  logs.push(line);
  console.log(line);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  defaultViewport: { width: 1600, height: 900 },
  args: ['--no-sandbox', '--disable-gpu', '--force-device-scale-factor=1', '--lang=zh-CN'],
});

let page = null;
try {
  page = await browser.newPage();
  page.on('console', (msg) => {
    const t = msg.type();
    if (t === 'error' || t === 'warning') {
      const text = msg.text();
      if (t === 'error') errors.push('CONSOLE-ERROR: ' + text);
      log(`[console.${t}]`, text.slice(0, 300));
    }
  });
  page.on('pageerror', (err) => errors.push('PAGEERROR: ' + err.message + '\n' + (err.stack || '')));

  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 60000 });
  await sleep(1800); // 首屏 focus 飞行动画 + 渲染

  // ---- 1. 基础渲染检查 ----
  const basic = await page.evaluate(() => {
    const st = window.__state;
    const chart = window.__chart;
    const canvas = document.querySelector('.chart-wrap canvas:not(.drag-overlay)');
    let nonZero = 0;
    let total = 0;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < d.length; i += 4) {
        total++;
        if (d[i] > 0) nonZero++;
      }
    }
    return {
      hasState: !!st,
      hasChart: !!chart,
      segments: st?.segmentCount,
      posts: st?.postCount,
      violations: st?.violationCount,
      curves: st?.track.curves.length,
      canvas: canvas ? { w: canvas.width, h: canvas.height } : null,
      paintedRatio: total ? nonZero / total : 0,
      specText: document.querySelector('.spec-table')?.innerText?.slice(0, 400) ?? null,
      alertRows: document.querySelectorAll('.alert-table tbody tr').length,
      productItems: document.querySelectorAll('.product-item').length,
      sectionRows: document.querySelectorAll('.section-row').length,
    };
  });
  log('BASIC', basic);
  if (!basic.hasState || !basic.hasChart) throw new Error('调试句柄未挂载');
  if (!basic.canvas || basic.paintedRatio < 0.01) throw new Error('ECharts 画布几乎空白');
  if (basic.segments < 500) throw new Error('标准赛道网段数异常: ' + basic.segments);
  if (basic.alertRows < 10) throw new Error('告警表行数异常: ' + basic.alertRows);
  await page.screenshot({ path: path.join(outDir, '01-standard.png') });
  log('spec report 摘要:\n' + basic.specText);

  // ---- 2. 功能7：点击告警行定位 ----
  await page.click('.alert-table tbody tr');
  await sleep(1000);
  const locate = await page.evaluate(() => ({
    activeRow: !!document.querySelector('.alert-table tr.active'),
    highlight: window.__state.highlightSegId,
    focusNonce: window.__state.focus?.nonce,
    segCard: document.querySelector('.seg-detail')?.innerText?.slice(0, 260) ?? null,
  }));
  log('LOCATE', locate);
  if (!locate.activeRow || !locate.highlight) throw new Error('告警行定位失败');
  if (!locate.segCard || !locate.segCard.includes(locate.highlight)) {
    throw new Error('右侧网段详情卡片未渲染: ' + locate.segCard);
  }
  await page.screenshot({ path: path.join(outDir, '02-locate.png') });

  // ---- 3. 功能2：批量套用 P25-E4 到全赛道 ----
  const productBtns = await page.$$('.product-item');
  await productBtns[4].click(); // P25-E4
  await sleep(150);
  await page.click('.apply-btn');
  await sleep(600);
  const applied = await page.evaluate(() => {
    const st = window.__state;
    const ids = new Set(st.layout.segments.map((g) => g.productId));
    return { productIds: [...ids], toast: document.querySelector('.toast')?.innerText ?? null };
  });
  log('APPLY', applied);
  if (applied.productIds.length !== 1 || applied.productIds[0] !== 'P25-E4') {
    throw new Error('批量套用未生效: ' + JSON.stringify(applied.productIds));
  }
  await page.screenshot({ path: path.join(outDir, '03-applied-p25.png') });

  // ---- 4. 功能9：CSV 导出（CDP 允许下载到测试目录并轮询文件） ----
  const csvDir = path.resolve(outDir);
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: csvDir });
  const beforeCsv = new Set(fs.readdirSync(csvDir).filter((f) => f.endsWith('.csv')));
  await page.click('.top-actions button.primary');
  let csvFile = null;
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    const found = fs.readdirSync(csvDir).filter((f) => f.endsWith('.csv') && !beforeCsv.has(f));
    if (found.length) {
      // 等待写入完成
      const fp = path.join(csvDir, found[0]);
      const s1 = fs.statSync(fp).size;
      await sleep(300);
      const s2 = fs.statSync(fp).size;
      if (s1 === s2 && s1 > 1000) {
        csvFile = fp;
        break;
      }
    }
  }
  if (!csvFile) throw new Error('CSV 下载文件未出现');
  fs.copyFileSync(csvFile, csvPath);
  const csv = fs.readFileSync(csvPath, 'utf8');
  log('CSV file', path.basename(csvFile), 'bytes', csv.length, '含网段表', csv.includes('网段表'), '含立柱表', csv.includes('立柱放样表'));
  if (!csv.includes('网段表') || !csv.includes('立柱放样表') || csv.length < 20000) {
    throw new Error('CSV 导出内容异常');
  }

  // ---- 5. 万段压测预设 + 性能 + 拖柱（功能4） ----
  const perf = await page.evaluate(async () => {
    const st = window.__state;
    const ch = window.__chart;
    const t0 = performance.now();
    st.switchPreset('stress');
    await new Promise((r) => setTimeout(r, 1600));
    const genMs = performance.now() - t0;
    // 全量重绘耗时（不合并帧）
    const rt0 = performance.now();
    ch.render();
    const renderMs = performance.now() - rt0;
    return {
      segments: st.segmentCount,
      posts: st.postCount,
      violations: st.violationCount,
      curves: st.track.curves.length,
      genMs: Math.round(genMs),
      renderMs: Math.round(renderMs),
      postPoints: ch.postPoints.length,
    };
  });
  log('STRESS', perf);
  if (perf.segments < 10000) throw new Error('压测赛道网段未过万: ' + perf.segments);
  await sleep(500);
  await page.screenshot({ path: path.join(outDir, '04-stress.png') });

  // ---- 5b. 回到标准预设，在合适缩放尺度下做真实拖柱（功能4） ----
  await page.evaluate(() => window.__state.switchPreset('standard'));
  await sleep(1400);

  const dragInfo = await page.evaluate(() => {
    const ch = window.__chart;
    const st = window.__state;
    const rect = document.querySelector('.chart-host').getBoundingClientRect();
    const degree = new Map();
    for (const g of st.layout.segments) {
      degree.set(g.postA, (degree.get(g.postA) ?? 0) + 1);
      degree.set(g.postB, (degree.get(g.postB) ?? 0) + 1);
    }
    let chosen = null;
    for (const pp of ch.postPoints) {
      if ((degree.get(pp.id) ?? 0) < 2) continue;
      const post = st.layout.posts.find((p) => p.id === pp.id);
      if (!post || post.s < 120 || post.s > st.track.totalLength - 120) continue;
      const xy = ch.chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [pp.x, pp.y]);
      const vx = rect.left + xy[0];
      const vy = rect.top + xy[1];
      const avoidLegend = vx < rect.left + 260 && vy < rect.top + 220;
      const avoidHint = vy > rect.bottom - 52 && vx < rect.left + 760;
      const avoidControls = vx > rect.right - 58 && vy > rect.bottom - 150;
      if (!avoidLegend && !avoidHint && !avoidControls) {
        chosen = { id: pp.id, vx, vy, s: post.s };
        break;
      }
    }
    return chosen;
  });
  log('DRAG target', dragInfo);
  if (!dragInfo) throw new Error('未找到可拖拽立柱');

  const dragStart = Date.now();
  await page.mouse.move(dragInfo.vx, dragInfo.vy);
  await sleep(120);
  await page.mouse.down();
  // 小步拖动 16 帧（标准赛道缩放合适，像素位移对应真实米级调整）
  for (let i = 1; i <= 16; i++) {
    await page.mouse.move(dragInfo.vx + i * 2.2, dragInfo.vy + Math.sin(i / 3) * 6);
    await sleep(18);
  }
  await page.mouse.up();
  const dragWallMs = Date.now() - dragStart;
  await sleep(700); // 等待提交重绘

  const dragAfter = await page.evaluate((id) => {
    const st = window.__state;
    const post = st.layout.posts.find((p) => p.id === id);
    const adjacent = st.layout.segments.filter((g) => g.postA === id || g.postB === id);
    const ov = document.querySelector('canvas.drag-overlay');
    return {
      sAfter: post?.s,
      draggingCleared: st.draggingPostId === null,
      adjacentSpacing: adjacent.map((g) => g.spacing),
      overlayFound: !!ov,
      overlayConnected: ov?.isConnected,
      overlayDisplay: ov ? ov.style.display : null,
    };
  }, dragInfo.id);
  log('DRAG wallMs', dragWallMs, 'BEFORE', dragInfo.s, 'AFTER', dragAfter);
  if (dragAfter.sAfter === dragInfo.s) throw new Error('拖柱后桩号未变化');
  if (!dragAfter.draggingCleared || !dragAfter.overlayFound || !dragAfter.overlayConnected || dragAfter.overlayDisplay !== 'none') {
    throw new Error('拖拽状态/overlay 异常: ' + JSON.stringify(dragAfter));
  }
  await page.screenshot({ path: path.join(outDir, '05-after-drag.png') });

  // ---- 6. 切换图层开关不报错 ----
  await page.click('.switch'); // 第一个 switch = 缓冲带
  await sleep(400);
  await page.screenshot({ path: path.join(outDir, '06-standard-buffer-off.png') });

  // ---- 7. 右侧报告切换到落地区 ----
  await page.evaluate(() => window.__state.selectZone('runout'));
  await sleep(900);
  const zoneReport = await page.evaluate(() => document.querySelector('.spec-table')?.innerText ?? '');
  log('ZONE report 摘要:\n' + zoneReport.slice(0, 500));
  if (!zoneReport.includes('台面') && !zoneReport.includes('落地区') && !zoneReport.includes('网高')) {
    throw new Error('区段报告未渲染');
  }

  log('SMOKE OK');
} catch (err) {
  errors.push('SCRIPT-FATAL: ' + (err?.stack || err));
  console.error('SMOKE FAILED:', err);
  try {
    await page?.screenshot({ path: path.join(outDir, '99-error.png') });
  } catch {}
  process.exitCode = 1;
} finally {
  await browser.close();
  fs.writeFileSync(path.join(outDir, 'console-errors.log'), errors.join('\n\n'), 'utf8');
  console.log('\n===== 收集到的错误 (' + errors.length + ') =====');
  for (const e of errors.slice(0, 30)) console.log(e.slice(0, 500));
}
