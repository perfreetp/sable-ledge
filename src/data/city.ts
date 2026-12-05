// 云州市线网数据生成器：确定性程序化生成一座虚构城市的完整公交/地铁线网。
// 规模：9 片区、~130 条道路走廊 + 2 环路、约 2.7 万公交站、~250 地铁站、
//       10 条运营地铁 + 2 条规划地铁、1200 条公交线路、~1700 个人口格网。
import {
  CITY_NAME, DISTRICT_NAMES, ROAD_BASES, EXPRESS_NAMES, RING_NAMES,
  STOP_SUFFIX, LANDMARKS, METRO_STATION_NAMES, METRO_LINE_NAMES,
  METRO_PLANNED_NAMES, METRO_COLORS, BUS_PALETTE,
} from './names';
import {
  mulberry32, haversineM, pathLengthM, polygonAreaKm2, pointInPolygon,
} from './geo';
import type {
  CityData, District, Road, Station, TransitRoute, PopCell, WaterFeature,
  LngLat, RoadLevel,
} from './types';

const SEED = 20261206;

// 城市范围（经纬度，虚构城市，坐标取华东一带量级）
const LNG0 = 118.796;
const LAT0 = 32.06;
const W = 118.56;
const E = 119.02;
const S = 31.88;
const N = 32.24;
const SPAN_X = E - W;
const SPAN_Y = N - S;
const COS_LAT = Math.cos(LAT0 * Math.PI / 180);

/** 城市尺度平面距离（米），用于高频寻路/邻近计算，避免反复三角函数 */
function planarM(a: LngLat, b: LngLat): number {
  return Math.hypot((a[0] - b[0]) * 111320 * COS_LAT, (a[1] - b[1]) * 111320);
}

/** 离市中心越远，站点布设越稀疏（形成片区覆盖差异） */
function urbanSpacingMul(lng: number, lat: number): number {
  const rKm = planarM([LNG0, LAT0], [lng, lat]) / 1000;
  return Math.min(1.7, 0.7 + rKm / 16);
}

// 道路网格分辨率
const NX = 64; // 列数（i: 0..NX-1，西→东）
const NY = 56; // 行数（j: 0..NY-1，北→南）

// 片区 3×3 形变网格（4×4 个共享节点）
const DC = 3;
const DR = 3;

interface HeapNode { key: number; node: number }
class MinHeap {
  a: HeapNode[] = [];
  push(n: HeapNode) {
    const a = this.a;
    a.push(n);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].key <= a[i].key) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): HeapNode | undefined {
    const a = this.a;
    if (a.length === 0) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].key < a[m].key) m = l;
        if (r < a.length && a[r].key < a[m].key) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

function roundedRectRing(cx: number, cy: number, hw: number, hh: number, radius: number, seg = 10): LngLat[] {
  const pts: LngLat[] = [];
  const corners: [number, number, number][] = [
    [cx + hw - radius, cy + hh - radius, 0],          // 东北，从 0° 起
    [cx - hw + radius, cy + hh - radius, 90],         // 西北
    [cx - hw + radius, cy - hh + radius, 180],        // 西南
    [cx + hw - radius, cy - hh + radius, 270],        // 东南
  ];
  for (const [ccx, ccy, startDeg] of corners) {
    for (let k = 0; k <= seg; k++) {
      const a = ((startDeg + (k / seg) * 90) * Math.PI) / 180;
      pts.push([ccx + radius * Math.cos(a), ccy + radius * Math.sin(a)]);
    }
  }
  pts.push(pts[0]);
  return pts;
}

function ellipseRing(cx: number, cy: number, rx: number, ry: number, steps = 40): LngLat[] {
  const ring: LngLat[] = [];
  for (let k = 0; k < steps; k++) {
    const a = (k / steps) * Math.PI * 2;
    ring.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  ring.push(ring[0]);
  return ring;
}

export function generateCity(): CityData {
  const rng = mulberry32(SEED);
  const rand = (a = 0, b = 1) => a + (b - a) * rng();
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];

  // ---------- 1. 形变片区网格（共享边，保证 9 个多边形严丝合缝） ----------
  const dNode: LngLat[][] = []; // dNode[c][r]
  for (let c = 0; c <= DC; c++) {
    dNode[c] = [];
    for (let r = 0; r <= DR; r++) {
      const fx = c / DC;
      const fy = r / DR; // 北→南
      const jx = c === 0 || c === DC ? 0 : rand(-0.028, 0.028) * SPAN_X;
      const jy = r === 0 || r === DR ? 0 : rand(-0.026, 0.026) * SPAN_Y;
      dNode[c][r] = [W + fx * SPAN_X + jx, N - fy * SPAN_Y + jy];
    }
  }
  // 每条网格边细分并加平滑扰动（相邻片区共用同一条边几何）
  const edgeH: LngLat[][][] = []; // edgeH[r][c]：水平边，西→东
  const edgeV: LngLat[][][] = []; // edgeV[c][r]：垂直边，北→南
  const SUB = 6;
  for (let r = 0; r <= DR; r++) {
    edgeH[r] = [];
    for (let c = 0; c < DC; c++) {
      const a = dNode[c][r], b = dNode[c + 1][r];
      const pts: LngLat[] = [];
      const phase = rand(0, Math.PI * 2);
      const amp = rand(0.0015, 0.005);
      for (let k = 0; k <= SUB; k++) {
        const t = k / SUB;
        const wob = Math.sin(t * Math.PI * 2 + phase) * amp * Math.sin(t * Math.PI);
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + wob]);
      }
      edgeH[r][c] = pts;
    }
  }
  for (let c = 0; c <= DC; c++) {
    edgeV[c] = [];
    for (let r = 0; r < DR; r++) {
      const a = dNode[c][r], b = dNode[c][r + 1];
      const pts: LngLat[] = [];
      const phase = rand(0, Math.PI * 2);
      const amp = rand(0.0015, 0.005);
      for (let k = 0; k <= SUB; k++) {
        const t = k / SUB;
        const wob = Math.sin(t * Math.PI * 2 + phase) * amp * Math.sin(t * Math.PI);
        pts.push([a[0] + (b[0] - a[0]) * t + wob, a[1] + (b[1] - a[1]) * t]);
      }
      edgeV[c][r] = pts;
    }
  }

  const districts: District[] = [];
  for (let r = 0; r < DR; r++) {
    for (let c = 0; c < DC; c++) {
      const meta = DISTRICT_NAMES[r * DC + c]; // 数组按北→南、西→东排列
      const poly: LngLat[] = [
        ...edgeH[r][c],                                  // 北边界 西→东
        ...edgeV[c + 1][r].slice(1),                     // 东边界 北→南
        ...edgeH[r + 1][c].slice().reverse().slice(1),   // 南边界 东→西
        ...edgeV[c][r].slice().reverse().slice(1, -1),   // 西边界 南→北
      ];
      // 质心（顶点平均，足够用于取景与网格映射）
      const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
      const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
      districts.push({
        id: meta.id,
        name: meta.name,
        label: `${meta.name}片区`,
        polygon: poly,
        center: [cx, cy],
        areaKm2: polygonAreaKm2(poly),
        pop: 0,
      });
    }
  }
  const districtById = new Map(districts.map((d) => [d.id, d]));
  function districtAt(coord: LngLat): District {
    for (const d of districts) if (pointInPolygon(coord, d.polygon)) return d;
    // 边界外兜底：最近质心
    let best = districts[0], bd = Infinity;
    for (const d of districts) {
      const dd = haversineM(coord, d.center);
      if (dd < bd) { bd = dd; best = d; }
    }
    return best;
  }

  // ---------- 2. 细密道路网格节点（确定性抖动） ----------
  const grid: LngLat[][] = []; // grid[i][j]
  const stepX = SPAN_X / (NX - 1);
  const stepY = SPAN_Y / (NY - 1);
  for (let i = 0; i < NX; i++) {
    grid[i] = [];
    for (let j = 0; j < NY; j++) {
      const jx = (rng() - 0.5) * stepX * 0.55;
      const jy = (rng() - 0.5) * stepY * 0.55;
      grid[i][j] = [W + i * stepX + jx, N - j * stepY + jy];
    }
  }

  const hLevel = (j: number): RoadLevel => {
    if (j % 14 === 3) return 'express';
    if (j % 5 === 1) return 'arterial';
    if (j % 2 === 0) return 'secondary';
    return 'local';
  };
  const vLevel = (i: number): RoadLevel => {
    if (i % 16 === 5) return 'express';
    if (i % 6 === 2) return 'arterial';
    if (i % 2 === 0) return 'secondary';
    return 'local';
  };

  const roads: Road[] = [];
  const edgeStops = new Map<string, Station[]>();
  let roadSeq = 0;
  function roadNameFor(level: RoadLevel, orient: 'H' | 'V', idx: number): string {
    if (level === 'express') {
      const expressRoads = roads.filter((r) => r.level === 'express').length;
      return EXPRESS_NAMES[expressRoads % EXPRESS_NAMES.length];
    }
    const base = ROAD_BASES[Math.floor(rng() * ROAD_BASES.length)];
    if (level === 'arterial') return orient === 'H' ? `${base}大道` : `${base}大街`;
    if (level === 'secondary') return `${base}路`;
    return `${base}街`;
  }

  // 站点先以占位收集，稍后统一建 Station
  interface RawStop { coord: LngLat; edgeKey: string; t: number; roadName: string; roadLevel: RoadLevel; }
  const rawStops: RawStop[] = [];

  function buildRoad(path: LngLat[], level: RoadLevel, name: string, edgePrefix: string, edgeCount: number) {
    const id = `R${String(++roadSeq).padStart(4, '0')}`;
    const road: Road = { id, name, level, path, lengthM: pathLengthM(path) };
    roads.push(road);
    // 沿道路布设公交站（快速路不设站）；间距随圈层疏密变化
    if (level !== 'express') {
      const spacing = level === 'arterial' ? 215 : level === 'secondary' ? 160 : 112;
      const mid = path[Math.floor(path.length / 2)];
      let d = spacing * rand(0.3, 0.8) * urbanSpacingMul(mid[0], mid[1]);
      while (d < road.lengthM - spacing * 0.25) {
        // 沿折线定位
        let acc = 0;
        let placed = false;
        let placedCoord: LngLat | null = null;
        for (let k = 1; k < path.length; k++) {
          const segLen = planarM(path[k - 1], path[k]);
          if (acc + segLen >= d || k === path.length - 1) {
            const t = segLen > 0 ? Math.min(1, Math.max(0, (d - acc) / segLen)) : 0;
            const coord: LngLat = [
              path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t,
              path[k - 1][1] + (path[k][1] - path[k - 1][1]) * t,
            ];
            const segIndex = k - 1;
            const edgeKey = `${edgePrefix}:${segIndex}`;
            rawStops.push({ coord, edgeKey, t, roadName: name, roadLevel: level });
            if (!edgeStops.has(edgeKey)) edgeStops.set(edgeKey, []);
            placed = true;
            placedCoord = coord;
            break;
          }
          acc += segLen;
        }
        if (!placed || !placedCoord) break;
        d += spacing * rand(0.82, 1.22) * urbanSpacingMul(placedCoord[0], placedCoord[1]);
      }
    }
    return road;
  }

  // 横向道路（每行一条）
  for (let j = 0; j < NY; j++) {
    const level = hLevel(j);
    const path = Array.from({ length: NX }, (_, i) => grid[i][j]);
    const name = roadNameFor(level, 'H', j);
    buildRoad(path, level, name, `h:${j}`, NX - 1);
  }
  // 纵向道路（每列一条）
  for (let i = 0; i < NX; i++) {
    const level = vLevel(i);
    const path = Array.from({ length: NY }, (_, j) => grid[i][j]);
    const name = roadNameFor(level, 'V', i);
    buildRoad(path, level, name, `v:${i}`, NY - 1);
  }
  // 两条环路
  const ring1 = roundedRectRing(LNG0, LAT0, 0.108, 0.084, 0.03, 12);
  const ring2 = roundedRectRing(LNG0, LAT0, 0.178, 0.138, 0.045, 14);
  buildRoad(ring1, 'express', RING_NAMES[0], 'ring1', ring1.length - 1);
  buildRoad(ring2, 'express', RING_NAMES[1], 'ring2', ring2.length - 1);

  // 网格节点所属片区（供线路统计与 A* 终点映射）
  const nodeDistrict: string[][] = [];
  for (let i = 0; i < NX; i++) {
    nodeDistrict[i] = [];
    for (let j = 0; j < NY; j++) nodeDistrict[i][j] = districtAt(grid[i][j]).id;
  }

  // ---------- 3. 水系（江面 + 两个湖） ----------
  const water: WaterFeature[] = [];
  const riverPath: LngLat[] = [];
  for (let k = 0; k <= 46; k++) {
    const t = k / 46;
    const lng = W - 0.01 + t * (SPAN_X + 0.02);
    const lat = 32.115 - t * 0.2 + Math.sin(t * Math.PI * 3.2) * 0.028 + Math.sin(t * 11) * 0.006;
    riverPath.push([lng, lat]);
  }
  water.push({
    id: 'water-river', kind: 'river', name: '云江',
    geometry: { type: 'LineString', coordinates: riverPath },
  });
  water.push({
    id: 'water-nanhu', kind: 'lake', name: '南湖',
    geometry: { type: 'Polygon', coordinates: [ellipseRing(118.80, 31.925, 0.03, 0.021)] },
  });
  water.push({
    id: 'water-yunling', kind: 'lake', name: '云岭水库',
    geometry: { type: 'Polygon', coordinates: [ellipseRing(118.625, 32.165, 0.022, 0.016)] },
  });

  // ---------- 4. 地铁网络（在网格节点上布线） ----------
  interface MetroLineSpec { name: string; code: string; color: string; no: number; planned?: boolean; waypoints: [number, number][]; cadence: number; offset: number; }
  const metroSpecs: MetroLineSpec[] = [
    { name: METRO_LINE_NAMES[0], code: 'M1', color: METRO_COLORS[0], no: 1, cadence: 3, offset: 0, waypoints: [[2, 27], [62, 27]] },
    { name: METRO_LINE_NAMES[1], code: 'M2', color: METRO_COLORS[1], no: 2, cadence: 3, offset: 1, waypoints: [[32, 2], [32, 53]] },
    { name: METRO_LINE_NAMES[2], code: 'M3', color: METRO_COLORS[2], no: 3, cadence: 2, offset: 0, waypoints: [[4, 6], [14, 6], [14, 18], [24, 18], [24, 27], [40, 27], [40, 40], [52, 40], [58, 48]] },
    { name: METRO_LINE_NAMES[3], code: 'M4', color: METRO_COLORS[3], no: 4, cadence: 2, offset: 1, waypoints: [[6, 44], [18, 44], [18, 34], [32, 34], [46, 34], [46, 16], [58, 16]] },
    { name: METRO_LINE_NAMES[4], code: 'M5', color: METRO_COLORS[4], no: 5, cadence: 3, offset: 2, waypoints: [[6, 14], [20, 14], [20, 8], [44, 8], [44, 20], [60, 20]] },
    { name: METRO_LINE_NAMES[5], code: 'M6', color: METRO_COLORS[5], no: 6, cadence: 2, offset: 0, waypoints: [[10, 52], [28, 52], [28, 44], [32, 44], [32, 27], [32, 12], [40, 12], [40, 4]] },
    { name: METRO_LINE_NAMES[6], code: 'M7', color: METRO_COLORS[6], no: 7, cadence: 3, offset: 1, waypoints: [[2, 36], [12, 36], [12, 27], [20, 27], [20, 12], [12, 12], [12, 4]] },
    { name: METRO_LINE_NAMES[7], code: 'M8', color: METRO_COLORS[7], no: 8, cadence: 2, offset: 2, waypoints: [[50, 54], [50, 46], [44, 46], [44, 34], [52, 34], [52, 24], [62, 24]] },
    { name: METRO_LINE_NAMES[8], code: 'M9', color: METRO_COLORS[8], no: 9, cadence: 3, offset: 0, waypoints: [[2, 20], [10, 20], [10, 27], [14, 27], [14, 40], [24, 40], [24, 52]] },
    { name: METRO_LINE_NAMES[9], code: 'M10', color: METRO_COLORS[9], no: 10, cadence: 2, offset: 1, waypoints: [[36, 54], [36, 46], [40, 46], [40, 40], [40, 27], [48, 27], [48, 10], [56, 10], [56, 2]] },
    { name: METRO_PLANNED_NAMES[0], code: 'M11', color: '#94a3b8', no: 11, planned: true, cadence: 2, offset: 0, waypoints: [[8, 2], [8, 10], [24, 10], [24, 4], [40, 4], [40, 10], [56, 10], [56, 2]] },
    { name: METRO_PLANNED_NAMES[1], code: 'M12', color: '#a8b6c8', no: 12, planned: true, cadence: 2, offset: 1, waypoints: [[4, 50], [20, 50], [20, 56 - 2], [44, 54], [44, 50], [60, 50]] },
  ];

  // 展开折点为网格节点序列（相邻折点同行或同列）
  function expandWaypoints(wps: [number, number][]): [number, number][] {
    const out: [number, number][] = [];
    for (let k = 0; k < wps.length; k++) {
      const [ci, cj] = wps[k];
      if (k === 0) { out.push([ci, cj]); continue; }
      const [pi, pj] = wps[k - 1];
      if (pi === ci) {
        const step = cj > pj ? 1 : -1;
        for (let j = pj + step; j !== cj + step; j += step) out.push([ci, j]);
      } else {
        const step = ci > pi ? 1 : -1;
        for (let i = pi + step; i !== ci + step; i += step) out.push([i, cj]);
      }
    }
    return out;
  }

  const stations: Station[] = [];
  const stationById = new Map<string, Station>();
  const metroNodeKey = (i: number, j: number) => `M-${i}-${j}`;
  const metroNodeLines = new Map<string, string[]>(); // nodeKey -> route ids（稍后填）
  const metroLineNodeKeys = new Map<string, string[]>();

  // 先建地铁线路（route 记录稍后统一入 routes），收集站点节点
  interface MetroBuild { spec: MetroLineSpec; nodeKeys: string[]; path: LngLat[]; stationNodeKeys: string[] }
  const metroBuilds: MetroBuild[] = [];
  const metroNameCursor = { n: 0 };

  for (const spec of metroSpecs) {
    const expanded = expandWaypoints(spec.waypoints);
    const path = expanded.map(([i, j]) => grid[i][j]);
    // 选站：折点必设 + 按 cadence 抽点
    const stationNodeKeys: string[] = [];
    const turnKeys = new Set<string>();
    for (const [i, j] of spec.waypoints) turnKeys.add(metroNodeKey(i, j));
    expanded.forEach(([i, j], idx) => {
      const key = metroNodeKey(i, j);
      const isTurn = turnKeys.has(key);
      if (isTurn || idx % spec.cadence === spec.offset % spec.cadence || idx === expanded.length - 1) {
        if (!stationNodeKeys.includes(key)) stationNodeKeys.push(key);
      }
    });
    metroLineNodeKeys.set(spec.code, stationNodeKeys);
    for (const key of stationNodeKeys) {
      const [, si, sj] = key.split('-');
      const i = Number(si), j = Number(sj);
      if (!metroNodeLines.has(key)) metroNodeLines.set(key, []);
      metroNodeLines.get(key)!.push(spec.code);
      if (!stationById.has(key)) {
        const name = METRO_STATION_NAMES[(metroNameCursor.n++) % METRO_STATION_NAMES.length];
        const st: Station = {
          id: key, name, kind: 'metro', labelTier: 2,
          coord: grid[i][j], districtId: nodeDistrict[i][j],
          transfer: false, planned: spec.planned, lineIds: [],
        };
        stations.push(st);
        stationById.set(key, st);
      }
    }
    metroBuilds.push({ spec, nodeKeys: expanded.map(([i, j]) => metroNodeKey(i, j)), path, stationNodeKeys });
  }

  // 换乘站命名与层级
  const hubNames = [...LANDMARKS];
  let hubNameIdx = 0;
  for (const [key, codes] of metroNodeLines) {
    const st = stationById.get(key)!;
    if (codes.length >= 2) {
      st.transfer = true;
      st.labelTier = 1;
      if (hubNameIdx < hubNames.length) st.name = hubNames[hubNameIdx++];
      else st.name = `${st.name}换乘站`;
    }
    if (st.planned) st.labelTier = Math.max(st.labelTier, 2) as 1 | 2 | 3;
  }

  // ---------- 5. 公交站落地为 Station ----------
  let busSeq = 0;
  const busStations: Station[] = [];
  const nearMetroBus = new Set<string>();
  const metroCoords = stations.filter((s) => s.kind === 'metro').map((s) => s.coord);
  for (const raw of rawStops) {
    const id = `B${String(++busSeq).padStart(5, '0')}`;
    const district = districtAt(raw.coord);
    const name = `${raw.roadName}${pick(STOP_SUFFIX)}`;
    // 靠近地铁站 → 标记为接驳站（是否升级为全市枢纽在第 8 步统一遴选）
    let nearMetro = false;
    for (const mc of metroCoords) {
      if (planarM(raw.coord, mc) <= 140) { nearMetro = true; break; }
    }
    const st: Station & { _t?: number; _rl?: RoadLevel; _score?: number } = {
      id, name, kind: 'bus', labelTier: 3, coord: raw.coord,
      districtId: district.id, roadName: raw.roadName,
      transfer: false, lineIds: [],
    };
    st._t = raw.t;
    st._rl = raw.roadLevel;
    if (nearMetro) nearMetroBus.add(id);
    stations.push(st);
    stationById.set(id, st);
    busStations.push(st);
    // 登记到边（边内排序用 _t）
    const list = edgeStops.get(raw.edgeKey);
    if (list) list.push(st);
  }
  // 边内站点按沿边位置排序（_t 仅生成期使用）
  for (const list of edgeStops.values()) {
    list.sort((a, b) => ((a as Station & { _t?: number })._t ?? 0) - ((b as Station & { _t?: number })._t ?? 0));
  }

  // ---------- 6. 公交线路：A* 沿道路网格寻路 + 沿线抽站 ----------
  const routes: TransitRoute[] = [];
  const routeById = new Map<string, TransitRoute>();

  const nodeId = (i: number, j: number) => i * NY + j; // i:0..NX-1, j:0..NY-1
  const nodeCoord = (id: number): LngLat => grid[Math.floor(id / NY)][id % NY];

  function edgePenalty(a: number, b: number): number {
    const ai = Math.floor(a / NY), aj = a % NY;
    const bi = Math.floor(b / NY), bj = b % NY;
    let level: RoadLevel;
    if (aj === bj) level = hLevel(aj);           // 水平边
    else level = vLevel(ai);                   // 垂直边
    return level === 'express' ? 3.4 : level === 'arterial' ? 1.0 : level === 'secondary' ? 1.12 : 1.34;
  }

  function astar(start: number, goal: number): number[] | null {
    if (start === goal) return [start];
    const gScore = new Float64Array(NX * NY).fill(Infinity);
    const came = new Int32Array(NX * NY).fill(-1);
    const closed = new Uint8Array(NX * NY);
    const heap = new MinHeap();
    const h = (n: number) => planarM(nodeCoord(n), nodeCoord(goal));
    gScore[start] = 0;
    heap.push({ key: h(start), node: start });
    let guard = 0;
    while (heap.size && guard++ < 200000) {
      const cur = heap.pop()!;
      const u = cur.node;
      if (closed[u]) continue;
      closed[u] = 1;
      if (u === goal) {
        const path: number[] = [u];
        let p = u;
        while (came[p] !== -1) { p = came[p]; path.push(p); }
        return path.reverse();
      }
      const ui = Math.floor(u / NY), uj = u % NY;
      const neighbors: number[] = [];
      if (ui > 0) neighbors.push(nodeId(ui - 1, uj));
      if (ui < NX - 1) neighbors.push(nodeId(ui + 1, uj));
      if (uj > 0) neighbors.push(nodeId(ui, uj - 1));
      if (uj < NY - 1) neighbors.push(nodeId(ui, uj + 1));
      for (const v of neighbors) {
        if (closed[v]) continue;
        const step = planarM(nodeCoord(u), nodeCoord(v)) * edgePenalty(u, v);
        const ng = gScore[u] + step;
        if (ng < gScore[v]) {
          gScore[v] = ng;
          came[v] = u;
          heap.push({ key: ng + h(v), node: v });
        }
      }
    }
    return null;
  }

  /** 按 A* 节点路径收集沿边公交站，并按目标站距抽稀 */
  function stationsAlongPath(nodePath: number[]): Station[] {
    const ordered: Station[] = [];
    const seen = new Set<string>();
    const pushEdge = (edgeKey: string, forward: boolean) => {
      const list = edgeStops.get(edgeKey) ?? [];
      const seq = forward ? list : [...list].reverse();
      for (const st of seq) {
        if (!seen.has(st.id)) { seen.add(st.id); ordered.push(st); }
      }
    };
    for (let k = 1; k < nodePath.length; k++) {
      const a = nodePath[k - 1], b = nodePath[k];
      const ai = Math.floor(a / NY), aj = a % NY;
      const bi = Math.floor(b / NY), bj = b % NY;
      if (aj === bj) {
        const j = aj;
        const i0 = Math.min(ai, bi);
        pushEdge(`h:${j}:${i0}`, bi > ai);
      } else {
        const i = ai;
        const j0 = Math.min(aj, bj);
        pushEdge(`v:${i}:${j0}`, bj > aj);
      }
    }
    return ordered;
  }

  let busRouteSeq = 0;
  function addBusRoute(spec: { name: string; code: string; tier: 1 | 2 | 3; color: string; start: number; goal: number }) {
    const nodePath = astar(spec.start, spec.goal);
    if (!nodePath || nodePath.length < 4) return;
    const path = nodePath.map(nodeCoord);
    const lengthM = pathLengthM(path);
    if (lengthM < 1200) return;
    const allStops = stationsAlongPath(nodePath);
    if (allStops.length < 4) return;
    // 按里程均匀抽站（目标站距约 600m，8~28 站）
    const targetCount = Math.max(8, Math.min(28, Math.round(lengthM / 620)));
    const picked: Station[] = [];
    if (allStops.length <= targetCount) {
      picked.push(...allStops);
    } else {
      for (let k = 0; k < targetCount; k++) {
        const idx = Math.round((k / (targetCount - 1)) * (allStops.length - 1));
        picked.push(allStops[idx]);
      }
    }
    const id = `BUS-${String(++busRouteSeq).padStart(4, '0')}`;
    const districtSet = new Set<string>();
    for (const n of nodePath) districtSet.add(nodeDistrict[Math.floor(n / NY)][n % NY]);
    const route: TransitRoute = {
      id, name: spec.name, code: spec.code, kind: 'bus', tier: spec.tier,
      color: spec.color, path, lengthM,
      stationIds: picked.map((s) => s.id),
      districtIds: [...districtSet],
    };
    routes.push(route);
    routeById.set(id, route);
    for (const st of picked) st.lineIds.push(id);
  }

  // 60 条骨干快线：远距离、高等级走廊
  for (let n = 1; n <= 60; n++) {
    let s = 0, g = 0, tries = 0;
    do {
      s = nodeId(Math.floor(rand(0, NX)), Math.floor(rand(0, NY)));
      g = nodeId(Math.floor(rand(0, NX)), Math.floor(rand(0, NY)));
      tries++;
    } while ((Math.abs(Math.floor(s / NY) - Math.floor(g / NY)) + Math.abs((s % NY) - (g % NY))) < 26 && tries < 30);
    addBusRoute({ name: `快${n}路`, code: `K${n}`, tier: 1, color: BUS_PALETTE[(n * 7) % BUS_PALETTE.length], start: s, goal: g });
  }
  // 320 条干线：中距离
  for (let n = 1; n <= 320; n++) {
    let s = 0, g = 0, tries = 0;
    do {
      s = nodeId(Math.floor(rand(0, NX)), Math.floor(rand(0, NY)));
      g = nodeId(Math.floor(rand(0, NX)), Math.floor(rand(0, NY)));
      const md = Math.abs(Math.floor(s / NY) - Math.floor(g / NY)) + Math.abs((s % NY) - (g % NY));
      if (md >= 11 && md <= 34) break;
      tries++;
    } while (tries < 30);
    addBusRoute({ name: `${100 + n}路`, code: String(100 + n), tier: 2, color: BUS_PALETTE[(n * 3 + 5) % BUS_PALETTE.length], start: s, goal: g });
  }
  // 900 条支线/微循环：围绕各片区中心短距离；按片区城市成熟度加权分配
  const feederWeight: Record<string, number> = {
    yuncheng: 1.5, jiangdong: 1.25, gaoxin: 1.2, beigang: 1.0,
    xiqiao: 1.0, dongzhan: 1.0, nanhu: 0.85, linkong: 0.7, yunling: 0.65,
  };
  const weightedDistrict = (): District => {
    const total = districts.reduce((s, d) => s + (feederWeight[d.id] ?? 1), 0);
    let x = rng() * total;
    for (const d of districts) {
      x -= feederWeight[d.id] ?? 1;
      if (x <= 0) return d;
    }
    return districts[0];
  };
  for (let n = 1; n <= 900; n++) {
    const d = weightedDistrict();
    // 片区中心 → 最近网格节点
    let ci = 0, cj = 0, bd = Infinity;
    for (let i = 0; i < NX; i += 2) for (let j = 0; j < NY; j += 2) {
      const dd = haversineM(grid[i][j], d.center);
      if (dd < bd) { bd = dd; ci = i; cj = j; }
    }
    const around = () => {
      const di = Math.floor(rand(-9, 10));
      const dj = Math.floor(rand(-8, 9));
      return nodeId(Math.max(0, Math.min(NX - 1, ci + di)), Math.max(0, Math.min(NY - 1, cj + dj)));
    };
    const s = around();
    let g = around();
    let tries = 0;
    while (Math.abs(Math.floor(s / NY) - Math.floor(g / NY)) + Math.abs((s % NY) - (g % NY)) < 5 && tries < 20) { g = around(); tries++; }
    addBusRoute({ name: `${500 + n}路`, code: String(500 + n), tier: 3, color: BUS_PALETTE[(n * 11 + 2) % BUS_PALETTE.length], start: s, goal: g });
  }

  // ---------- 7. 地铁线路入 routes ----------
  for (const mb of metroBuilds) {
    const stIds = mb.stationNodeKeys;
    const id = `METRO-${mb.spec.code}`;
    const districtSet = new Set<string>();
    for (const key of mb.nodeKeys) {
      const [, si, sj] = key.split('-');
      districtSet.add(nodeDistrict[Number(si)][Number(sj)]);
    }
    const route: TransitRoute = {
      id, name: mb.spec.name, code: mb.spec.code, kind: 'metro',
      tier: 1, color: mb.spec.color, path: mb.path,
      lengthM: pathLengthM(mb.path), stationIds: stIds,
      districtIds: [...districtSet], planned: mb.spec.planned, metroNo: mb.spec.no,
    };
    routes.push(route);
    routeById.set(id, route);
    for (const key of stIds) stationById.get(key)!.lineIds.push(id);
  }

  // ---------- 8. 公交站分级与枢纽遴选（控制全市级标注/枢纽点数量） ----------
  const metroHubCoords = stations
    .filter((s) => s.kind === 'metro' && s.transfer)
    .map((s) => s.coord);
  for (const st of busStations) {
    const ext = st as Station & { _rl?: RoadLevel; _score?: number };
    const lc = st.lineIds.length;
    const near = nearMetroBus.has(st.id);
    const roadW = ext._rl === 'arterial' ? 1.5 : ext._rl === 'secondary' ? 1 : 0.6;
    ext._score = lc * 2 + (near ? 3 : 0) + roadW;
    if (lc >= 3 || (ext._rl === 'arterial' && lc >= 2) || (near && lc >= 1)) {
      st.labelTier = 2;
    } else {
      st.labelTier = 3;
    }
  }
  const hubIds = new Set<string>();
  // 综合得分最高的一批公交站作为全市级公交枢纽
  const scoreOf = (s: Station) => (s as Station & { _score?: number })._score ?? 0;
  const ranked = [...busStations].sort((a, b) => scoreOf(b) - scoreOf(a));
  for (const st of ranked.slice(0, 150)) {
    if (scoreOf(st) >= 6) hubIds.add(st.id);
  }
  // 紧邻地铁换乘站 130m 内的公交站同为换乘枢纽
  for (const mc of metroHubCoords) {
    for (const bs of busStations) {
      if (!hubIds.has(bs.id) && planarM(mc, bs.coord) <= 130) hubIds.add(bs.id);
    }
  }
  for (const id of hubIds) {
    const st = stationById.get(id);
    if (st && st.kind === 'bus') {
      st.transfer = true;
      st.labelTier = 1;
    }
  }

  // ---------- 9. 人口格网 ----------
  const PC = 44, PR = 38;
  const popCells: PopCell[] = [];
  const cellW = SPAN_X / PC, cellH = SPAN_Y / PR;
  const gauss = (lng: number, lat: number, cx: number, cy: number, sx: number, sy: number, amp: number) =>
    amp * Math.exp(-(((lng - cx) / sx) ** 2 + ((lat - cy) / sy) ** 2));
  for (let r = 0; r < PR; r++) {
    for (let c = 0; c < PC; c++) {
      const x0 = W + c * cellW, x1 = x0 + cellW;
      const yNorth = N - r * cellH, ySouth = yNorth - cellH;
      const center: LngLat = [(x0 + x1) / 2, (yNorth + ySouth) / 2];
      let density = 1100;
      density += gauss(center[0], center[1], LNG0, LAT0, 0.052, 0.044, 11500);
      density += gauss(center[0], center[1], 118.955, 32.02, 0.05, 0.042, 5400);
      density += gauss(center[0], center[1], 118.645, 31.955, 0.052, 0.04, 4300);
      density += gauss(center[0], center[1], 118.80, 32.175, 0.05, 0.038, 3900);
      density += gauss(center[0], center[1], 118.97, 31.935, 0.05, 0.04, 3100);
      density += rand(-450, 450);
      density = Math.max(180, density);
      const areaKm2 = (cellW * 111.32 * Math.cos(center[1] * Math.PI / 180)) * (cellH * 111.32);
      const pop = Math.round(density * areaKm2);
      const district = districtAt(center);
      popCells.push({
        id: `P${r * PC + c}`,
        polygon: [[x0, yNorth], [x1, yNorth], [x1, ySouth], [x0, ySouth], [x0, yNorth]],
        center, density: Math.round(density), pop, districtId: district.id,
      });
      district.pop += pop;
    }
  }

  const busCount = stations.filter((s) => s.kind === 'bus').length;
  const metroCount = stations.filter((s) => s.kind === 'metro').length;
  const busRoutes = routes.filter((r) => r.kind === 'bus').length;
  const metroRoutes = routes.filter((r) => r.kind === 'metro').length;

  return {
    meta: {
      cityName: CITY_NAME,
      seed: SEED,
      generatedAt: new Date().toISOString(),
      bounds: { west: W, south: S, east: E, north: N },
      counts: {
        districts: districts.length, roads: roads.length, stations: stations.length,
        busStations: busCount, metroStations: metroCount, routes: routes.length,
        busRoutes, metroRoutes, popCells: popCells.length,
      },
    },
    districts, roads, stations, routes, popCells, water, stationById, routeById,
  };
}
