/* 核心模型自检与案例标定：node 下经 esbuild 打包运行，不依赖 DOM/Pixi */
import { readFileSync } from 'node:fs';
import { buildScene, POOL_X, UPSTREAM_X, centerY, substrateName, COLS, CELL } from '../src/core/field';
import { recomputeGrades, recomputeAll, cellCenter } from '../src/core/pipeline';
import { computeStats } from '../src/core/overlay';
import { parsePatchesGeoJson, patchesToGeoJson } from '../src/core/geojson';
import { DEFAULT_BREAKS, STORY_BREAKS, GRADE_META } from '../src/core/suitability';

const t0 = Date.now();
const scene = buildScene();
const buildMs = Date.now() - t0;

function cellAt(wx: number, wy: number): number {
  const i = Math.floor((wx - scene.spec.x0) / CELL);
  const j = Math.floor((wy - scene.spec.y0) / CELL);
  return j * COLS + i;
}

function describeCell(label: string, wx: number, wy: number, breaks: typeof DEFAULT_BREAKS) {
  const k = cellAt(wx, wy);
  const c = cellCenter(scene, k);
  // 临时按指定断点重算该格得分展示（全量重算成本低）
  recomputeGrades(scene, breaks);
  const g = scene.grade[k];
  console.log(
    `  ${label} @(${wx.toFixed(0)},${wy.toFixed(0)}) cell#${k} [i${c.i},j${c.j}] ` +
      `水深=${scene.depth[k].toFixed(2)}m 流速=${scene.velocity[k].toFixed(2)}m/s ` +
      `底质=${substrateName(scene.substrate[k])} 得分=${scene.score[k]} 等级=${g < 0 ? '非淹没' : GRADE_META[g].name}`,
  );
}

console.log('=== 场景构建 ===');
console.log(`网格 ${scene.spec.cols}×${scene.spec.rows}=${scene.spec.cols * scene.spec.rows} 单元, 单元 ${CELL}m`);
console.log(`多波束测点 ${scene.soundings.length} 个; 构建+IDW 耗时 ${buildMs}ms`);

console.log('\n=== 关键锚点（生态水位）===');
describeCell('主深槽中心', scene.poolAnchor.x, scene.poolAnchor.y, DEFAULT_BREAKS);
describeCell('主深槽中心(收紧断点)', scene.poolAnchor.x, scene.poolAnchor.y, STORY_BREAKS);
describeCell('上游对照段中心', 160, centerY(160), DEFAULT_BREAKS);

function reportPatches(tag: string, breaks: typeof DEFAULT_BREAKS) {
  recomputeGrades(scene, breaks);
  const st = computeStats(scene);
  console.log(`\n--- ${tag} 断点 [${breaks.join(', ')}] ---`);
  console.log('  全网格等级面积(ha):', st.gridByGrade.map((a) => (a / 10000).toFixed(2)).join(' / '), `(淹没 ${st.waterCells} 格)`);
  for (const p of st.perPatch) {
    const parts = p.byGrade.map((a) => (a / 10000).toFixed(3));
    console.log(
      `  ${p.id} ${p.name.padEnd(12)} 总面积=${(p.total / 10000).toFixed(3)}ha ` +
        `等级面积ha[不,较低,适,最]=[${parts.join(', ')}] 不适宜占比=${p.unsuitablePct.toFixed(1)}%`,
    );
  }
  return st;
}

const stDefault = reportPatches('默认阈值', DEFAULT_BREAKS);
const stStory = reportPatches('收紧阈值(案例)', STORY_BREAKS);

console.log('\n=== 水位情景（默认断点）===');
for (const sid of ['low', 'eco', 'high'] as const) {
  recomputeAll(scene, sid, DEFAULT_BREAKS);
  const st = computeStats(scene);
  const water = st.waterCells;
  console.log(
    `  ${sid.padEnd(4)} 淹没格=${water} (${((water * CELL * CELL) / 10000).toFixed(2)}ha) ` +
      `网格等级ha[不,较低,适,最]=[${st.gridByGrade.map((a) => (a / 10000).toFixed(2)).join(', ')}]`,
  );
}
recomputeAll(scene, 'eco', DEFAULT_BREAKS);

// ---------- 案例不变量断言 ----------
const byId = (st: typeof stStory, id: string) => st.perPatch.find((p) => p.id === id)!;
const sc1Story = byId(stStory, 'SC-01').unsuitablePct;
const sc2Story = byId(stStory, 'SC-02').unsuitablePct;
const sc1Default = byId(stDefault, 'SC-01').unsuitablePct;
const sc2Default = byId(stDefault, 'SC-02').unsuitablePct;
const up1Story = byId(stStory, 'UP-01').unsuitablePct;

const failures: string[] = [];
if (!(sc1Story > 45 && sc2Story > 45)) failures.push(`深槽两侧斑块收紧后红区不足: SC-01=${sc1Story.toFixed(1)}% SC-02=${sc2Story.toFixed(1)}% (期望均>45%)`);
if (!(sc1Default < 30 && sc2Default < 30)) failures.push(`默认阈值下深槽斑块不应大面积红: SC-01=${sc1Default.toFixed(1)}% SC-02=${sc2Default.toFixed(1)}% (期望均<30%)`);
if (up1Story > 15) failures.push(`上游对照斑块收紧后不应翻红: UP-01=${up1Story.toFixed(1)}% (期望<15%)`);

// 锚点故事事实：深槽中心流速 0.08..0.25、底质淤泥
const kp = cellAt(scene.poolAnchor.x, scene.poolAnchor.y);
if (scene.velocity[kp] < 0.06 || scene.velocity[kp] > 0.3) failures.push(`深槽中心流速偏离 0.15 叙事: ${scene.velocity[kp].toFixed(2)}`);
if (scene.substrate[kp] !== 0) failures.push(`深槽中心底质应为淤泥(code0), 实际 ${substrateName(scene.substrate[kp])}`);
if (scene.depth[kp] < 3.2) failures.push(`深槽中心水深应>3.2m, 实际 ${scene.depth[kp].toFixed(2)}`);

// GeoJSON 导入 / 导出往返
try {
  const sample = readFileSync(`${process.cwd()}/public/sample-patches.geojson`, 'utf8');
  const parsed = parsePatchesGeoJson(sample, 'sample');
  if (parsed.length !== 6) failures.push(`示例 GeoJSON 应解析出 6 个斑块，实际 ${parsed.length}`);
  const round = parsePatchesGeoJson(patchesToGeoJson(scene.patches));
  if (round.length !== scene.patches.length || round[0].ring.length !== scene.patches[0].ring.length) {
    failures.push('GeoJSON 导出/导入往返顶点数不一致');
  }
  const fc = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: '测试块' }, geometry: { type: 'Polygon', coordinates: [[[10, 10], [20, 10], [20, 20], [10, 10]]] } }] });
  const one = parsePatchesGeoJson(fc);
  if (one.length !== 1 || one[0].name !== '测试块') failures.push('FeatureCollection 单斑块解析失败');
} catch (e) {
  failures.push('GeoJSON 校验异常: ' + (e as Error).message);
}

console.log('\n=== 断言 ===');
if (failures.length === 0) {
  console.log('PASS: 案例校核链路成立 —— 收紧阈值后深槽两侧斑块大面积落入不适宜区，上游对照段保持适宜。');
} else {
  for (const f of failures) console.log('FAIL:', f);
  process.exitCode = 1;
}

// 导出供调试的锚点邻域得分表
console.log('\n=== 深槽锚点 11×11 邻域得分（STORY 断点等级 0-3）===');
recomputeGrades(scene, STORY_BREAKS);
const pi = Math.floor(scene.poolAnchor.x / CELL);
const pj = Math.floor(scene.poolAnchor.y / CELL);
let row = '';
for (let j = pj - 5; j <= pj + 5; j++) {
  row = '';
  for (let i = pi - 11; i <= pi + 11; i++) {
    const k = j * COLS + i;
    row += scene.grade[k] < 0 ? '·' : String(scene.grade[k]);
  }
  console.log(row);
}
void UPSTREAM_X;
void centerY;
