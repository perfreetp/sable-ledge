import { onMount, onCleanup, createSignal, createEffect } from 'solid-js';
import type { Component } from 'solid-js';
import maplibregl, { type Map as MLMap, type Popup } from 'maplibre-gl';
import type { CityData, Station, TransitRoute, CameraState, LngLat } from '../data/types';
import { state, actions } from '../state/store';
import { buildStyle, STATION_CLICK_LAYERS, ROUTE_CLICK_LAYERS } from './style';
import { syncMap } from './sync';
import { registerMap, unregisterMap, type MapApi, type MapVariant } from './registry';
import { LNG0, LAT0, W, S, E, N } from '../data/bounds';

export interface MapViewProps {
  variant: MapVariant;
  data: CityData;
  class?: string;
  onStationClick?: (s: Station, map: MLMap) => void;
  onRouteClick?: (r: TransitRoute, map: MLMap) => void;
  onZoomChange?: (zoom: number) => void;
  onReady?: (api: MapApi) => void;
}

function boundsOfPath(path: LngLat[]): [[number, number], [number, number]] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of path) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  return [[minX, minY], [maxX, maxY]];
}

function stationPopupHTML(s: Station, data: CityData): string {
  const lines = s.lineIds
    .map((id) => data.routeById.get(id))
    .filter((r): r is TransitRoute => !!r);
  const metroLines = lines.filter((r) => r.kind === 'metro');
  const busLines = lines.filter((r) => r.kind === 'bus');
  const chip = (r: TransitRoute) =>
    `<span class="pp-chip" style="--c:${r.color}"><i></i>${r.name}</span>`;
  const chips = [...metroLines, ...busLines].slice(0, 10).map(chip).join('');
  const more = lines.length > 10 ? `<span class="pp-more">等 ${lines.length} 条线路</span>` : '';
  return `
    <div class="map-pop">
      <div class="pp-title">${s.name}</div>
      <div class="pp-sub">${s.kind === 'metro' ? '地铁站' : '公交站'}${s.transfer ? ' · 换乘枢纽' : ''}${s.planned ? ' · 规划' : ''}</div>
      <div class="pp-lines">${chips}${more}</div>
    </div>`;
}

const MapView: Component<MapViewProps> = (props) => {
  let containerRef: HTMLDivElement | undefined;
  let map: MLMap | undefined;
  let popup: Popup | null = null;
  const [ready, setReady] = createSignal(false);

  const defaultCamera = (): { center: LngLat; zoom: number } => {
    const saved = state.cameras[props.variant];
    if (saved) return { center: saved.center, zoom: saved.zoom };
    if (props.variant === 'compareA' || props.variant === 'compareB') {
      const did = props.variant === 'compareA' ? state.compare.a : state.compare.b;
      const d = props.data.districts.find((x) => x.id === did);
      if (d) return { center: d.center, zoom: 12.2 };
    }
    if (props.variant === 'detail') return { center: [LNG0, LAT0], zoom: 11.2 };
    return { center: [LNG0, LAT0], zoom: 10.2 };
  };

  onMount(() => {
    if (!containerRef) return;
    const cam = defaultCamera();
    const saved = state.cameras[props.variant];
    map = new maplibregl.Map({
      container: containerRef,
      style: buildStyle(props.data),
      center: cam.center,
      zoom: cam.zoom,
      bearing: saved?.bearing ?? 0,
      pitch: saved?.pitch ?? 0,
      canvasContextAttributes: { preserveDrawingBuffer: true },
      attributionControl: false,
      maxZoom: 18,
      minZoom: 8.5,
      dragRotate: true,
      touchPitch: true,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, showZoom: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-left');
    map.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: '云州市仿真线网 · 演示数据',
    }), 'bottom-right');

    popup = new maplibregl.Popup({ closeButton: true, maxWidth: '280px', offset: 14, className: 'transit-popup' });

    const showStationPopup = (s: Station) => {
      if (!map || !popup) return;
      popup.setLngLat(s.coord).setHTML(stationPopupHTML(s, props.data)).addTo(map);
    };

    const api: MapApi = {
      variant: props.variant,
      map,
      focusStation: (s, opts = {}) => {
        actions.selectStation(s.id);
        if (map) {
          if (opts.fly !== false) {
            map.flyTo({ center: s.coord, zoom: Math.max(map.getZoom(), 15), duration: 650 });
          }
          if (opts.popup !== false) showStationPopup(s);
        }
      },
      focusLine: (r, padding = 360) => {
        actions.selectLine(r.id);
        if (!map) return;
        map.fitBounds(boundsOfPath(r.path), {
          padding: { top: 70, bottom: 48, left: padding, right: padding === 360 ? 380 : padding },
          duration: 750,
        });
      },
      fitDistrict: (districtId, padding = 48) => {
        const d = props.data.districts.find((x) => x.id === districtId);
        if (!map || !d) return;
        map.fitBounds(boundsOfPath(d.polygon), { padding, duration: 650 });
      },
      setCrossStation: (s) => {
        if (!map) return;
        const src = map.getSource('cross-station') as maplibregl.GeoJSONSource | undefined;
        if (!src) return;
        src.setData(s ? {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: s.coord }, properties: { id: s.id } }],
        } : { type: 'FeatureCollection', features: [] });
      },
      exportPng: () => map!.getCanvas().toDataURL('image/png'),
    };
    registerMap(api);
    props.onReady?.(api);

    map.on('load', () => {
      setReady(true);
      syncMap(map!, props.data, state);
      // 首次进入且没有保存相机时，按变体取景
      if (!state.cameras[props.variant]) {
        if (props.variant === 'overview') {
          map!.fitBounds([[W, S], [E, N]], {
            padding: { top: 64, bottom: 40, left: 350, right: 28 }, duration: 0,
          });
        } else if (props.variant === 'settings') {
          map!.fitBounds([[W, S], [E, N]], { padding: 40, duration: 0 });
        } else if (props.variant === 'compareA' || props.variant === 'compareB') {
          const did = props.variant === 'compareA' ? state.compare.a : state.compare.b;
          const d = props.data.districts.find((x) => x.id === did);
          if (d) map!.fitBounds(boundsOfPath(d.polygon), { padding: 46, duration: 0 });
        } else if (props.variant === 'detail') {
          const lineId = state.selection.lineId;
          const r = lineId ? props.data.routeById.get(lineId) : null;
          if (r) {
            map!.fitBounds(boundsOfPath(r.path), {
              padding: { top: 70, bottom: 48, left: 340, right: 380 }, duration: 0,
            });
          } else {
            const d = props.data.districts.find((x) => x.id === 'yuncheng');
            if (d) map!.fitBounds(boundsOfPath(d.polygon), {
              padding: { top: 70, bottom: 48, left: 340, right: 380 }, duration: 0,
            });
          }
        }
      }
    });

    // 点击：优先站点，其次线路
    map.on('click', (e) => {
      if (!map) return;
      const stationHits = map.queryRenderedFeatures(e.point, { layers: STATION_CLICK_LAYERS });
      if (stationHits.length > 0) {
        const id = stationHits[0].properties?.id as string;
        const s = id ? props.data.stationById.get(id) : undefined;
        if (s) {
          actions.selectStation(s.id);
          showStationPopup(s);
          props.onStationClick?.(s, map);
          return;
        }
      }
      const routeHits = map.queryRenderedFeatures(e.point, { layers: ROUTE_CLICK_LAYERS });
      if (routeHits.length > 0) {
        const id = routeHits[0].properties?.id as string;
        const r = id ? props.data.routeById.get(id) : undefined;
        if (r) {
          actions.selectLine(r.id);
          popup?.remove();
          props.onRouteClick?.(r, map);
          return;
        }
      }
      popup?.remove();
      actions.selectStation(null);
    });

    // 悬停手型
    map.on('mousemove', (e) => {
      if (!map) return;
      const hits = map.queryRenderedFeatures(e.point, { layers: [...STATION_CLICK_LAYERS, ...ROUTE_CLICK_LAYERS] });
      map.getCanvas().style.cursor = hits.length > 0 ? 'pointer' : '';
    });

    // 相机状态持久化 + 缩放回调
    const saveCam = () => {
      if (!map) return;
      const cam: CameraState = {
        center: map.getCenter().toArray() as LngLat,
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      };
      actions.saveCamera(props.variant, cam);
    };
    map.on('moveend', saveCam);
    map.on('zoom', () => props.onZoomChange?.(map!.getZoom()));

    onCleanup(() => {
      unregisterMap(props.variant);
      popup?.remove();
      map?.remove();
      map = undefined;
    });
  });

  // 状态变化 → 同步图层 / 数据源
  createEffect(() => {
    const isReady = ready();
    // 显式订阅相关状态切片
    const layers = state.layers;
    const settings = state.settings;
    const selection = state.selection;
    void layers; void settings; void selection;
    if (isReady && map) syncMap(map, props.data, state);
  });

  return (
    <div class={`map-view ${props.class ?? ''}`}>
      <div ref={containerRef} class="map-canvas-host" />
    </div>
  );
};

export default MapView;
