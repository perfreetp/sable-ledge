/** 管线冒烟测试:示例数据 → 内插 → 自适应网格 → 光滑 → 偏差 → 冲突 → 裁切封口 */
import { sampleBoundary, sampleBathPoints, sampleIsobaths, sampleSubBottom } from '../src/geo/sampleData';
import { IDWInterpolator } from '../src/geo/interpolate';
import { buildAdaptiveMesh } from '../src/geo/quadtree';
import { buildAdjacency, boundaryVertices, laplacianSmooth } from '../src/geo/smooth';
import { computeDeviations } from '../src/geo/deviation';
import { detectConflicts, applyConflictResolution } from '../src/geo/conflicts';
import { addSkirt } from '../src/geo/skirt';
import { polygonArea } from '../src/geo/spatial';

const boundary = sampleBoundary();
console.log('boundary pts:', boundary.length, 'area km2:', (polygonArea(boundary) / 1e6).toFixed(2));

const { points, lineRank } = sampleBathPoints();
const isobaths = sampleIsobaths();
const sub = sampleSubBottom();
console.log('bath pts:', points.length, 'isobaths:', isobaths.length,
  'iso pts:', isobaths.reduce((s, i) => s + i.pts.length, 0), 'subbottom:', sub.length);

// 冲突检测与取舍
const conflicts = detectConflicts(points, lineRank, 6, 0.3);
console.log('conflicts:', conflicts.length);
const suppressed = applyConflictResolution(conflicts);
console.log('suppressed:', suppressed);

// 内插样本 = 未压制水深点 + 等深线顶点
const samples = [];
for (const p of points) if (!p.suppressed) samples.push({ x: p.x, z: p.z, depth: p.depth });
for (const iso of isobaths) for (const p of iso.pts) samples.push({ x: p.x, z: p.z, depth: iso.depth });
const idw = new IDWInterpolator(samples);
const mean = idw.meanDepth;
console.log('samples:', samples.length, 'mean depth:', mean.toFixed(2));

for (const minCell of [24, 12, 6]) {
  const t0 = Date.now();
  const mesh = buildAdaptiveMesh({
    boundary,
    sampleDepth: (x, z) => idw.sample(x, z) ?? mean,
    featurePoints: samples,
    minCell,
    clip: null,
  });
  const adj = buildAdjacency(mesh.indices, mesh.vertexCount);
  const pinned = boundaryVertices(mesh.indices, mesh.vertexCount);
  const ys = laplacianSmooth(mesh.baseY, adj, pinned, 0.2);
  const dev = computeDeviations(mesh.xs, mesh.zs, ys, points, 0.5);
  const skirted = addSkirt(
    (() => { const p = new Float32Array(mesh.positions); for (let i = 0; i < mesh.vertexCount; i++) p[i * 3 + 1] = ys[i]; return p; })(),
    mesh.indices, mesh.minY - 5);
  console.log(`minCell=${minCell}: verts=${mesh.vertexCount} tris=${mesh.triangleCount} ` +
    `skirtedVerts=${skirted.positions.length / 3} depth=[${(-mesh.maxY).toFixed(1)},${(-mesh.minY).toFixed(1)}]m ` +
    `dev max=${dev.stats.max.toFixed(2)} rms=${dev.stats.rms.toFixed(3)} over=${dev.stats.overCount} ` +
    `(${Date.now() - t0}ms)`);
}

// 裁切
const mesh2 = buildAdaptiveMesh({
  boundary,
  sampleDepth: (x, z) => idw.sample(x, z) ?? mean,
  featurePoints: samples,
  minCell: 12,
  clip: { x0: -300, z0: -200, x1: 300, z1: 200 },
});
console.log('clipped verts:', mesh2.vertexCount, 'tris:', mesh2.triangleCount);
console.log('SMOKE OK');
