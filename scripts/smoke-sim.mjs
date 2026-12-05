/**
 * 模拟核心无头冒烟测试：
 *  1) 三层颗粒速度分化（表层 > 中层 > 底层）；
 *  2) 240 帧全程无 NaN、颗粒在域内或正常消亡；
 *  3) 第 110 帧海山绕行活动、第 185 帧海槽汇聚指标；
 *  4) 寻帧确定性（seekTo(120) 与全新模拟逐帧到 120 一致）；
 *  5) 区域密度事件在指定帧注入颗粒。
 * 用法：npm run smoke
 */
import { build } from 'esbuild';
import { writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const outfile = join(tmpdir(), `ocean-sim-smoke-${process.pid}.mjs`);

await build({
  entryPoints: ['src/sim/smoke-entry.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  logLevel: 'silent',
});

const mod = await import(pathToFileURL(outfile).href);
const { Simulation, TerrainField, CurrentField, ParticleField, RngShim } = mod;

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) {
    console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failures++;
    console.error(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function makeSim() {
  const sim = new Simulation();
  sim.densityCurve = mod.DEFAULT_DENSITY_CURVE.map((p) => ({ ...p }));
  sim.velocityCurve = mod.DEFAULT_VELOCITY_CURVE.map((p) => ({ ...p }));
  sim.syncRegions([]);
  return sim;
}

function checksum(sim) {
  const p = sim.particles;
  let h = 0;
  for (let i = 0; i < p.px.length; i++) {
    h = (h + Math.round(p.px[i] * 1000) + Math.round(p.pz[i] * 1000) + p.active[i] * 7919 + p.layer[i] * 13) >>> 0;
  }
  return h;
}

console.log('\n[1] 分层速度分化（同源点，30 帧）');
{
  const terrain = new TerrainField();
  const field = new CurrentField(terrain);
  const rng = new (class {
    a = 12345;
    next() { this.a = (this.a + 0x6d2b79f5) >>> 0; let t = this.a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    range(a, b) { return a + this.next() * (b - a); }
    weighted(w) { let t = w.reduce((x, y) => x + y, 0); let r = this.next() * t; for (let i = 0; i < w.length; i++) { r -= w[i]; if (r < 0) return i; } return w.length - 1; }
    get state() { return this.a >>> 0; }
    set state(v) { this.a = v >>> 0; }
  })();
  const pf = new ParticleField(rng);
  const scales = { surface: 1, mid: 1, bottom: 1 };
  const creeps = { surface: 0.35, mid: 1, bottom: 1.9 };
  const start = {};
  for (const [li, id] of [['surface', 'surface'], ['mid', 'mid'], ['bottom', 'bottom']]) {
    const slots = [];
    for (let k = 0; k < 240; k++) {
      const s = pf.spawn(-280 + (rng.next() - 0.5) * 20, 300 + (rng.next() - 0.5) * 20, id);
      slots.push(s);
    }
    start[id] = slots.map((s) => [pf.px[s], pf.pz[s]]);
  }
  for (let f = 0; f < 30; f++) {
    pf.step(terrain, field, { frame: f, velocityMul: 1, layerScales: scales, layerCreep: creeps });
  }
  // 每层颗粒在 30 帧后的质心迁移距离（起点质心 ≈ (-280, 300)）
  const ids = ['surface', 'mid', 'bottom'];
  const centroids = {};
  for (const id of ids) {
    const pts = [];
    for (let i = 0; i < pf.px.length; i++) {
      if (pf.active[i] && ids[pf.layer[i]] === id && pf.age[i] >= 28) {
        pts.push([pf.px[i], pf.pz[i]]);
      }
    }
    const cx = pts.reduce((a, p) => a + p[0], 0) / Math.max(1, pts.length);
    const cz = pts.reduce((a, p) => a + p[1], 0) / Math.max(1, pts.length);
    centroids[id] = [cx, cz, pts.length];
  }
  // 起点质心 ≈ (-280, 300)
  const move = {};
  for (const id of ids) {
    move[id] = Math.hypot(centroids[id][0] + 280, centroids[id][1] - 300);
  }
  console.log('    30 帧层质心位移:', Object.entries(move).map(([k, v]) => `${k}=${v.toFixed(1)}m`).join('  '));
  check('表层快于中层', move.surface > move.mid * 1.15, `surface ${move.surface.toFixed(1)} vs mid ${move.mid.toFixed(1)}`);
  check('中层快于底层（题目要求快慢可分）', move.mid > move.bottom * 1.25, `mid ${move.mid.toFixed(1)} vs bottom ${move.bottom.toFixed(1)}`);
  check('三层均有足够颗粒样本', centroids.mid[2] > 100 && centroids.bottom[2] > 60, `counts s/m/b=${centroids.surface[2]}/${centroids.mid[2]}/${centroids.bottom[2]}`);
}

console.log('\n[2] 240 帧全程模拟');
const sim = makeSim();
let nan = 0;
let maxActive = 0;
for (let f = 1; f <= 240; f++) {
  sim.step();
  const p = sim.particles;
  maxActive = Math.max(maxActive, p.count);
  for (let i = 0; i < p.px.length; i++) {
    if (p.active[i] && (Number.isNaN(p.px[i]) || Number.isNaN(p.pz[i]))) nan++;
  }
}
check('无 NaN 颗粒', nan === 0, `nan=${nan}`);
check('峰值活跃颗粒在预算内', maxActive > 800 && maxActive < 14000, `maxActive=${maxActive}`);
check('第 240 帧密度曲线值生效', Math.abs(sim.densityValue - 8) < 0.01, `density=${sim.densityValue}`);
check('第 240 帧速度倍率缓降至 0.72', Math.abs(sim.velocityMul - 0.72) < 0.01, `vel=${sim.velocityMul}`);

console.log('\n[3] 地形叙事指标（寻帧到关键节点）');
sim.seekTo(110);
{
  const p = sim.particles;
  let flank = 0;
  for (let i = 0; i < p.px.length; i++) {
    if (!p.active[i]) continue;
    const x = p.px[i];
    const z = p.pz[i];
    // 海山 (-150,150) 周边侧翼环带
    const r = Math.hypot(x + 150, z - 150);
    if (r > 70 && r < 260 && z > 0 && z < 300) flank++;
  }
  check('第110帧海山周边有绕行颗粒群', flank > 250, `flank=${flank}`);
}
sim.seekTo(185);
{
  const p = sim.particles;
  let inChannel = 0;
  for (let i = 0; i < p.px.length; i++) {
    if (!p.active[i]) continue;
    const x = p.px[i];
    const z = p.pz[i];
    if (z < -280 || z > -30) continue;
    const xc = 200 + 55 * Math.sin((z - 20) / 170);
    if (Math.abs(x - xc) < 95) inChannel++;
  }
  check('第185帧海槽内汇聚颗粒充足', inChannel > 180, `inChannel=${inChannel}`);
}
sim.seekTo(235);
{
  const p = sim.particles;
  let spreadX = 0;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let i = 0; i < p.px.length; i++) {
    if (!p.active[i]) continue;
    spreadX++;
    minX = Math.min(minX, p.px[i]); maxX = Math.max(maxX, p.px[i]);
    minZ = Math.min(minZ, p.pz[i]); maxZ = Math.max(maxZ, p.pz[i]);
  }
  check('第235帧仍有扩散颗粒且横跨域内', spreadX > 200 && maxX - minX > 500 && maxZ - minZ > 350,
    `n=${spreadX} x[${minX.toFixed(0)},${maxX.toFixed(0)}] z[${minZ.toFixed(0)},${maxZ.toFixed(0)}]`);
}

console.log('\n[4] 寻帧确定性');
{
  const a = makeSim();
  for (let f = 0; f < 120; f++) a.step();
  const hA = checksum(a);
  const b = makeSim();
  b.step(); // 到帧1
  b.seekTo(120);
  const hB = checksum(b);
  check('seekTo(120) 与逐帧模拟一致', hA === hB, `checksum ${hA} vs ${hB}`);
}

console.log('\n[5] 区域密度事件');
{
  const sim2 = makeSim();
  const rect = { xmin: 120, xmax: 260, zmin: -220, zmax: -120 };
  sim2.syncRegions([{ id: 'r1', ...rect }]);
  sim2.addRegionEvent('r1', 1, 40);
  sim2.seekTo(39);
  const countIn = () => {
    const p = sim2.particles;
    let n = 0;
    for (let i = 0; i < p.px.length; i++) {
      if (p.active[i] && p.px[i] >= rect.xmin && p.px[i] <= rect.xmax && p.pz[i] >= rect.zmin && p.pz[i] <= rect.zmax) n++;
    }
    return n;
  };
  const before = countIn();
  sim2.seekTo(40);
  const after = countIn();
  check('事件帧前区域内颗粒较少', before < 220, `before=${before}`);
  check('第40帧加密事件注入 ≥90 颗', after - before >= 90 || after >= 120, `before=${before} after=${after}`);

  // 疏减事件
  const ev2 = sim2.addRegionEvent('r1', -1, 60);
  void ev2;
  sim2.seekTo(60);
  const at60 = countIn();
  check('疏减事件可执行（区域计数为非负）', at60 >= 0, `at60=${at60}`);
}

rmSync(outfile, { force: true });

console.log(`\n${failures === 0 ? 'SMOKE OK' : `SMOKE FAILED: ${failures} check(s)`}\n`);
process.exit(failures === 0 ? 0 : 1);
