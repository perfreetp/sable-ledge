import './ui/components';
import { Mesh, VertexData } from '@babylonjs/core';
import { TerrainScene } from './scene/terrainScene';
import type {
  P2, BathPoint, Isobath, SubBottomPoint, ClipRect, Params, ConflictPair,
} from './types';
import { polygonArea, polygonBounds } from './geo/spatial';
import { IDWInterpolator, type DepthSample } from './geo/interpolate';
import { buildAdaptiveMesh, type BuiltMesh } from './geo/quadtree';
import { buildAdjacency, boundaryVertices, laplacianSmooth } from './geo/smooth';
import { computeDeviations, deviationColor, type DeviationResult } from './geo/deviation';
import { detectConflicts, applyConflictResolution, summarizeConflicts } from './geo/conflicts';
import { addSkirt } from './geo/skirt';
import {
  sampleBoundary, sampleBathPoints, sampleIsobaths, sampleSubBottom,
} from './geo/sampleData';
import type {
  BoundaryPanel, DataPanel, MeshPanel, ConflictPanel, ClipPanel, SedimentPanel, ExportPanel,
} from './ui/components';

/* ---------------- 状态 ---------------- */
const S = {
  boundary: [] as P2[],
  boundaryClosed: false,
  bathPoints: [] as BathPoint[],
  isobaths: [] as Isobath[],
  subBottom: [] as SubBottomPoint[],
  lineRank: new Map<string, number>(),
  conflicts: [] as ConflictPair[],
  params: { minCell: 12, smooth: 0.2, devThreshold: 0.5, sedimentScale: 1, vertExagg: 1 } as Params,
  clipRect: null as ClipRect | null,
  // 派生
  mesh: null as BuiltMesh | null,
  adjacency: null as Int32Array[] | null,
  pinned: null as Uint8Array | null,
  idw: null as IDWInterpolator | null,
  subIdw: null as IDWInterpolator | null,
  deviation: null as DeviationResult | null,
  skirted: null as { positions: Float32Array; indices: Uint32Array } | null,
  // 绘制暂存
  drawing: false,
  clipPick: null as P2 | null,
};

const ts = new TerrainScene(document.getElementById('view') as HTMLCanvasElement);
const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const panels = {
  boundary: $<BoundaryPanel>('boundary-panel'),
  data: $<DataPanel>('data-panel'),
  mesh: $<MeshPanel>('mesh-panel'),
  conflict: $<ConflictPanel>('conflict-panel'),
  clip: $<ClipPanel>('clip-panel'),
  sediment: $<SedimentPanel>('sediment-panel'),
  export: $<ExportPanel>('export-panel'),
};
const stMode = document.getElementById('st-mode')!;
const stMsg = document.getElementById('st-msg')!;
const stMesh = document.getElementById('st-mesh')!;

function setStatus(mode: string, msg: string): void {
  stMode.textContent = mode;
  stMsg.textContent = msg;
}

/* ---------------- 地形构建管线 ---------------- */
function constraintSamples(): DepthSample[] {
  const out: DepthSample[] = [];
  for (const p of S.bathPoints) if (!p.suppressed) out.push({ x: p.x, z: p.z, depth: p.depth });
  for (const iso of S.isobaths)
    for (const p of iso.pts) out.push({ x: p.x, z: p.z, depth: iso.depth });
  return out;
}

function rebuildTerrain(): void {
  if (S.boundary.length < 3 || !S.boundaryClosed) {
    setStatus('浏览', '请先圈定并闭合调查区边界。');
    return;
  }
  const samples = constraintSamples();
  if (samples.length === 0) {
    setStatus('浏览', '请先导入水深点 / 等深线数据。');
    return;
  }
  S.idw = new IDWInterpolator(samples);
  const mean = S.idw.meanDepth;
  const featurePts: P2[] = samples;

  S.mesh = buildAdaptiveMesh({
    boundary: S.boundary,
    sampleDepth: (x, z) => S.idw!.sample(x, z) ?? mean,
    featurePoints: featurePts,
    minCell: S.params.minCell,
    clip: S.clipRect,
  });
  S.adjacency = buildAdjacency(S.mesh.indices, S.mesh.vertexCount);
  S.pinned = boundaryVertices(S.mesh.indices, S.mesh.vertexCount);
  refreshSurface();
}

/** 快速路径:光滑 → 偏差 → 着色 → 封口 → 沉积层 → 上屏 */
function refreshSurface(): void {
  const m = S.mesh;
  if (!m || !S.adjacency || !S.pinned) return;

  const ys = laplacianSmooth(m.baseY, S.adjacency, S.pinned, S.params.smooth);

  // 偏差分析(真实坐标)
  S.deviation = computeDeviations(m.xs, m.zs, ys, S.bathPoints, S.params.devThreshold);
  const st = S.deviation.stats;

  // 顶点着色(按偏差),裙边顶点灰色
  const thr = S.params.devThreshold;
  const bodyColors = new Float32Array(m.vertexCount * 3);
  for (let i = 0; i < m.vertexCount; i++) {
    const t = S.deviation.hasData[i] ? Math.min(1, S.deviation.perVertex[i] / (2 * thr)) : 0;
    const [r, g, b] = deviationColor(t);
    bodyColors[i * 3] = r; bodyColors[i * 3 + 1] = g; bodyColors[i * 3 + 2] = b;
  }

  // 光滑后的真实坐标 positions
  const realPos = new Float32Array(m.positions);
  for (let i = 0; i < m.vertexCount; i++) realPos[i * 3 + 1] = ys[i];

  // 封口裙边
  const skirtDepth = Math.max(5, (m.maxY - m.minY) * 0.15);
  S.skirted = addSkirt(realPos, m.indices, m.minY - skirtDepth);
  const totalVerts = S.skirted.positions.length / 3;
  const colors = new Float32Array(totalVerts * 3);
  colors.set(bodyColors);
  for (let i = m.vertexCount; i < totalVerts; i++) {
    colors[i * 3] = 0.4; colors[i * 3 + 1] = 0.45; colors[i * 3 + 2] = 0.5;
  }

  // 显示坐标(垂向夸张)
  const ve = S.params.vertExagg;
  const dispPos = new Float32Array(S.skirted.positions);
  for (let i = 0; i < totalVerts; i++) dispPos[i * 3 + 1] *= ve;
  ts.setTerrain(dispPos, S.skirted.indices, colors);

  // 水深点云(按偏差着色,超限即红)
  const pts = S.bathPoints.map(p => {
    if (p.suppressed) return { x: p.x, y: -p.depth * ve + 1, z: p.z, r: 0.45, g: 0.45, b: 0.45 };
    const dev = S.deviation!.perPoint[p.id] ?? 0;
    const [r, g, b] = deviationColor(Math.min(1, dev / (2 * thr)));
    return { x: p.x, y: -p.depth * ve + 1, z: p.z, r, g, b };
  });
  ts.setBathPoints(pts);

  updateSediment(ys);

  panels.mesh.setInfo(
    `顶点 <b>${m.vertexCount}</b> · 三角形 <b>${m.triangleCount}</b>\n` +
    `贴合偏差 — 最大 <b class="${st.max > thr ? 'bad' : ''}">${st.max.toFixed(2)} m</b> · ` +
    `平均 ${st.mean.toFixed(3)} m · RMS ${st.rms.toFixed(3)} m\n` +
    `超限(>${thr.toFixed(2)} m)测点 <b class="${st.overCount > 0 ? 'bad' : ''}">${st.overCount}</b> / ${st.pointCount}`
  );
  stMesh.textContent = `网格 ${m.vertexCount} 顶点 / ${m.triangleCount} 三角形 · 偏差 RMS ${st.rms.toFixed(3)} m`;
}

/** 沉积层界面:地形面之下,按浅地层解释厚度 */
function updateSediment(ys?: Float32Array): void {
  const m = S.mesh;
  if (!m) return;
  if (S.subBottom.length === 0) { panels.sediment.setInfo('未导入浅地层数据。'); return; }
  if (!S.subIdw) {
    S.subIdw = new IDWInterpolator(
      S.subBottom.map(p => ({ x: p.x, z: p.z, depth: p.thickness })), 150);
  }
  if (!ys) {
    // 仅厚度比例变化时,从当前网格重算光滑面
    ys = laplacianSmooth(m.baseY, S.adjacency!, S.pinned!, S.params.smooth);
  }
  const scale = S.params.sedimentScale;
  const ve = S.params.vertExagg;
  const pos = new Float32Array(m.vertexCount * 3);
  let tMin = Infinity, tMax = -Infinity;
  for (let i = 0; i < m.vertexCount; i++) {
    const th = (S.subIdw.sample(m.xs[i], m.zs[i], 300) ?? S.subIdw.meanDepth) * scale;
    if (th < tMin) tMin = th;
    if (th > tMax) tMax = th;
    pos[i * 3] = m.xs[i];
    pos[i * 3 + 1] = (ys[i] - th) * ve;
    pos[i * 3 + 2] = m.zs[i];
  }
  ts.setSediment(pos, m.indices);
  panels.sediment.setInfo(
    `界面厚度(显示比例 ${(scale * 100).toFixed(0)}%):<b>${tMin.toFixed(1)} ~ ${tMax.toFixed(1)} m</b>\n` +
    `解释点 ${S.subBottom.length} 个,已叠至地形面之下。`);
}

/* ---------------- 边界绘制 ---------------- */
function refreshBoundaryView(): void {
  ts.setBoundary(S.boundary, S.boundaryClosed);
  ts.setBoundaryMarkers(S.boundary);
  if (S.boundaryClosed && S.boundary.length >= 3) {
    const area = polygonArea(S.boundary);
    panels.boundary.setInfo(
      `已闭合:<b>${S.boundary.length}</b> 个顶点,面积约 <b>${(area / 1e6).toFixed(2)} km²</b>`);
  } else {
    panels.boundary.setInfo(`已选 ${S.boundary.length} 个顶点(≥3 个后可闭合)。`);
  }
}

window.addEventListener('boundary-start', () => {
  S.drawing = true;
  S.boundaryClosed = false;
  ts.setMode('draw-boundary');
  setStatus('圈定边界', '在视图中单击添加边界顶点,完成后点"闭合边界"。');
});
window.addEventListener('boundary-undo', () => {
  S.boundary.pop();
  refreshBoundaryView();
});
window.addEventListener('boundary-close', () => {
  if (S.boundary.length < 3) { setStatus('圈定边界', '顶点不足 3 个,无法闭合。'); return; }
  S.boundaryClosed = true;
  S.drawing = false;
  ts.setMode('navigate');
  refreshBoundaryView();
  const bb = polygonBounds(S.boundary);
  ts.focusOn((bb.x0 + bb.x1) / 2, (bb.z0 + bb.z1) / 2, Math.max(bb.x1 - bb.x0, bb.z1 - bb.z0) * 1.2);
  setStatus('浏览', '边界已闭合。请导入水深点与等深线数据。');
  if (S.bathPoints.length > 0) rebuildTerrain();
});
window.addEventListener('boundary-clear', () => {
  S.boundary = [];
  S.boundaryClosed = false;
  S.mesh = null;
  ts.clearTerrain();
  ts.clearSediment();
  refreshBoundaryView();
  stMesh.textContent = '';
});
window.addEventListener('boundary-sample', () => {
  S.boundary = sampleBoundary();
  S.boundaryClosed = true;
  S.drawing = false;
  ts.setMode('navigate');
  refreshBoundaryView();
  const bb = polygonBounds(S.boundary);
  ts.focusOn((bb.x0 + bb.x1) / 2, (bb.z0 + bb.z1) / 2, Math.max(bb.x1 - bb.x0, bb.z1 - bb.z0) * 1.2);
  setStatus('浏览', '示例边界已载入。请导入水深数据。');
  if (S.bathPoints.length > 0) rebuildTerrain();
});

/* ---------------- 数据导入 ---------------- */
function afterDataLoaded(): void {
  const lines = [...S.lineRank.entries()].map(([id, rank]) => ({ id, rank }))
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
  panels.conflict.setLines(lines);
  const suppressed = S.bathPoints.filter(p => p.suppressed).length;
  panels.data.setInfo(
    `水深点 <b>${S.bathPoints.length}</b>(${S.lineRank.size} 条测线` +
    (suppressed ? `,已压制 ${suppressed}` : '') + `)\n` +
    `等深线 <b>${S.isobaths.length}</b> 条 · 浅地层解释点 <b>${S.subBottom.length}</b> 个`);
  ts.setIsobaths(S.isobaths);
  S.subIdw = null;
  if (S.boundaryClosed) rebuildTerrain();
}

function loadSampleData(): void {
  const { points, lineRank } = sampleBathPoints();
  S.bathPoints = points;
  S.lineRank = lineRank;
  S.isobaths = sampleIsobaths();
  S.subBottom = sampleSubBottom();
  S.conflicts = [];
  panels.conflict.setInfo('测线交叉处水深点打架时,按测线优先级取舍(数值小者优先)。');
  panels.conflict.setApplyEnabled(false);
  afterDataLoaded();
  setStatus('浏览', '示例数据已载入(含主测线/检查线,检查线带系统偏差,可演示冲突取舍)。');
}
window.addEventListener('data-sample', loadSampleData);

function parseCsvRows(text: string): number[][] {
  const rows: number[][] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split(/[,\s;]+/);
    const nums = parts.map(Number);
    if (nums.slice(0, 3).some(isNaN)) continue; // 跳过表头
    rows.push(nums);
  }
  return rows;
}

window.addEventListener('data-bath-file', async e => {
  const file = (e as CustomEvent<File>).detail;
  const text = await file.text();
  const pts: BathPoint[] = [];
  let id = 0;
  for (const r of parseCsvRows(text)) {
    const lineId = r.length >= 4 ? String(Math.round(r[3])) : 'L1';
    pts.push({ id: id++, x: r[0], z: r[1], depth: r[2], lineId, suppressed: false });
  }
  if (pts.length === 0) { setStatus('浏览', 'CSV 中未解析到有效水深点。'); return; }
  // lineId 若为纯数字则前缀 L
  for (const p of pts) if (/^\d+$/.test(p.lineId)) p.lineId = 'L' + p.lineId;
  S.bathPoints = pts;
  S.lineRank = new Map();
  for (const p of pts) if (!S.lineRank.has(p.lineId)) S.lineRank.set(p.lineId, 5);
  afterDataLoaded();
  setStatus('浏览', `已导入 ${pts.length} 个水深点。`);
});

window.addEventListener('data-iso-file', async e => {
  const file = (e as CustomEvent<File>).detail;
  try {
    const arr = JSON.parse(await file.text()) as { depth: number; pts: [number, number][] }[];
    S.isobaths = arr.map(o => ({
      depth: o.depth,
      pts: o.pts.map(([x, z]) => ({ x, z })),
    }));
    afterDataLoaded();
    setStatus('浏览', `已导入 ${S.isobaths.length} 条等深线。`);
  } catch {
    setStatus('浏览', '等深线 JSON 解析失败,格式应为 [{"depth":…,"pts":[[x,z],…]}]。');
  }
});

window.addEventListener('data-sub-file', async e => {
  const file = (e as CustomEvent<File>).detail;
  const rows = parseCsvRows(await file.text());
  S.subBottom = rows.map(r => ({ x: r[0], z: r[1], thickness: r[2] }));
  S.subIdw = null;
  afterDataLoaded();
  setStatus('浏览', `已导入 ${S.subBottom.length} 个浅地层解释点。`);
});

/* ---------------- 参数 ---------------- */
let rebuildTimer: number | undefined;
window.addEventListener('param-change', e => {
  const { key, value } = (e as CustomEvent<{ key: keyof Params; value: number }>).detail;
  S.params[key] = value;
  if (key === 'minCell') {
    window.clearTimeout(rebuildTimer);
    rebuildTimer = window.setTimeout(() => rebuildTerrain(), 350);
  } else if (key === 'sedimentScale') {
    updateSediment();
  } else {
    refreshSurface(); // smooth / devThreshold / vertExagg 实时刷新
  }
});
window.addEventListener('mesh-rebuild', () => rebuildTerrain());

/* ---------------- 测线冲突 ---------------- */
window.addEventListener('conflict-detect', () => {
  if (S.bathPoints.length === 0) { setStatus('浏览', '请先导入水深点。'); return; }
  S.conflicts = detectConflicts(S.bathPoints, S.lineRank, 6, 0.3);
  const summary = summarizeConflicts(S.conflicts);
  if (S.conflicts.length === 0) {
    panels.conflict.setInfo('未检测到交叉冲突(水平 6 m 内水深差 > 0.3 m)。');
    panels.conflict.setApplyEnabled(false);
    return;
  }
  const lines = [...summary.entries()].map(([k, n]) => `${k}: ${n} 处`).join('\n');
  panels.conflict.setInfo(
    `检测到 <b class="bad">${S.conflicts.length}</b> 处冲突:\n${lines}\n` +
    `取舍规则:优先级数值小的测线保留。`);
  panels.conflict.setApplyEnabled(true);
});
window.addEventListener('priority-change', e => {
  const { lineId, rank } = (e as CustomEvent<{ lineId: string; rank: number }>).detail;
  S.lineRank.set(lineId, rank);
});
window.addEventListener('conflict-apply', () => {
  const n = applyConflictResolution(S.conflicts);
  panels.conflict.setApplyEnabled(false);
  panels.conflict.setInfo(`已按优先级压制 <b>${n}</b> 个落败测点,正在重新内插…`);
  rebuildTerrain();
  setStatus('浏览', `冲突取舍完成,压制 ${n} 点,地形已重新内插。`);
});

/* ---------------- 裁切 ---------------- */
let clipStage: 'none' | 'first' | 'second' = 'none';
window.addEventListener('clip-start', () => {
  S.clipPick = null;
  clipStage = 'first';
  ts.setMode('draw-clip');
  setStatus('框选裁切', '单击第一个对角点。');
});
window.addEventListener('clip-clear', () => {
  S.clipRect = null;
  ts.setClipPreview(null);
  panels.clip.setInfo('未裁切。框选后裁掉框外部分,裁切边自动向下封口,不露空。');
  if (S.mesh) rebuildTerrain();
});

/* ---------------- 沉积层 / 显示开关 ---------------- */
window.addEventListener('sediment-visible', e => {
  ts.setSedimentVisible((e as CustomEvent<boolean>).detail);
});
window.addEventListener('terrain-alpha', e => {
  ts.setTerrainAlpha((e as CustomEvent<number>).detail);
});

/* ---------------- 场景点击(绘制) ---------------- */
ts.onGroundClick = (x, z) => {
  if (S.drawing) {
    S.boundary.push({ x, z });
    refreshBoundaryView();
    return;
  }
  if (clipStage === 'first') {
    S.clipPick = { x, z };
    clipStage = 'second';
    setStatus('框选裁切', '单击第二个对角点。');
    return;
  }
  if (clipStage === 'second') {
    const a = S.clipPick!;
    S.clipRect = {
      x0: Math.min(a.x, x), z0: Math.min(a.z, z),
      x1: Math.max(a.x, x), z1: Math.max(a.z, z),
    };
    S.clipPick = null;
    clipStage = 'none';
    ts.setMode('navigate');
    ts.setClipPreview(S.clipRect);
    const w = S.clipRect.x1 - S.clipRect.x0, h = S.clipRect.z1 - S.clipRect.z0;
    panels.clip.setInfo(
      `裁切框 ${w.toFixed(0)} × ${h.toFixed(0)} m,框外已裁掉,裁切边已向下封口。`);
    rebuildTerrain();
  }
};

/* ---------------- 导出 ---------------- */
function download(name: string, blob: Blob): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

window.addEventListener('export-obj', () => {
  if (!S.skirted) { setStatus('浏览', '请先生成地形。'); return; }
  const { positions, indices } = S.skirted;
  const lines: string[] = ['# seabed terrain (sealed), y = -depth, unit: m'];
  for (let i = 0; i < positions.length; i += 3)
    lines.push(`v ${positions[i].toFixed(3)} ${positions[i + 1].toFixed(3)} ${positions[i + 2].toFixed(3)}`);
  for (let i = 0; i < indices.length; i += 3)
    lines.push(`f ${indices[i] + 1} ${indices[i + 1] + 1} ${indices[i + 2] + 1}`);
  download('seabed_terrain.obj', new Blob([lines.join('\n')], { type: 'text/plain' }));
  setStatus('浏览', '已导出 seabed_terrain.obj(含封口裙边,真实坐标)。');
});

window.addEventListener('export-glb', async () => {
  if (!S.skirted || !S.mesh) { setStatus('浏览', '请先生成地形。'); return; }
  const { GLTF2Export } = await import('@babylonjs/serializers');
  // 用真实坐标建临时节点导出,避免垂向夸张混入交付成果
  const tmp = new Mesh('seabed_terrain', ts.scene);
  const vd = new VertexData();
  vd.positions = Array.from(S.skirted.positions);
  vd.indices = Array.from(S.skirted.indices);
  const normals: number[] = [];
  VertexData.ComputeNormals(S.skirted.positions, S.skirted.indices, normals);
  vd.normals = normals;
  vd.applyToMesh(tmp);
  const glb = await GLTF2Export.GLBAsync(ts.scene, 'seabed_terrain', {
    shouldExportNode: n => n === tmp,
  });
  glb.downloadFiles();
  tmp.dispose();
  setStatus('浏览', '已导出 seabed_terrain.glb(真实坐标)。');
});

window.addEventListener('export-json', () => {
  if (!S.mesh) { setStatus('浏览', '请先生成地形。'); return; }
  const st = S.deviation?.stats;
  const payload = {
    说明: '海底地形建模交付参数 — 供勘察单位路由与基础设计使用',
    生成时间: new Date().toISOString(),
    参数: {
      网格最小单元_m: S.params.minCell,
      光滑程度_0至1: S.params.smooth,
      偏差报警阈值_m: S.params.devThreshold,
      沉积层显示厚度比例: S.params.sedimentScale,
    },
    网格: {
      顶点数: S.mesh.vertexCount,
      三角形数: S.mesh.triangleCount,
      水深范围_m: [-S.mesh.maxY, -S.mesh.minY],
    },
    贴合偏差: st ? {
      最大_m: +st.max.toFixed(3), 平均_m: +st.mean.toFixed(3),
      RMS_m: +st.rms.toFixed(3), 超限点数: st.overCount, 测点总数: st.pointCount,
    } : null,
    测线优先级: Object.fromEntries(S.lineRank),
    压制测点数: S.bathPoints.filter(p => p.suppressed).length,
    调查区边界: S.boundary,
    裁切框: S.clipRect,
    数据量: {
      水深点: S.bathPoints.length,
      等深线: S.isobaths.length,
      浅地层解释点: S.subBottom.length,
    },
  };
  download('terrain_params.json',
    new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  setStatus('浏览', '已导出 terrain_params.json(网格密度/光滑参数定稿)。');
});

/* ---------------- 初始 ---------------- */
refreshBoundaryView();
setStatus('浏览', '先圈定调查区边界(或载入示例边界),再导入水深数据。');
