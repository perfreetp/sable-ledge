/**
 * 跟随相机最终验证：加载第 120 帧 → 点击「跟随颗粒」（应自动播放）→
 * 等待数秒后截图并输出跟随标签 / 轨迹点数 / 帧推进。
 */
import puppeteer from 'puppeteer-core';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const base = process.argv[2] || 'http://127.0.0.1:5173';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  defaultViewport: { width: 1600, height: 900 },
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--no-first-run', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message)));

await page.goto(`${base}/?frame=120`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => Boolean(window.__oceanScene), { timeout: 45000 });
await sleep(2500);
await page.click('cc-view-bar [data-cam="follow"]');
await sleep(5000);

const state = await page.evaluate(() => {
  const s = window.__oceanScene;
  return {
    frame: s.sim.frame,
    label: s.followLabel,
    trailPoints: s.followTrail.length,
    trailMesh: Boolean(s.trailMesh),
    cameraPos: { x: Math.round(s.camera.position.x), y: Math.round(s.camera.position.y), z: Math.round(s.camera.position.z) },
    playing: document.querySelector('cc-timeline [data-act="play"]')?.textContent,
  };
});
await page.screenshot({ path: join(root, 'shots', '06-follow-final.png') });
console.log(JSON.stringify(state, null, 2));
console.log('pageErrors:', errors.length, errors);
await browser.close();
process.exit(errors.length === 0 && state.trailPoints > 30 && state.frame > 120 ? 0 : 1);
