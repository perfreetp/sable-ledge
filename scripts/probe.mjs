import puppeteer from 'puppeteer-core';
import { existsSync } from 'node:fs';

const exe = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
  .find((p) => existsSync(p));
const browser = await puppeteer.launch({ executablePath: exe, headless: true,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
  defaultViewport: { width: 1600, height: 900 } });
const page = await browser.newPage();
const reqs = [];
page.on('response', (r) => { if (r.url().includes('/glyphs/')) reqs.push(`${r.status()} ${r.url().split('/glyphs/')[1]}`); });
page.on('console', (m) => { if (m.type() === 'error') console.log('[err]', m.text().slice(0, 300)); });
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
await new Promise((r) => setTimeout(r, 9000));
const info = await page.evaluate(() => {
  const a = window.__atlas;
  const map = a.getMapApi('overview').map;
  const dl = map.queryRenderedFeatures({ layers: ['district-label'] }).map((f) => f.properties.label);
  const cl = map.queryRenderedFeatures({ layers: ['stop-label-core'] }).map((f) => f.properties.name).slice(0, 12);
  const card = document.querySelector('.line-card');
  const activeLine = document.querySelector('.line-item.active .line-name')?.textContent ?? null;
  return {
    hash: location.hash,
    selection: a.state.selection,
    zoom: +map.getZoom().toFixed(2),
    loaded: map.loaded(),
    districtLabelsRendered: dl,
    coreLabelsRendered: cl,
    lineCardExists: !!card,
    lineCardRect: card ? JSON.stringify(card.getBoundingClientRect()) : null,
    activeLineInList: activeLine,
    lsKeys: Object.keys(localStorage),
  };
});
console.log(JSON.stringify(info, null, 2));
console.log('glyph responses:', reqs.length);
reqs.slice(0, 20).forEach((r) => console.log(' ', r));
await browser.close();
