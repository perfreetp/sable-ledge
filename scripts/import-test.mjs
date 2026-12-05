/* 导入流程校验：CDP 直接给隐藏 file input 设置 GeoJSON 文件，验证解析/替换/渲染/统计 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const URL = 'http://127.0.0.1:4173/';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9335;
const userData = resolve(root, 'node_modules/.cache/chrome-import-profile');
const FIXTURE = resolve(root, 'scripts/fixtures/custom-patches.geojson');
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
  while (Date.now() - t0 < 20000) {
    try { if ((await getJson('/json/version')).webSocketDebuggerUrl) return; } catch {}
    await sleep(300);
  }
  throw new Error('devtools timeout');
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
    }
  });
  return {
    issues,
    send(method, params = {}) {
      const myId = ++id;
      return new Promise((res, rej) => { pending.set(myId, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: myId, method, params })); });
    },
  };
}
const evalJs = async (c, expression) => {
  const r = await c.send('Runtime.evaluate', { expression, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result.value;
};

try {
  await waitDevTools();
  const list = await getJson('/json/list');
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }); });
  const client = cdp(ws);
  await client.send('Runtime.enable');
  await client.send('Page.enable');
  await client.send('DOM.enable');
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await client.send('Page.navigate', { url: URL });
  for (let i = 0; i < 60; i++) {
    await sleep(500);
    if (await evalJs(client, `!!document.querySelector('.ramp-handle') && document.querySelectorAll('.map-label').length === 6`)) break;
  }
  await sleep(800);

  const doc = await client.send('DOM.getDocument', { depth: 0 });
  const inputNode = await client.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  console.log('file input nodeId:', inputNode.nodeId);
  await client.send('DOM.setFileInputFiles', { files: [FIXTURE], nodeId: inputNode.nodeId });
  await sleep(1800);

  const state = await evalJs(client, `JSON.stringify({
    labels: [...document.querySelectorAll('.map-label .ml-name')].map(e=>e.textContent),
    patchRows: [...document.querySelectorAll('.patch-item .patch-name')].map(e=>e.textContent),
    toast: document.querySelector('.toast')?.textContent.replace(/\\s+/g,' ').trim() ?? null,
    titleTag: document.querySelector('.title-tag')?.textContent ?? null,
    statPatchTotal: document.querySelector('.stat-table tfoot td:nth-child(3)')?.textContent ?? null,
  })`);
  console.log('IMPORT STATE', state);

  const shot = await client.send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(root, 'shots/imported-custom.png'), Buffer.from(shot.data, 'base64'));
  console.log('SCREENSHOT shots/imported-custom.png');
  console.log(client.issues.length ? 'ISSUES:\n' + client.issues.join('\n') : 'NO RUNTIME ISSUES');
  ws.close();
} catch (err) {
  console.error('IMPORT TEST FAILED:', err);
  process.exitCode = 1;
} finally {
  chrome.kill();
  setTimeout(() => process.exit(process.exitCode ?? 0), 300);
}
