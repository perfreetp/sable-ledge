// 已挂载地图实例注册表：对比页两张图、跨图定位、PNG 导出都通过它取用
import type { Map as MLMap } from 'maplibre-gl';
import type { Station, TransitRoute } from '../data/types';

export type MapVariant = 'overview' | 'detail' | 'settings' | 'compareA' | 'compareB';

export interface MapApi {
  variant: MapVariant;
  map: MLMap;
  focusStation: (s: Station, opts?: { fly?: boolean; popup?: boolean }) => void;
  focusLine: (r: TransitRoute, padding?: number) => void;
  fitDistrict: (districtId: string, padding?: number) => void;
  setCrossStation: (s: Station | null) => void;
  exportPng: () => string;
}

const apis = new Map<MapVariant, MapApi>();

export function registerMap(api: MapApi) {
  apis.set(api.variant, api);
}
export function unregisterMap(variant: MapVariant) {
  apis.delete(variant);
}
export function getMapApi(variant: MapVariant): MapApi | null {
  return apis.get(variant) ?? null;
}
