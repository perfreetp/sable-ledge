// 扫描 src 下所有源码中出现的字符，按 MapLibre 的 256 码位块下载 CJK 字形 PBF，
// 本地化到 public/glyphs/cjk/，使应用在离线/无外部字体服务时也能渲染中文标注。
// 用法：node scripts/fetch-glyphs.mjs
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const outDir = join(root, 'public', 'glyphs', 'cjk');
mkdirSync(outDir, { recursive: true });

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc);
    else if (/\.(tsx?|css)$/.test(name)) acc.push(p);
  }
  return acc;
}

const chars = new Set();
for (const file of walk(srcDir)) {
  const text = readFileSync(file, 'utf8');
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    // 拉丁/数字块 + 所有 CJK 及全角标点/符号块
    if (cp <= 0x00ff || cp >= 0x2e80) chars.add(cp);
  }
}
const blocks = new Set();
for (const cp of chars) blocks.add(Math.floor(cp / 256) * 256);
const ranges = [...blocks].sort((a, b) => a - b).map((s) => `${s}-${s + 255}`);
console.log(`扫描 ${walk(srcDir).length} 个源文件，${chars.size} 个字符，需要 ${ranges.length} 个字形块`);
console.log('块范围:', ranges.join(', '));

const BASE = 'https://demotiles.maplibre.org/font/Noto%20Sans%20Regular';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchBlock(range) {
  const out = join(outDir, `${range}.pbf`);
  if (existsSync(out) && statSync(out).size > 1000) return { range, cached: true };
  const url = `${BASE}/${range}.pbf`;
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 500) throw new Error(`pbf too small: ${buf.length}`);
      writeFileSync(out, buf);
      return { range, bytes: buf.length };
    } catch (e) {
      lastErr = e;
      await sleep(400 * (attempt + 1));
    }
  }
  throw new Error(`下载失败 ${range}: ${lastErr?.message}`);
}

let ok = 0;
const queue = [...ranges];
const workers = Array.from({ length: 4 }, async () => {
  while (queue.length) {
    const range = queue.shift();
    const r = await fetchBlock(range);
    ok++;
    console.log(`[${ok}/${ranges.length}] ${r.range} ${r.cached ? 'cached' : `${r.bytes}B`}`);
    await sleep(80);
  }
});
await Promise.all(workers);
console.log(`完成：${ranges.length} 个字形块已就位 → ${relative(root, outDir)}`);
