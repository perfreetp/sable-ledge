/**
 * 导出链路验证（不依赖 headless 浏览器的下载管线）：
 * 在页面内钩住 URL.createObjectURL 与 anchor.click，捕获应用生成的导出 Blob，
 * 在页面上下文中校验 JSON / PNG / 汇报 HTML / WebM 的内容，并把前三者落盘到 shots/downloads。
 * 用法：node scripts/export-check.mjs [baseUrl]
 */
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const dlDir = resolve(root, 'shots', 'downloads');
rmSync(dlDir, { recursive: true, force: true });
mkdirSync(dlDir, { recursive: true });

const base = process.argv[2] || 'http://127.0.0.1:5173';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const pageErrors = [];
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  defaultViewport: { width: 1600, height: 900 },
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--no-first-run', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => pageErrors.push(String(e.stack || e.message)));
page.on('console', (m) => {
  if (m.type() === 'error' && !/ReadPixels|GPU stall/i.test(m.text())) console.log('[CONSOLE.ERROR]', m.text().slice(0, 400));
});

// 在页面脚本前安装导出捕获钩子
await page.evaluateOnNewDocument(() => {
  window.__exportBlobs = [];
  let lastBlob = null;
  const origCreate = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    lastBlob = blob;
    return origCreate(blob);
  };
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && lastBlob) {
      window.__exportBlobs.push({ name: this.download, size: lastBlob.size, type: lastBlob.type, blob: lastBlob });
    }
    return origClick.apply(this, arguments);
  };
});

await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean(window.__oceanScene), { timeout: 45000 });
await sleep(3500);

async function waitExport(predicate, timeoutMs, label) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const count = await page.evaluate(() => window.__exportBlobs.length);
    for (let i = 0; i < count; i++) {
      const meta = await page.evaluate((idx) => {
        const e = window.__exportBlobs[idx];
        return { name: e.name, size: e.size, type: e.type };
      }, i);
      if (predicate(meta)) return { index: i, meta };
    }
    await sleep(600);
  }
  throw new Error(`等待导出 ${label} 超时；已捕获：${await page.evaluate(() => JSON.stringify(window.__exportBlobs.map((e) => e.name)))}`);
}

const results = {};

// 1) JSON
await page.click('[data-export="json"]');
const jsonExp = await waitExport((m) => m.name.endsWith('.json'), 20000, 'JSON');
results.json = await page.evaluate(async (idx) => {
  const e = window.__exportBlobs[idx];
  const text = await e.blob.text();
  return {
    name: e.name, size: e.size,
    hasDensityCurve: text.includes('densityCurve'),
    hasMarkers: text.includes('keyMarkers'),
    hasTerrain: text.includes('Marching Squares'),
    frame40density80: text.includes('"f": 40') && text.includes('"v": 80'),
    vel14: text.includes('"v": 1.4'),
  };
}, jsonExp.index);
writeFileSync(join(dlDir, results.json.name), await page.evaluate(async (idx) => await (await window.__exportBlobs[idx].blob.text()), jsonExp.index), 'utf8');

// 2) PNG
await page.click('[data-export="png"]');
const pngExp = await waitExport((m) => m.name.endsWith('.png'), 20000, 'PNG');
results.png = await page.evaluate(async (idx) => {
  const e = window.__exportBlobs[idx];
  const buf = new Uint8Array(await e.blob.arrayBuffer());
  const magic = Array.from(buf.subarray(0, 8)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return { name: e.name, size: e.size, magicOk: magic === '89504e470d0a1a0a' };
}, pngExp.index);
const pngB64 = await page.evaluate(async (idx) => {
  const buf = await window.__exportBlobs[idx].blob.arrayBuffer();
  let bin = '';
  const u8 = new Uint8Array(buf);
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(bin);
}, pngExp.index);
writeFileSync(join(dlDir, results.png.name), Buffer.from(pngB64, 'base64'));

// 3) 汇报 HTML（异步逐帧截图）
await page.click('[data-export="report"]');
const htmlExp = await waitExport((m) => m.name.endsWith('.html'), 150000, 'HTML');
results.report = await page.evaluate(async (idx) => {
  const e = window.__exportBlobs[idx];
  const text = await e.blob.text();
  return {
    name: e.name, size: e.size,
    hasTitle: text.includes('项目汇报'),
    shotCount: (text.match(/data:image\/png;base64/g) || []).length,
    hasMarkerNotes: text.includes('绕隆起') && text.includes('凹槽汇聚'),
    hasCurveSvg: text.includes('<svg'),
    hasRegionTable: text.includes('框选密度区域') || text.includes('密度区'),
  };
}, htmlExp.index);
writeFileSync(join(dlDir, results.report.name), await page.evaluate(async (idx) => await window.__exportBlobs[idx].blob.text(), htmlExp.index), 'utf8');

// 4) WebM 短片（完整播放 240 帧 + 字幕合成 + 编码）
await page.click('[data-export="video"]');
const webmExp = await waitExport((m) => m.name.endsWith('.webm'), 300000, 'WebM');
results.video = await page.evaluate(async (idx) => {
  const e = window.__exportBlobs[idx];
  const buf = new Uint8Array(await e.blob.arrayBuffer());
  const magic = Array.from(buf.subarray(0, 4)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return { name: e.name, size: e.size, type: e.type, ebmlMagic: magic === '1a45dfa3' };
}, webmExp.index);

console.log('\n===== EXPORT CHECK =====');
console.log(JSON.stringify(results, null, 2));
console.log(`pageErrors: ${pageErrors.length}`);
pageErrors.forEach((e) => console.log('  PAGEERROR:', e.split('\n').slice(0, 3).join(' | ')));

const ok =
  results.json?.hasDensityCurve && results.json?.hasMarkers && results.json?.frame40density80 && results.json?.vel14 &&
  results.png?.magicOk && results.png.size > 20000 &&
  results.report?.hasTitle && results.report.shotCount >= 5 && results.report.hasMarkerNotes && results.report.hasCurveSvg &&
  results.video?.ebmlMagic && results.video.size > 100000 &&
  pageErrors.length === 0;

console.log(ok ? '\nEXPORT CHECK OK\n' : '\nEXPORT CHECK FAILED\n');
await browser.close();
process.exit(ok ? 0 : 1);
