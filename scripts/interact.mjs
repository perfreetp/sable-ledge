/* 交互校验：真实 CDP 鼠标拖拽色带断点 -> 验证红框/统计即时变化；
 * 再测试地图点选与高水位情景切换。
 * 用法: node scripts/interact.mjs
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const URL = 'http://127.0.0.1:4173/';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9334;
const userData = resolve(root, 'node_modules/.cache/chrome-interact-profile');
mkdirSync(resolve(root, 'shots'), { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${userData}`,
  '--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
  '--ignore-gpu-blocklist', '--window-size=1920,1080', 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
let chromeErr = '';
chrome.stderr.on('data', (d) => (chromeErr += d.toString()));

const getJson = async (p, m = 'GET') => (await fetch(`http://127.0.0.1:${PORT}${p}`, { method: m })).json();
async function waitDevTools() {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    try {
      const v = await getJson('/json/version');
      if (v.webSocketDebuggerUrl) return;
    } catch {}
    await sleep(300);
  }
  throw new Error('devtools timeout ' + chromeErr.slice(-500));
}

function cdp(ws) {
  let id = 0;
  const pending = new Map();
  const issues = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      issues.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      issues.push('[console] ' + (msg.params.args ?? []).map((a) => a.value ?? a.description ?? a.type).join(' '));
    }
  });
  return {
    issues,
    send(method, params = {}) {
      const myId = ++id;
      return new Promise((resolveP, rejectP) => {
        pending.set(myId, { resolve: resolveP, reject: rejectP });
        ws.send(JSON.stringify({ id: myId, method, params }));
      });
    },
  };
}

const evalJs = async (client, expression) => {
  const r = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description ?? ''));
  return r.result.value;
};
const shot = async (client, name) => {
  const s = await client.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(root, `shots/${name}.png`), Buffer.from(s.data, 'base64'));
  console.log('SCREENSHOT shots/' + name + '.png');
};
const mouse = async (client, type, x, y, buttons = 0) => {
  await client.send('Input.dispatchMouseEvent', {
    type, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10,
    button: type === 'mouseReleased' || type === 'mousePressed' ? 'left' : 'none',
    buttons: type === 'mousePressed' ? 1 : buttons, clickCount: 1,
  });
};

try {
  await waitDevTools();
  let list = await getJson('/json/list');
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  const client = cdp(ws);
  await client.send('Runtime.enable');
  await client.send('Page.enable');
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await client.send('Page.navigate', { url: URL });

  // 等待应用就绪
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    const ready = await evalJs(client, `!!document.querySelector('.ramp-handle') && !document.querySelector('.map-loading') && document.querySelectorAll('.map-label').length === 6`);
    if (ready) break;
  }
  await sleep(800);

  const before = await evalJs(client, `JSON.stringify({
    chips: [...document.querySelectorAll('.ramp-handle-val')].map(e=>e.textContent),
    hot: [...document.querySelectorAll('.patch-pct.hot')].map(e=>e.textContent),
    table0: document.querySelector('.stat-table tbody tr')?.innerText.replace(/\\s+/g,' ').trim(),
  })`);
  console.log('BEFORE DRAG', before);

  // 拖拽第一个断点（不适宜阈值）从 28% 到 48%
  const geo = JSON.parse(await evalJs(client, `(() => {
    const t = document.querySelector('.ramp-track').getBoundingClientRect();
    const h = document.querySelectorAll('.ramp-handle')[0].getBoundingClientRect();
    return JSON.stringify({ track: { x: t.x, y: t.y, w: t.width }, handle: { x: h.x + h.width/2, y: h.y + h.height/2 } });
  })()`));
  const startX = geo.handle.x;
  const startY = geo.handle.y;
  const targetX = geo.track.x + 0.48 * geo.track.w;
  console.log('DRAG', { startX: startX.toFixed(1), startY: startY.toFixed(1), targetX: targetX.toFixed(1) });
  await mouse(client, 'mouseMoved', startX, startY);
  await sleep(120);
  await mouse(client, 'mousePressed', startX, startY);
  for (let k = 1; k <= 16; k++) {
    const x = startX + (targetX - startX) * (k / 16);
    await mouse(client, 'mouseMoved', x, startY);
    await sleep(28);
  }
  await mouse(client, 'mouseReleased', targetX, startY, 1);
  await sleep(1400);

  const afterDrag = await evalJs(client, `JSON.stringify({
    chips: [...document.querySelectorAll('.ramp-handle-val')].map(e=>e.textContent),
    hot: [...document.querySelectorAll('.patch-pct.hot')].map(e=>e.textContent),
    hotNames: [...document.querySelectorAll('.patch-item.hot .patch-name')].map(e=>e.textContent),
    tableRows: [...document.querySelectorAll('.stat-table tbody tr')].map(tr=>tr.innerText.replace(/\\s+/g,' ').trim()),
    gridCanvas: !!document.querySelector('.map-host canvas'),
  })`);
  console.log('AFTER DRAG', afterDrag);
  await evalJs(client, `document.querySelector('.panel-right').scrollTop = 600`);
  await sleep(300);
  await shot(client, 'interact-drag-stats');
  await evalJs(client, `document.querySelector('.panel-right').scrollTop = 0`);

  // 地图点选（点击画布中心）
  const canvasRect = JSON.parse(await evalJs(client, `(() => { const r=document.querySelector('.map-host canvas').getBoundingClientRect(); return JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height}); })()`));
  const cx = canvasRect.x + canvasRect.w / 2;
  const cy = canvasRect.y + canvasRect.h / 2;
  await mouse(client, 'mouseMoved', cx, cy);
  await sleep(100);
  await mouse(client, 'mousePressed', cx, cy);
  await sleep(60);
  await mouse(client, 'mouseReleased', cx, cy);
  await sleep(900);
  const picked = await evalJs(client, `JSON.stringify({
    detailCell: document.querySelector('.detail-cell')?.textContent ?? null,
    pop: !!document.querySelector('.detail-pop'),
  })`);
  console.log('MAP CLICK', picked);
  await shot(client, 'interact-click');

  // 切换高水位情景（DOM click 触发 Solid handler）
  await evalJs(client, `[...document.querySelectorAll('.scenario-btn')].find(b=>b.textContent.includes('高水位'))?.click()`);
  await sleep(1400);
  const high = await evalJs(client, `JSON.stringify({
    activeScenario: document.querySelector('.scenario-btn.active')?.textContent.replace(/\\s+/g,' ').trim(),
    scenarioStat: document.querySelector('.scenario-stat')?.textContent.replace(/\\s+/g,' ').trim(),
    hot: [...document.querySelectorAll('.patch-pct.hot')].map(e=>e.textContent),
    rightBadge: document.querySelector('.detail-head .grade-badge')?.textContent.trim() ?? null,
    popBadge: document.querySelector('.detail-pop .grade-badge')?.textContent.trim() ?? null,
    score: document.querySelector('.detail-table .score-num')?.textContent.trim() ?? null,
  })`);
  console.log('HIGH SCENARIO', high);
  await shot(client, 'interact-high');

  if (client.issues.length) {
    console.log('RUNTIME ISSUES:\n' + client.issues.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('NO RUNTIME ISSUES');
  }
  ws.close();
} catch (err) {
  console.error('INTERACT FAILED:', err);
  process.exitCode = 1;
} finally {
  chrome.kill();
  setTimeout(() => process.exit(process.exitCode ?? 0), 300);
}
