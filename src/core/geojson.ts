// 沉水植物斑块 GeoJSON 导入 / 导出口径
// 坐标约定：与网格一致的本地工程坐标（米），网格范围 x∈[0,1280], y∈[0,280]

import type { PatchPolygon } from './types';

type GeoCoord = [number, number] | number[];

interface GeoFeature {
  type?: string;
  properties?: Record<string, unknown> | null;
  geometry?: { type: string; coordinates: unknown } | null;
}

interface GeoJson {
  type?: string;
  features?: GeoFeature[];
  geometry?: { type: string; coordinates: unknown };
  coordinates?: unknown;
  properties?: Record<string, unknown> | null;
}

function asRing(coords: unknown): Array<[number, number]> | null {
  if (!Array.isArray(coords) || coords.length < 3) return null;
  const ring: Array<[number, number]> = [];
  for (const c of coords) {
    if (!Array.isArray(c) || c.length < 2) return null;
    const x = Number(c[0]);
    const y = Number(c[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    ring.push([x, y]);
  }
  return ring;
}

function polygonsFromGeometry(geom: { type: string; coordinates: unknown } | null | undefined): Array<Array<[number, number]>> {
  if (!geom || typeof geom.type !== 'string') return [];
  const out: Array<Array<[number, number]>> = [];
  if (geom.type === 'Polygon') {
    const rings = geom.coordinates as unknown[];
    const ring = asRing(rings?.[0]);
    if (ring) out.push(ring);
  } else if (geom.type === 'MultiPolygon') {
    const polys = geom.coordinates as unknown[];
    for (const poly of polys ?? []) {
      const ring = asRing((poly as unknown[])?.[0]);
      if (ring) out.push(ring);
    }
  }
  return out;
}

/** 解析 GeoJSON 文本为斑块列表；同时兼容本系统导出的 {patches:[...]} 格式 */
export function parsePatchesGeoJson(text: string, fallbackName = '导入斑块'): PatchPolygon[] {
  const data = JSON.parse(text) as GeoJson & { patches?: PatchPolygon[] };

  // 本系统导出格式
  if (Array.isArray(data.patches)) {
    return data.patches
      .filter((p) => p && Array.isArray(p.ring) && p.ring.length >= 3)
      .map((p, i) => ({
        id: String(p.id ?? `IMP-${i + 1}`),
        name: String(p.name ?? `${fallbackName}-${i + 1}`),
        species: String(p.species ?? '苦草+黑藻群落'),
        ring: p.ring.map(([x, y]) => [Number(x), Number(y)] as [number, number]),
      }));
  }

  const rings: Array<{ ring: Array<[number, number]>; props?: Record<string, unknown> | null }> = [];

  if (data.type === 'FeatureCollection' && Array.isArray(data.features)) {
    for (const f of data.features) {
      for (const ring of polygonsFromGeometry(f.geometry)) rings.push({ ring, props: f.properties });
    }
  } else if (data.type === 'Feature') {
    for (const ring of polygonsFromGeometry(data.geometry)) rings.push({ ring, props: data.properties });
  } else if (data.type === 'Polygon' || data.type === 'MultiPolygon') {
    for (const ring of polygonsFromGeometry(data as GeoJson['geometry'])) rings.push({ ring });
  }

  const stamp = Date.now().toString(36);
  return rings.map((r, i) => {
    const props = r.props ?? {};
    const name = String(props.name ?? props.名称 ?? props.plaque ?? `${fallbackName}-${i + 1}`);
    const species = String(props.species ?? props.物种 ?? props.plant ?? '苦草+黑藻群落');
    return {
      id: `IMP-${stamp}-${i + 1}`,
      name,
      species,
      ring: r.ring,
    };
  });
}

export function patchesToGeoJson(patches: PatchPolygon[]): string {
  const fc = {
    type: 'FeatureCollection',
    name: '沉水植物斑块范围',
    coordinateSystem: '本地工程坐标(米)',
    features: patches.map((p) => ({
      type: 'Feature',
      properties: { id: p.id, name: p.name, species: p.species },
      geometry: {
        type: 'Polygon',
        coordinates: [p.ring.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100])],
      },
    })),
  };
  return JSON.stringify(fc, null, 2);
}

export function downloadText(filename: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
