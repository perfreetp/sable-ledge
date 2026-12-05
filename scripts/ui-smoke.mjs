/* UI 冒烟：图层开关（底质单独查看）、滚轮缩放、CSV 导出点击；采集运行时异常 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const URL = 'http://127.0.0.1:4173/';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9336;
const userData = resolve(root, 'node_modules/.cache/chrome-ui-profile');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${userData}`,
  '--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
  '--ignore-gpu-blocklist', '--window-size=1920,1080', 'about:blank',
], { stdio: ['ignore', 'pipe', 'pipe'] });
chrome.stderr.on('data', () => {});
const getJson = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();
async function waitDevTools() {
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) { try { if ((await getJson('/json/version')).webSocketDebuggerUrl) return; } catch {} await sleep(300); }
  throw new Error('devtools timeout');
}
function cdp(ws) {
  let id = 0; const pending = new Map(); const issues = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result); }
    else if (msg.method === 'Runtime.exceptionThrown') issues.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') issues.push('[console] ' + (msg.params.args ?? []).map((a) => a.value ?? a.description ?? a.type).join(' '));
  });
  return { issues, send(method, params = {}) { const myId = ++id; return new Promise((res, rej) => { pending.set(myId, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: myId, method, params })); }); } };
}
const evalJs = async (c, expression) => { const r = await c.send('Runtime.evaluate', { expression, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
const shot = async (c, name) => { const s = await c.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(root, `shots/${name}.png`), Buffer.from(s.data, 'base64')); console.log('SHOT', name); };
const clickText = async (c, selector, text) => evalJs(c, `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.textContent.includes(${JSON.stringify(text)})); if (!el) return 'NOT-FOUND'; el.click(); return 'clicked'; })()`);
const wheel = async (c, x, y, dy) => c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: dy, button: 'none' });

try {
  await waitDevTools();
  const list = await getJson('/json/list');
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  const c = cdp(ws);
  await c.send('Runtime.enable'); await c.send('Page.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await c.send('Page.navigate', { url: URL });
  for (let i = 0; i < 60; i++) { await sleep(500); if (await evalJs(c, `!!document.querySelector('.ramp-handle') && document.querySelectorAll('.map-label').length === 6`)) break; }
  await sleep(1000);

  // 1) 只开底质：关地形、关适宜分级，开底质
  console.log('toggle substrate on:', await clickText(c, '.layer-row', '底质判读'));
  await sleep(400);
  console.log('toggle terrain off:', await clickText(c, '.layer-row', '地形底图'));
  await sleep(300);
  console.log('toggle suitability off:', await clickText(c, '.layer-row', '适宜分级'));
  await sleep(800);
  const layerState = await evalJs(c, `JSON.stringify({
    switches: [...document.querySelectorAll('.layer-row')].map(r => ({ name: r.querySelector('.layer-name').textContent, on: r.classList.contains('on') })),
    substrateLegend: !!document.querySelector('.substrate-legend'),
  })`);
  console.log('LAYERS', layerState);
  await shot(c, 'ui-substrate-only');

  // 2) 关斑块图层
  console.log('toggle patches off:', await clickText(c, '.layer-row', '斑块叠加校核'));
  await sleep(600);
  const patchVis = await evalJs(c, `getComputedStyle(document.querySelector('.map-labels')).display`);
  console.log('labels display after patches off:', patchVis);
  await shot(c, 'ui-no-patches');

  // 3) 滚轮缩放地图
  const rect = JSON.parse(await evalJs(c, `(() => { const r=document.querySelector('.map-host canvas').getBoundingClientRect(); return JSON.stringify({x:r.x+r.width/2,y:r.y+r.height/2}); })()`));
  for (let i = 0; i < 6; i++) { await wheel(c, rect.x, rect.y, -240); await sleep(120); }
  await sleep(800);
  const zoom = await evalJs(c, `document.querySelector('.sb-right')?.textContent.match(/缩放\\s*(\\d+)%/)?.[1] ?? null`);
  console.log('ZOOM after wheel:', zoom + '%');
  await shot(c, 'ui-zoomed');

  // 4) CSV 导出点击
  console.log('csv click:', await clickText(c, '.topbar-actions .btn', '统计CSV'));
  await sleep(1000);
  const csvToast = await evalJs(c, `document.querySelector('.toast')?.textContent?.replace(/\\s+/g,' ').trim() ?? null`);
  console.log('CSV TOAST:', csvToast);

  console.log(c.issues.length ? 'ISSUES:\n' + c.issues.join('\n') : 'NO RUNTIME ISSUES');
  ws.close();
} catch (err) {
  console.error('UI SMOKE FAILED:', err);
  process.exitCode = 1;
} finally {
  chrome.kill();
  setTimeout(() => process.exit(process.exitCode ?? 0), 400);
}
