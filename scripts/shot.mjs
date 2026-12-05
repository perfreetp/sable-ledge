/* 无头 Chrome CDP 校验脚本：截图 + 控制台异常采集 + DOM 状态回读
 * 用法: node scripts/shot.mjs <query> <outName> [waitMs] [width] [height]
 * 例:   node scripts/shot.mjs "?demo=tight" tight 8000 1920 1080
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const query = process.argv[2] ?? '';
const outName = process.argv[3] ?? 'shot';
const waitMs = Number(process.argv[4] ?? 8000);
const width = Number(process.argv[5] ?? 1920);
const height = Number(process.argv[6] ?? 1080);
const URL = `http://127.0.0.1:4173/${query}`;
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9333;
const userData = resolve(root, 'node_modules/.cache/chrome-shot-profile');
mkdirSync(resolve(root, 'shots'), { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${userData}`,
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    `--window-size=${width},${height}`,
    'about:blank',
  ],
  { stdio: ['ignore', 'pipe', 'pipe'] },
);

let chromeErr = '';
chrome.stderr.on('data', (d) => {
  chromeErr += d.toString();
});

async function getJson(pathname, method = 'GET') {
  const res = await fetch(`http://127.0.0.1:${PORT}${pathname}`, { method });
  return res.json();
}

async function waitForDevTools(timeout = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try {
      const v = await getJson('/json/version');
      if (v.webSocketDebuggerUrl) return v;
    } catch {
      /* retry */
    }
    await sleep(300);
  }
  throw new Error('Chrome DevTools endpoint not ready\n' + chromeErr.slice(-800));
}

function cdp(ws) {
  let id = 0;
  const pending = new Map();
  const events = [];
  const listeners = new Set();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve: res, reject: rej } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) rej(new Error(JSON.stringify(msg.error)));
      else res(msg.result);
    } else if (msg.method) {
      events.push(msg);
      for (const fn of listeners) fn(msg);
    }
  });
  return {
    send(method, params = {}) {
      const myId = ++id;
      return new Promise((resolveP, rejectP) => {
        pending.set(myId, { resolve: resolveP, reject: rejectP });
        ws.send(JSON.stringify({ id: myId, method, params }));
      });
    },
    onEvent(fn) {
      listeners.add(fn);
    },
    events,
  };
}

try {
  await waitForDevTools();
  // 找到 about:blank 页面 target
  let list = await getJson('/json/list');
  let page = list.find((t) => t.type === 'page');
  if (!page) {
    // 兜底：新建标签
    page = await getJson(`/json/new?${encodeURIComponent(URL)}`, 'PUT');
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.addEventListener('open', r, { once: true });
    ws.addEventListener('error', j, { once: true });
  });
  const client = cdp(ws);
  const consoleErrors = [];
  const exceptions = [];
  client.onEvent((msg) => {
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type)) {
      const text = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? a.type).join(' ');
      consoleErrors.push(`[console.${msg.params.type}] ${text}`);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      exceptions.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text ?? 'exception');
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry?.level === 'error') {
      consoleErrors.push(`[log] ${msg.params.entry.text}`);
    }
  });
  await client.send('Runtime.enable');
  await client.send('Log.enable');
  await client.send('Page.enable');
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await client.send('Page.navigate', { url: URL });
  await sleep(waitMs);

  const state = await client.send('Runtime.evaluate', {
    expression: `(() => {
      const q = (s) => document.querySelector(s);
      const qa = (s) => Array.from(document.querySelectorAll(s));
      const canvas = q('.map-host canvas');
      const hotPcts = qa('.patch-pct.hot').map((e) => e.textContent.trim());
      const labels = qa('.map-label').map((e) => e.textContent.trim());
      const rows = qa('.stat-table tbody tr').length;
      const loading = !!q('.map-loading');
      const err = q('.map-error')?.textContent ?? null;
      const pop = q('.detail-pop') ? q('.detail-pop').textContent.replace(/\\s+/g, ' ').trim().slice(0, 300) : null;
      const storyStep = qa('.story-step.done').length;
      const toast = q('.toast')?.textContent?.replace(/\\s+/g, ' ').trim() ?? null;
      const gl = canvas ? (() => { const c = canvas.getContext('webgl2') || canvas.getContext('webgl'); return c ? 'webgl-context-ok' : 'no-gl-context'; })() : 'no-canvas';
      return JSON.stringify({
        title: document.title,
        viewport: { innerW: window.innerWidth, innerH: window.innerHeight, dpr: window.devicePixelRatio },
        canvas: canvas ? { w: canvas.width, h: canvas.height, cssW: canvas.clientWidth, cssH: canvas.clientHeight } : null,
        gl, loading, err, hotPcts, labels, statRows: rows, pop, storyStep, toast,
        bodyTextLen: document.body.innerText.length,
      });
    })()`,
    returnByValue: true,
  });
  const domState = JSON.parse(state.result.value);
  console.log('DOM_STATE', JSON.stringify(domState, null, 2));
  if (consoleErrors.length) console.log('CONSOLE_ISSUES\n' + consoleErrors.join('\n'));
  if (exceptions.length) console.log('EXCEPTIONS\n' + exceptions.join('\n'));

  const shot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const outPath = resolve(root, `shots/${outName}.png`);
  writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
  console.log('SCREENSHOT', outPath);
  ws.close();
} catch (err) {
  console.error('SHOT SCRIPT FAILED:', err);
  process.exitCode = 1;
} finally {
  chrome.kill();
  setTimeout(() => process.exit(process.exitCode ?? 0), 300);
}
