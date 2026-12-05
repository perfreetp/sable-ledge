// 片区指标：线网密度、站点覆盖（步行接驳圈口径可切换）
import type { CityData, DistrictMetrics, LngLat, TransitRoute } from './types';
import { haversineM, pointInPolygon } from './geo';

/** 均匀空间哈希，加速“最近站点”查询 */
class StationIndex {
  private cell = 0.006; // 度，约 550m
  private map = new Map<string, string[]>();
  constructor(private data: CityData) {
    for (const s of data.stations) {
      const key = this.key(s.coord[0], s.coord[1]);
      let arr = this.map.get(key);
      if (!arr) { arr = []; this.map.set(key, arr); }
      arr.push(s.id);
    }
  }
  private key(lng: number, lat: number) {
    return `${Math.floor(lng / this.cell)}:${Math.floor(lat / this.cell)}`;
  }
  nearestDistanceM(coord: LngLat): number {
    const cx = Math.floor(coord[0] / this.cell);
    const cy = Math.floor(coord[1] / this.cell);
    let best = Infinity;
    for (let ring = 0; ring <= 6; ring++) {
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const arr = this.map.get(`${cx + dx}:${cy + dy}`);
          if (!arr) continue;
          for (const id of arr) {
            const d = haversineM(coord, this.data.stationById.get(id)!.coord);
            if (d < best) best = d;
          }
        }
      }
      if (best <= ring * this.cell * 111000 * 0.8) return best;
    }
    return best;
  }
}

let indexCache: { data: CityData; index: StationIndex } | null = null;
function stationIndex(data: CityData): StationIndex {
  if (!indexCache || indexCache.data !== data) indexCache = { data, index: new StationIndex(data) };
  return indexCache.index;
}

/** 折线落在多边形内的长度（按段中点判定，米） */
function clippedLengthM(route: TransitRoute, poly: LngLat[]): number {
  let total = 0;
  for (let i = 1; i < route.path.length; i++) {
    const a = route.path[i - 1], b = route.path[i];
    const mid: LngLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (pointInPolygon(mid, poly)) total += haversineM(a, b);
  }
  return total;
}

const metricsCache = new Map<string, DistrictMetrics>();

export function computeDistrictMetrics(data: CityData, districtId: string, radiusM: number): DistrictMetrics {
  const cacheKey = `${districtId}:${radiusM}`;
  const cached = metricsCache.get(cacheKey);
  if (cached) return cached;

  const d = data.districts.find((x) => x.id === districtId)!;
  const idx = stationIndex(data);

  let busLen = 0, metroLen = 0, routeCount = 0;
  for (const r of data.routes) {
    const len = clippedLengthM(r, d.polygon);
    if (len > 50) {
      routeCount++;
      if (r.kind === 'metro') metroLen += len; else busLen += len;
    }
  }
  const networkLen = busLen + metroLen;

  const inDistrict = data.stations.filter((s) => s.districtId === districtId);
  const busSt = inDistrict.filter((s) => s.kind === 'bus');
  const metroSt = inDistrict.filter((s) => s.kind === 'metro');
  const hubs = inDistrict.filter((s) => s.transfer);

  // 人口覆盖：人口格网中心是否在步行半径内
  const cells = data.popCells.filter((c) => c.districtId === districtId);
  let coveredPop = 0;
  for (const c of cells) {
    if (idx.nearestDistanceM(c.center) <= radiusM) coveredPop += c.pop;
  }
  const popCoverage = d.pop > 0 ? coveredPop / d.pop : 0;

  // 面积覆盖：片区范围内规则采样点
  const xs = d.polygon.map((p) => p[0]);
  const ys = d.polygon.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const step = 0.0024; // ~230m
  let totalPts = 0, coveredPts = 0;
  for (let x = minX; x <= maxX; x += step) {
    for (let y = minY; y <= maxY; y += step) {
      const p: LngLat = [x, y];
      if (!pointInPolygon(p, d.polygon)) continue;
      totalPts++;
      if (idx.nearestDistanceM(p) <= radiusM) coveredPts++;
    }
  }
  const areaCoverage = totalPts > 0 ? coveredPts / totalPts : 0;

  const m: DistrictMetrics = {
    districtId,
    areaKm2: d.areaKm2,
    networkLengthKm: networkLen / 1000,
    busLengthKm: busLen / 1000,
    metroLengthKm: metroLen / 1000,
    densityKmPerKm2: d.areaKm2 > 0 ? networkLen / 1000 / d.areaKm2 : 0,
    stationCount: inDistrict.length,
    busStationCount: busSt.length,
    metroStationCount: metroSt.length,
    hubCount: hubs.length,
    routeCount,
    pop: d.pop,
    popCoverageRatio: popCoverage,
    areaCoverageRatio: areaCoverage,
  };
  metricsCache.set(cacheKey, m);
  return m;
}

export function fmtNum(n: number): string {
  return n.toLocaleString('zh-CN');
}

export function fmtPct(r: number): string {
  return `${Math.round(r * 100)}%`;
}
