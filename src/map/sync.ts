// 把 AppState 的图层开关 / 口径设置 / 选择结果同步到已创建的 MapLibre 地图
import type { Map as MLMap, GeoJSONSource } from 'maplibre-gl';
import type { CityData, AppState } from '../data/types';
import { L, buildDynamicFC } from './style';

function setVis(map: MLMap, id: string, on: boolean) {
  try {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  } catch { /* 样式未就绪 */ }
}

function setRange(map: MLMap, id: string, min: number, max = 24) {
  try {
    if (map.getLayer(id)) map.setLayerZoomRange(id, min, max);
  } catch { /* noop */ }
}

function setLayout(map: MLMap, id: string, prop: string, value: unknown) {
  try {
    if (map.getLayer(id)) map.setLayoutProperty(id, prop, value as never);
  } catch { /* noop */ }
}

function setSourceData(map: MLMap, id: string, data: unknown) {
  try {
    const src = map.getSource(id) as GeoJSONSource | undefined;
    if (src) src.setData(data as never);
  } catch { /* noop */ }
}

const DENSITY_RANGES: Record<AppState['settings']['labelDensity'], {
  core: [number, number]; major: [number, number]; all: [number, number];
  road: [number, number]; route: [number, number]; district: [number, number]; scale: number; pad: number;
}> = {
  auto:   { core: [10, 24], major: [12, 24], all: [14.2, 24], road: [12.5, 24], route: [12.5, 24], district: [9, 15], scale: 1, pad: 3 },
  sparse: { core: [11.5, 24], major: [13, 24], all: [15, 24], road: [13.5, 24], route: [13.5, 24], district: [9, 14], scale: 0.92, pad: 5 },
  dense:  { core: [9.5, 24], major: [11.5, 24], all: [13, 24], road: [11.5, 24], route: [11.5, 24], district: [9, 16], scale: 1.08, pad: 2 },
};

function sizeExpr(minZ: number, minSize: number, maxSize: number, scale: number) {
  return ['interpolate', ['linear'], ['zoom'], minZ, minSize * scale, 16, maxSize * scale];
}

export function syncMap(map: MLMap, data: CityData, state: AppState) {
  const ly = state.layers;
  const st = state.settings;

  // —— 四大主开关 + 道路 / 标注 ——
  setVis(map, L.popFill, ly.population);
  setVis(map, L.popOutline, ly.population);

  setVis(map, L.roadCasing, ly.roads);
  setVis(map, L.roadCore, ly.roads);
  setVis(map, L.roadLabel, ly.roads && ly.labels);

  setVis(map, L.catchFill, ly.catchment);
  setVis(map, L.catchLine, ly.catchment);

  const busOn = ly.bus;
  const metroOn = ly.metro;
  const plannedOn = metroOn && st.showPlannedMetro;

  // 公交线网按口径设置决定层级门槛
  const scope = st.networkScope;
  const tierRange = (tier: 1 | 2 | 3): [number, number] | null => {
    if (scope === 'all') return [9, 24];
    if (scope === 'backbone') return tier === 1 ? [9, 24] : null;
    return tier === 1 ? [9, 24] : tier === 2 ? [11.5, 24] : [13.5, 24];
  };
  const feederRange = tierRange(3);
  const trunkRange = tierRange(2);
  const backboneRange = tierRange(1);
  setVis(map, L.routeFeeder, busOn && !!feederRange);
  setVis(map, L.routeTrunk, busOn && !!trunkRange);
  setVis(map, L.routeBackbone, busOn && !!backboneRange);
  if (feederRange) setRange(map, L.routeFeeder, feederRange[0], feederRange[1]);
  if (trunkRange) setRange(map, L.routeTrunk, trunkRange[0], trunkRange[1]);
  if (backboneRange) setRange(map, L.routeBackbone, backboneRange[0], backboneRange[1]);
  setVis(map, L.stopBusAll, busOn);
  setVis(map, L.stopBusMajor, busOn);
  setVis(map, L.stopBusHub, busOn);

  setVis(map, L.routeMetro, metroOn);
  setVis(map, L.routePlanned, plannedOn);
  setVis(map, L.metroStop, metroOn);
  setVis(map, L.metroHub, metroOn);
  setVis(map, L.metroStopPlanned, plannedOn);
  setVis(map, L.routeLabel, metroOn && ly.labels);

  // —— 标注层级 / 密度口径 ——
  const d = DENSITY_RANGES[st.labelDensity];
  setVis(map, L.districtLabel, ly.labels);
  setVis(map, L.waterLabel, ly.labels);
  setVis(map, L.stopLabelCore, ly.labels);
  setVis(map, L.stopLabelMajor, ly.labels);
  setVis(map, L.stopLabelAll, ly.labels);
  setVis(map, L.selRouteLabel, ly.labels);

  setRange(map, L.districtLabel, d.district[0], d.district[1]);
  setRange(map, L.roadLabel, d.road[0], d.road[1]);
  setRange(map, L.routeLabel, d.route[0], d.route[1]);
  setRange(map, L.stopLabelCore, d.core[0], d.core[1]);
  setRange(map, L.stopLabelMajor, d.major[0], d.major[1]);
  setRange(map, L.stopLabelAll, d.all[0], d.all[1]);

  setLayout(map, L.stopLabelCore, 'text-size', sizeExpr(d.core[0], 11, 13.5, d.scale));
  setLayout(map, L.stopLabelMajor, 'text-size', sizeExpr(d.major[0], 10, 12.5, d.scale));
  setLayout(map, L.stopLabelAll, 'text-size', sizeExpr(d.all[0], 9.5, 12, d.scale));
  setLayout(map, L.stopLabelCore, 'text-padding', d.pad);
  setLayout(map, L.stopLabelMajor, 'text-padding', d.pad);
  setLayout(map, L.stopLabelAll, 'text-padding', d.pad);

  // —— 选中线路 / 站点 / 接驳圈动态数据 ——
  const dyn = buildDynamicFC(data, state);
  setSourceData(map, 'sel-route', dyn.selRoute);
  setSourceData(map, 'sel-stops', dyn.selStops);
  setSourceData(map, 'sel-station', dyn.selStation);
  setSourceData(map, 'catchments', dyn.catchments);
}
