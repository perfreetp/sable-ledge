import puppeteer from 'puppeteer-core';

const base = process.argv[2] || 'http://127.0.0.1:5173';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  defaultViewport: { width: 1600, height: 900 },
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--no-first-run',
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--disable-dev-shm-usage',
  ],
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[PAGEERROR]', e.stack || e.message));
page.on('console', (m) => console.log(`[CONSOLE.${m.type()}]`, m.text().slice(0, 800)));

await page.goto(`${base}/?frame=110`, { waitUntil: 'load', timeout: 60000 });
await new Promise((r) => setTimeout(r, 8000));

const diag = await page.evaluate(() => {
  const canvas = document.getElementById('stage');
  let glInfo = null;
  try {
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    glInfo = gl ? {
      version: gl.getParameter(gl.VERSION),
      renderer: gl.getParameter(gl.RENDERER),
      vendor: gl.getParameter(gl.VENDOR),
    } : 'no-gl-context';
  } catch (e) {
    glInfo = `gl-error: ${e.message}`;
  }
  return {
    url: location.href,
    title: document.title,
    hasApp: Boolean(document.querySelector('cc-app')),
    appHtmlLen: document.querySelector('cc-app')?.innerHTML.length ?? 0,
    hasScene: Boolean(window.__oceanScene),
    bootHidden: document.getElementById('bootOverlay')?.classList.contains('hide'),
    bootErr: document.getElementById('bootErr')?.textContent || null,
    canvasSize: canvas ? `${canvas.width}x${canvas.height}` : null,
    glInfo,
    bodyText: document.body.innerText.slice(0, 300),
    scripts: [...document.scripts].map((s) => s.src),
  };
});
console.log('[DIAG]', JSON.stringify(diag, null, 2));
await page.screenshot({ path: 'shots/diag.png' }).catch(() => {});
await browser.close();
