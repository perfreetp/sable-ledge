import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'scripts', 'shots'), { recursive: true });
const exe = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
  .find((p) => existsSync(p));

const browser = await puppeteer.launch({
  executablePath: exe, headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  defaultViewport: { width: 1600, height: 900 },
});
const page = await browser.newPage();
page.on('console', (m) => console.log(`[console.${m.type()}]`, m.text().slice(0, 500)));
page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 800) ?? e.message));
page.on('requestfailed', (r) => console.log('[reqfail]', r.url().slice(0, 160), r.failure()?.errorText));
page.on('response', (r) => { if (r.status() >= 400) console.log('[http', r.status(), ']', r.url().slice(0, 160)); });

await page.goto(process.env.SMOKE_URL || 'http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
await new Promise((r) => setTimeout(r, 15000));
const state = await page.evaluate(() => ({
  rootHtmlLen: document.getElementById('root')?.innerHTML.length ?? 0,
  hasLoading: !!document.querySelector('.loading-screen'),
  hasHeader: !!document.querySelector('.app-header'),
  canvases: document.querySelectorAll('canvas').length,
  mapHosts: document.querySelectorAll('.map-canvas-host').length,
  atlas: !!window.__atlas,
  dataReady: !!window.__atlas?.runtime?.data,
  bodyText: document.body.innerText.slice(0, 300),
}));
console.log('STATE:', JSON.stringify(state, null, 2));
await page.screenshot({ path: join(root, 'scripts', 'shots', 'diag-overview.png') });
await browser.close();
