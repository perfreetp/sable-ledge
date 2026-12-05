import { generateCity } from '../src/data/city';
import { computeDistrictMetrics } from '../src/data/metrics';

const t0 = performance.now();
const d = generateCity();
const t1 = performance.now();
console.log('生成耗时(ms):', Math.round(t1 - t0));
console.log('计数:', JSON.stringify(d.meta.counts, null, 2));

const metroTransfer = d.stations.filter((s) => s.kind === 'metro' && s.transfer).length;
const busHub = d.stations.filter((s) => s.kind === 'bus' && s.transfer).length;
console.log('地铁换乘站:', metroTransfer, ' 公交接驳/枢纽:', busHub);
console.log('站点 labelTier 分布:', {
  1: d.stations.filter((s) => s.labelTier === 1).length,
  2: d.stations.filter((s) => s.labelTier === 2).length,
  3: d.stations.filter((s) => s.labelTier === 3).length,
});
const shortRoutes = d.routes.filter((r) => r.stationIds.length < 4);
console.log('站点数<4 的线路:', shortRoutes.length);
const m1 = d.routeById.get('METRO-M1')!;
console.log('M1:', m1.name, '站数', m1.stationIds.length, '路径点', m1.path.length, '里程', (m1.lengthM / 1000).toFixed(1), 'km');
const k1 = d.routes.find((r) => r.id.startsWith('BUS-') && r.name === '快1路')!;
console.log('快1路:', k1.stationIds.length, '站', (k1.lengthM / 1000).toFixed(1), 'km', '颜色', k1.color);

// 每个片区都有指标
for (const dist of d.districts) {
  const m = computeDistrictMetrics(d, dist.id, 500);
  console.log(
    dist.label.padEnd(6),
    '面积', m.areaKm2.toFixed(0).padStart(4), 'km²',
    '密度', m.densityKmPerKm2.toFixed(2).padStart(5),
    '站点', String(m.stationCount).padStart(5),
    '线路', String(m.routeCount).padStart(4),
    '人口覆盖', (m.popCoverageRatio * 100).toFixed(1) + '%',
    '面积覆盖', (m.areaCoverageRatio * 100).toFixed(1) + '%',
  );
}
// 默认对比片区在不同半径下的覆盖差异
for (const id of ['yuncheng', 'yunling', 'linkong']) {
  for (const r of [300, 500, 800]) {
    const m = computeDistrictMetrics(d, id, r);
    console.log(`覆盖 ${id} @${r}m: 人口 ${(m.popCoverageRatio * 100).toFixed(1)}% 面积 ${(m.areaCoverageRatio * 100).toFixed(1)}%`);
  }
}
// 指标缓存第二次应很快
const t2 = performance.now();
computeDistrictMetrics(d, 'yuncheng', 500);
console.log('缓存指标耗时(ms):', Math.round(performance.now() - t2));

// GeoJSON 体量估算
const stationsFC = { features: d.stations.map((s) => ({ geometry: { coordinates: s.coord }, properties: { id: s.id } })) };
console.log('站点 GeoJSON 粗略字节:', (JSON.stringify(stationsFC).length / 1e6).toFixed(1), 'MB');
const routesFC = { features: d.routes.map((r) => ({ geometry: { coordinates: r.path } })) };
console.log('线路 GeoJSON 粗略字节:', (JSON.stringify(routesFC).length / 1e6).toFixed(1), 'MB');
