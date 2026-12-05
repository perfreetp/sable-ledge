// MapLibre 样式与图层常量：程序化底图 + 分层线网 + 避让标注
import type { StyleSpecification } from 'maplibre-gl';
import type { CityData, AppState, Station, TransitRoute } from '../data/types';
import { circlePolygon } from '../data/geo';

export const GLYPHS_URL = '/glyphs/{fontstack}/{range}.pbf';
export const FONT = 'cjk';

export const L = {
  bg: 'bg',
  popFill: 'pop-fill',
  popOutline: 'pop-outline',
  districtFill: 'district-fill',
  districtBoundary: 'district-boundary',
  districtLabel: 'district-label',
  waterPolygon: 'water-polygon',
  waterLine: 'water-line',
  waterLabel: 'water-label',
  roadCasing: 'road-casing',
  roadCore: 'road-core',
  roadLabel: 'road-label',
  catchFill: 'catch-fill',
  catchLine: 'catch-line',
  routeCasing: 'route-casing',
  routeFeeder: 'route-feeder',
  routeTrunk: 'route-trunk',
  routeBackbone: 'route-backbone',
  routePlanned: 'route-planned',
  routeMetro: 'route-metro',
  routeLabel: 'route-label',
  stopBusHub: 'stop-bus-hub',
  stopBusMajor: 'stop-bus-major',
  stopBusAll: 'stop-bus-all',
  metroHub: 'metro-hub',
  metroStop: 'metro-stop',
  metroStopPlanned: 'metro-stop-planned',
  selRouteCasing: 'sel-route-casing',
  selRoute: 'sel-route',
  selRouteLabel: 'sel-route-label',
  selStops: 'sel-stops',
  selStation: 'sel-station',
  crossStation: 'cross-station',
  stopLabelCore: 'stop-label-core',
  stopLabelMajor: 'stop-label-major',
  stopLabelAll: 'stop-label-all',
} as const;

export const STATION_CLICK_LAYERS = [
  L.stopBusHub, L.stopBusMajor, L.stopBusAll, L.metroHub, L.metroStop, L.metroStopPlanned,
];
export const ROUTE_CLICK_LAYERS = [
  L.routeFeeder, L.routeTrunk, L.routeBackbone, L.routePlanned, L.routeMetro,
];
export const LABEL_LAYER_IDS = [
  L.districtLabel, L.waterLabel, L.roadLabel, L.routeLabel,
  L.stopLabelCore, L.stopLabelMajor, L.stopLabelAll, L.selRouteLabel,
];

const emptyFC = () => ({ type: 'FeatureCollection', features: [] });

function routeFC(r: TransitRoute) {
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: r.path },
      properties: { id: r.id, name: r.name, color: r.color, kind: r.kind, tier: r.tier, planned: r.planned ? 1 : 0 },
    }],
  };
}

function stationPointFC(s: Station) {
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      geometry: { type: 'Point', coordinates: s.coord },
      properties: { id: s.id, name: s.name },
    }],
  };
}

function selectedStopsFC(r: TransitRoute, data: CityData) {
  return {
    type: 'FeatureCollection',
    features: r.stationIds
      .map((id) => data.stationById.get(id))
      .filter((s): s is Station => !!s)
      .map((s) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: s.coord },
        properties: { id: s.id, name: s.name, color: r.color, kind: s.kind },
      })),
  };
}

function catchmentFC(r: TransitRoute, data: CityData, radiusM: number) {
  return {
    type: 'FeatureCollection',
    features: r.stationIds
      .map((id) => data.stationById.get(id))
      .filter((s): s is Station => !!s)
      .map((s) => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [circlePolygon(s.coord, radiusM, 36)] },
        properties: { id: s.id },
      })),
  };
}

export function buildDynamicFC(data: CityData, state: { selection: AppState['selection']; settings: Pick<AppState['settings'], 'walkRadiusM'> }) {
  const line = state.selection.lineId ? data.routeById.get(state.selection.lineId) ?? null : null;
  const station = state.selection.stationId ? data.stationById.get(state.selection.stationId) ?? null : null;
  return {
    selRoute: line ? routeFC(line) : emptyFC(),
    selStops: line ? selectedStopsFC(line, data) : emptyFC(),
    selStation: station ? stationPointFC(station) : emptyFC(),
    catchments: line ? catchmentFC(line, data, state.settings.walkRadiusM) : emptyFC(),
  };
}

// 道路宽度按等级 + 缩放插值（表达式返回 any 以简化类型）
function roadWidthExpr(core: boolean): any {
  return [
    'interpolate', ['linear'], ['zoom'],
    9, ['match', ['get', 'level'],
      'express', core ? 4.6 : 8.2,
      'arterial', core ? 3.0 : 5.6,
      'secondary', core ? 1.7 : 3.6,
      'local', core ? 1.0 : 2.4,
      core ? 3 : 4],
    16, ['match', ['get', 'level'],
      'express', core ? 9.5 : 14,
      'arterial', core ? 5.6 : 9,
      'secondary', core ? 3.2 : 6,
      'local', core ? 2.0 : 4.2,
      core ? 4 : 5],
  ];
}

interface LabelOpts {
  id: string; source: string; minzoom?: number; maxzoom?: number;
  filter?: unknown[]; field: string; size: number | unknown[];
  color?: string; halo?: number; padding?: number;
  placement?: 'point' | 'line'; anchor?: string[]; radial?: number;
  spacing?: number; letterSpacing?: number;
}

/** 统一构造 symbol 标注层：layout 与 paint 属性分离，碰撞避让默认开启 */
function labelLayer(o: LabelOpts): any {
  const layout: Record<string, unknown> = {
    'text-font': [FONT],
    'text-field': o.field,
    'text-size': o.size,
    'text-allow-overlap': false,
    'text-ignore-placement': false,
    'symbol-avoid-edges': true,
    'text-padding': o.padding ?? 3,
  };
  if (o.placement === 'line') {
    layout['symbol-placement'] = 'line';
    layout['symbol-spacing'] = o.spacing ?? 320;
  }
  if (o.anchor) {
    layout['text-variable-anchor'] = o.anchor;
    layout['text-radial-offset'] = o.radial ?? 0.6;
  }
  if (o.letterSpacing !== undefined) layout['text-letter-spacing'] = o.letterSpacing;
  const paint: Record<string, unknown> = {
    'text-color': o.color ?? '#334155',
    'text-halo-color': '#ffffff',
    'text-halo-width': o.halo ?? 1.5,
    'text-halo-blur': 0.4,
  };
  const layer: Record<string, unknown> = {
    id: o.id, type: 'symbol', source: o.source, layout, paint,
  };
  if (o.minzoom !== undefined) layer.minzoom = o.minzoom;
  if (o.maxzoom !== undefined) layer.maxzoom = o.maxzoom;
  if (o.filter) layer.filter = o.filter;
  return layer;
}

export function buildStyle(data: CityData): StyleSpecification {
  const dyn = buildDynamicFC(data, {
    selection: { lineId: 'METRO-M1', stationId: null },
    settings: { walkRadiusM: 500 },
  });

  const sources: Record<string, unknown> = {
    districts: { type: 'geojson', data: {
      type: 'FeatureCollection',
      features: data.districts.map((d, i) => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [d.polygon] },
        properties: { id: d.id, name: d.name, label: d.label, tone: i % 3 },
      })),
    } },
    population: { type: 'geojson', data: {
      type: 'FeatureCollection',
      features: data.popCells.map((c) => ({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [c.polygon] },
        properties: { id: c.id, density: c.density, pop: c.pop, districtId: c.districtId },
      })),
    } },
    water: { type: 'geojson', data: {
      type: 'FeatureCollection',
      features: data.water.map((w) => ({
        type: 'Feature', geometry: w.geometry, properties: { id: w.id, kind: w.kind, name: w.name ?? '' },
      })),
    } },
    roads: { type: 'geojson', data: {
      type: 'FeatureCollection',
      features: data.roads.map((r) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: r.path },
        properties: { id: r.id, name: r.name, level: r.level },
      })),
    } },
    routes: { type: 'geojson', data: {
      type: 'FeatureCollection',
      features: data.routes.map((r) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: r.path },
        properties: {
          id: r.id, name: r.name, code: r.code, kind: r.kind, tier: r.tier,
          color: r.color, planned: r.planned ? 1 : 0,
        },
      })),
    } },
    stations: { type: 'geojson', data: {
      type: 'FeatureCollection',
      features: data.stations.map((s) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: s.coord },
        properties: {
          id: s.id, name: s.name, kind: s.kind, tier: s.labelTier,
          transfer: s.transfer ? 1 : 0, planned: s.planned ? 1 : 0,
        },
      })),
    } },
    catchments: { type: 'geojson', data: dyn.catchments },
    'sel-route': { type: 'geojson', data: dyn.selRoute },
    'sel-stops': { type: 'geojson', data: dyn.selStops },
    'sel-station': { type: 'geojson', data: dyn.selStation },
    'cross-station': { type: 'geojson', data: emptyFC() },
  };

  const layers: unknown[] = [
    { id: L.bg, type: 'background', paint: { 'background-color': '#edf1f6' } },

    // 人口底图
    {
      id: L.popFill, type: 'fill', source: 'population', minzoom: 9,
      paint: {
        'fill-color': [
          'interpolate', ['linear'], ['get', 'density'],
          200, 'rgba(191,219,254,0.30)',
          3000, 'rgba(147,197,253,0.42)',
          7000, 'rgba(96,165,250,0.50)',
          12000, 'rgba(37,99,235,0.55)',
        ],
      },
    },
    {
      id: L.popOutline, type: 'line', source: 'population', minzoom: 11,
      paint: { 'line-color': 'rgba(255,255,255,0.65)', 'line-width': 0.6 },
    },

    // 片区
    {
      id: L.districtFill, type: 'fill', source: 'districts',
      paint: {
        'fill-color': ['match', ['get', 'tone'], 0, '#f4f7fb', 1, '#eef3f9', 2, '#f6f8fb', '#f4f7fb'],
        'fill-opacity': 0.55,
      },
    },
    {
      id: L.districtBoundary, type: 'line', source: 'districts',
      paint: {
        'line-color': '#b6c2d2',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.1, 16, 2.2],
      },
    },
    labelLayer({
      id: L.districtLabel, source: 'districts', minzoom: 9, maxzoom: 15,
      field: '{label}', size: ['interpolate', ['linear'], ['zoom'], 9, 12, 15, 19],
      color: '#8a97a8', halo: 2.4, padding: 6, letterSpacing: 0.12,
    }),

    // 水系
    { id: L.waterPolygon, type: 'fill', source: 'water', filter: ['==', 'kind', 'lake'],
      paint: { 'fill-color': '#b9dcf5', 'fill-opacity': 0.95 } },
    { id: L.waterLine, type: 'line', source: 'water', filter: ['==', 'kind', 'river'],
      layout: { 'line-cap': 'round' },
      paint: {
        'line-color': '#a9d4f2',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 5, 16, 13],
      } },
    labelLayer({ id: L.waterLabel, source: 'water', minzoom: 10, field: '{name}', size: 11, color: '#2f7fc4', halo: 1.6 }),

    // 道路底图
    { id: L.roadCasing, type: 'line', source: 'roads',
      paint: { 'line-color': '#ffffff', 'line-width': roadWidthExpr(false), 'line-opacity': 0.95 } },
    { id: L.roadCore, type: 'line', source: 'roads',
      paint: {
        'line-color': ['match', ['get', 'level'],
          'express', '#e2a23c', 'arterial', '#a7b2c2', 'secondary', '#c3ccda', 'local', '#d8dee8', '#c3ccda'],
        'line-width': roadWidthExpr(true),
      } },
    labelLayer({
      id: L.roadLabel, source: 'roads', minzoom: 12.5,
      filter: ['in', 'level', 'express', 'arterial'],
      placement: 'line', field: '{name}', size: 10.5, color: '#748094', halo: 1.3, spacing: 320,
    }),

    // 步行接驳圈
    { id: L.catchFill, type: 'fill', source: 'catchments',
      paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.1 } },
    { id: L.catchLine, type: 'line', source: 'catchments',
      paint: { 'line-color': '#2563eb', 'line-width': 1.3, 'line-dasharray': [4, 3], 'line-opacity': 0.85 } },

    // 线路白色描边
    { id: L.routeCasing, type: 'line', source: 'routes',
      paint: {
        'line-color': 'rgba(255,255,255,0.92)',
        'line-width': ['interpolate', ['linear'], ['zoom'],
          9, ['match', ['get', 'tier'], 1, 7.5, 2, 5.5, 3, 3.6, 4],
          16, ['match', ['get', 'tier'], 1, 13, 2, 9, 3, 6, 7]],
      } },

    // 公交线路分层
    { id: L.routeFeeder, type: 'line', source: 'routes', minzoom: 13.5,
      filter: ['all', ['==', 'kind', 'bus'], ['==', 'tier', 3]],
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 13.5, 2.1, 17, 4],
        'line-opacity': 0.9,
      } },
    { id: L.routeTrunk, type: 'line', source: 'routes', minzoom: 11.5,
      filter: ['all', ['==', 'kind', 'bus'], ['==', 'tier', 2]],
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 11.5, 2.6, 16, 5.2],
        'line-opacity': 0.92,
      } },
    { id: L.routeBackbone, type: 'line', source: 'routes', minzoom: 9,
      filter: ['all', ['==', 'kind', 'bus'], ['==', 'tier', 1]],
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 3.1, 16, 7.2],
        'line-opacity': 0.95,
      } },
    { id: L.routePlanned, type: 'line', source: 'routes', minzoom: 10,
      filter: ['all', ['==', 'kind', 'metro'], ['==', 'planned', 1]],
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3, 16, 6],
        'line-dasharray': [6, 4], 'line-opacity': 0.9,
      } },
    { id: L.routeMetro, type: 'line', source: 'routes', minzoom: 9,
      filter: ['all', ['==', 'kind', 'metro'], ['!=', 'planned', 1]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 4.4, 16, 9],
        'line-opacity': 0.97,
      } },
    labelLayer({
      id: L.routeLabel, source: 'routes', minzoom: 12.5,
      filter: ['all', ['==', 'kind', 'metro'], ['!=', 'planned', 1]],
      placement: 'line', field: '{name}', size: 11.5, color: '#111827', halo: 2.2, spacing: 360,
    }),

    // 站点圆点
    { id: L.stopBusAll, type: 'circle', source: 'stations', minzoom: 13.5,
      filter: ['all', ['==', 'kind', 'bus'], ['==', 'tier', 3]],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 13.5, 1.7, 17, 3.1],
        'circle-color': '#8294ab', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 0.7,
        'circle-opacity': 0.95,
      } },
    { id: L.stopBusMajor, type: 'circle', source: 'stations', minzoom: 12,
      filter: ['all', ['==', 'kind', 'bus'], ['==', 'tier', 2]],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 2.3, 16, 3.8],
        'circle-color': '#4b5b74', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1,
      } },
    { id: L.stopBusHub, type: 'circle', source: 'stations', minzoom: 9,
      filter: ['all', ['==', 'kind', 'bus'], ['==', 'transfer', 1]],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 3.6, 16, 6.2],
        'circle-color': '#2563eb', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.6,
      } },
    { id: L.metroStopPlanned, type: 'circle', source: 'stations', minzoom: 11,
      filter: ['all', ['==', 'kind', 'metro'], ['==', 'planned', 1]],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.6, 16, 5],
        'circle-color': '#ffffff', 'circle-stroke-color': '#94a3b8', 'circle-stroke-width': 1.5,
      } },
    { id: L.metroStop, type: 'circle', source: 'stations', minzoom: 10.5,
      filter: ['all', ['==', 'kind', 'metro'], ['==', 'transfer', 0], ['!=', 'planned', 1]],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10.5, 3, 16, 5.6],
        'circle-color': '#ffffff', 'circle-stroke-color': '#1f2937', 'circle-stroke-width': 1.7,
      } },
    { id: L.metroHub, type: 'circle', source: 'stations', minzoom: 9.5,
      filter: ['all', ['==', 'kind', 'metro'], ['==', 'transfer', 1], ['!=', 'planned', 1]],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9.5, 4.6, 16, 8.4],
        'circle-color': '#ffffff', 'circle-stroke-color': '#111827', 'circle-stroke-width': 2.4,
      } },

    // 选中高亮
    { id: L.selRouteCasing, type: 'line', source: 'sel-route',
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 9, 17, 15], 'line-opacity': 0.95 } },
    { id: L.selRoute, type: 'line', source: 'sel-route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 5.5, 17, 10],
      } },
    { id: L.selStops, type: 'circle', source: 'sel-stops',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4.6, 17, 8.5],
        'circle-color': '#ffffff',
        'circle-stroke-color': ['get', 'color'],
        'circle-stroke-width': 3,
      } },
    { id: L.selStation, type: 'circle', source: 'sel-station',
      paint: {
        'circle-radius': 11, 'circle-color': 'rgba(37,99,235,0.22)',
        'circle-stroke-color': '#1d4ed8', 'circle-stroke-width': 2.6,
      } },
    { id: L.crossStation, type: 'circle', source: 'cross-station',
      paint: {
        'circle-radius': 12, 'circle-color': 'rgba(217,119,6,0.16)',
        'circle-stroke-color': '#d97706', 'circle-stroke-width': 3,
      } },

    // 站点名标注（三级抽稀 + 原生碰撞避让；旋转时碰撞索引随变换统一重算）
    labelLayer({
      id: L.stopLabelCore, source: 'stations', minzoom: 10,
      filter: ['==', 'tier', 1], field: '{name}',
      size: ['interpolate', ['linear'], ['zoom'], 10.5, 11, 16, 13.5],
      color: '#0f172a', halo: 1.7, padding: 3,
      anchor: ['top', 'bottom', 'right', 'left'], radial: 0.65,
    }),
    labelLayer({
      id: L.stopLabelMajor, source: 'stations', minzoom: 12,
      filter: ['==', 'tier', 2], field: '{name}',
      size: ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 12.5],
      color: '#334155', halo: 1.5, padding: 3,
      anchor: ['top', 'bottom', 'right', 'left'], radial: 0.6,
    }),
    labelLayer({
      id: L.stopLabelAll, source: 'stations', minzoom: 14.2,
      filter: ['==', 'tier', 3], field: '{name}',
      size: ['interpolate', ['linear'], ['zoom'], 14.2, 9.5, 17, 12],
      color: '#475569', halo: 1.3, padding: 3,
      anchor: ['top', 'bottom', 'right', 'left'], radial: 0.55,
    }),
    labelLayer({
      id: L.selRouteLabel, source: 'sel-route', minzoom: 10,
      placement: 'line', field: '{name}', size: 13.5, color: '#0f172a', halo: 2.6, spacing: 300,
    }),
  ];

  return {
    version: 8,
    name: 'yunzhou-transit',
    glyphs: GLYPHS_URL,
    sources: sources as StyleSpecification['sources'],
    layers: layers as StyleSpecification['layers'],
  } as StyleSpecification;
}
