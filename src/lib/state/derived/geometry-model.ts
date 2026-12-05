import type { Equipment } from '../../types/equipment';
import type { AnthropometrySettings } from '../../types/anthropometry';
import type { Corridor, Vec2, Box2 } from '../../types/geometry';
import type { ViewGeometry, ViewModel, PathDto, EnvelopeBandDto } from '../../types/view-model';
import type { AnnotationSet } from '../../types/annotation';
import { buildPlanGeometry } from '../../equipment/plan-geometry';
import { buildElevationGeometry, levelLabelText } from '../../equipment/elevation-geometry';
import { buildBodyModels } from '../../ergonomics/body-model';
import { buildEnvelopes, referencePoses } from '../../ergonomics/envelope';
import { resolveRom } from '../../data/joint-rom';
import { detectConflicts } from '../../conflicts/detect';
import { corridorToPolygon } from '../../conflicts/corridor';
import { buildAnnotations } from '../../annotation/leader';
import { reroutePlan } from '../../conflicts/reroute-policy';
import { placeAnkleInElevation, translatePoints } from '../placement';
import { add } from '../../geometry/vec';
import { boundingBox, expand, unionBoxes } from '../../geometry/box';
import { uid } from '../../util/ids';
import type { LeaderSide } from '../../types/annotation';

export interface DerivedViews {
  plan: ViewModel;
  elevation: ViewModel;
  conflicts: ReturnType<typeof detectConflicts>;
}

/** 把走廊转成虚线带 PathDto（坐标按 offset 平移到目标视口） */
function corridorPaths(corridors: Corridor[], offset: Vec2): PathDto[] {
  return corridors.map((c) => ({
    id: uid('corridor'),
    points: translatePoints(corridorToPolygon(c), offset),
    closed: true,
    lineStyle: 'dashed',
    strokeColor: '#0d9488',
    strokeWidth: 0.8,
    fillColor: 'rgba(13,148,136,0.08)',
    role: 'corridor',
  }));
}

/** 平移整条包络带 */
function shiftEnvelope(env: EnvelopeBandDto, offset: Vec2): EnvelopeBandDto {
  return {
    ...env,
    inner: { points: translatePoints(env.inner.points, offset) },
    outer: { points: translatePoints(env.outer.points, offset) },
    convexHull: { points: translatePoints(env.convexHull.points, offset) },
  };
}

/**
 * 组装两个视口的完整视图模型。
 * 说明：动线与下蹲包络的冲突在「侧立面」坐标空间评估（高度方向才有意义），
 * 因此先在矢状面（踝原点）算出走廊世界坐标，再统一平移进框架局部坐标。
 */
export function deriveViews(
  equipment: Equipment,
  anthropometry: AnthropometrySettings,
  corridors: Corridor[],
  options: { showEnvelope: boolean; showCorridors: boolean; pxPerMm: number; forcedSide?: { ids: string[]; side: LeaderSide } },
): DerivedViews {
  const ankle = placeAnkleInElevation(equipment);

  // —— 俯视（器械占地 + 安全区；俯视的包络用凸包占位）——
  const planGeo = buildPlanGeometry(equipment);

  // —— 侧立面器械几何 ——
  const elevGeoBase = buildElevationGeometry(equipment);

  // —— 人因包络（矢状面踝原点 → 平移到框架踝位）——
  const models = buildBodyModels(anthropometry);
  const envelopesWorld = options.showEnvelope
    ? buildEnvelopes(models, resolveRom(anthropometry.romOverrides), { x: 0 as Vec2['x'], y: 0 as Vec2['y'] })
    : [];
  const envelopes = envelopesWorld.map((b) => shiftEnvelope(b, ankle));

  // 参考人体姿态（中间身高）描线
  const refPoses = options.showEnvelope ? referencePoses(models, { x: 0 as Vec2['x'], y: 0 as Vec2['y'] }) : [];
  const refPaths: PathDto[] = [];
  if (refPoses.length > 0) {
    const last = refPoses[refPoses.length - 1];
    const chain = [last.ankle, last.knee, last.hip, last.shoulder, last.elbow, last.hand].map((p) => add(p, ankle));
    refPaths.push({
      id: uid('body-ref'),
      points: chain,
      lineStyle: 'solid',
      strokeColor: '#475569',
      strokeWidth: 0.7,
      role: 'envelope',
    });
  }

  // —— 冲突检测（在平移后的同一坐标空间，走廊也平移到框架踝位）——
  // 走廊世界坐标 → 侧立面对齐：走廊 y 是世界高度，直接用；x 平移踝 x
  const corridorOffset: Vec2 = { x: ankle.x as Vec2['x'], y: 0 as Vec2['y'] };
  const shiftedCorridors: Corridor[] = options.showCorridors
    ? corridors.map((c) => ({
        ...c,
        centerline: { points: translatePoints(c.centerline.points, corridorOffset) },
      }))
    : [];
  const conflicts = options.showCorridors
    ? detectConflicts({ envelopes, corridors: shiftedCorridors, equipment })
    : [];

  const corridorDto = corridorPaths(shiftedCorridors, { x: 0 as Vec2['x'], y: 0 as Vec2['y'] });

  // —— 合并侧立面几何 ——
  const elevGeo: ViewGeometry = {
    ...elevGeoBase,
    paths: [...elevGeoBase.paths, ...corridorDto, ...refPaths],
    envelopes,
    contentBounds: unionBoxes(
      [elevGeoBase.contentBounds, ...corridorDto.map((p) => boundingBox(p.points)), ...envelopes.map((e) => boundingBox(e.convexHull.points))].filter(
        (b): b is NonNullable<typeof b> => b !== null,
      ),
    ),
  };

  // 俯视包络：用矢状面凸包跨度在身体中线处画占位矩形
  if (options.showEnvelope && envelopes.length > 0) {
    const allHull = envelopes.flatMap((e) => e.convexHull.points);
    const hullBox = boundingBox(allHull);
    if (hullBox) {
      planGeo.paths.push({
        id: uid('plan-envelope'),
        points: planEnvelopeRect(equipment, hullBox),
        closed: true,
        lineStyle: 'dashed',
        strokeColor: '#2563eb',
        strokeWidth: 0.7,
        fillColor: 'rgba(37,99,235,0.06)',
        role: 'envelope',
      });
    }
  }

  // —— 标注（侧立面档位标签，冲突时强制侧面重排）——
  const viewport: Box2 = elevGeo.contentBounds
    ? expand(elevGeo.contentBounds, 40)
    : { min: { x: 0 as Vec2['x'], y: 0 as Vec2['y'] }, max: { x: 2000 as Vec2['x'], y: 2400 as Vec2['y'] } };
  const focusLevelIds = equipment.levels
    .filter((l) => l.index >= 3 && l.index <= 7)
    .map((l) => l.id);
  const reroute = reroutePlan(conflicts, focusLevelIds);
  const forceIds = options.forcedSide?.ids ?? reroute.forceSideIds;
  const side = options.forcedSide?.side ?? reroute.side;
  const annotationItems = equipment.levels.map((lv, i) => ({
    id: lv.id,
    anchor: { x: equipment.footprint.width, y: lv.hookHeight } as Vec2,
    text: levelLabelText(lv),
    priority: i,
    preferredSide: 'right' as LeaderSide,
  }));
  const annotations: AnnotationSet = buildAnnotations({
    items: annotationItems,
    scenePaths: elevGeo.paths,
    viewport,
    pxPerMm: options.pxPerMm,
    forceSideIds: forceIds,
    side,
  });

  // 冲突高亮 Path
  const conflictPaths: PathDto[] = conflicts
    .filter((c) => c.severity === 'blocker')
    .map((c) => ({
      id: uid('conflict-path'),
      points: [
        { x: (c.location.x - 12) as Vec2['x'], y: c.location.y },
        { x: (c.location.x + 12) as Vec2['x'], y: c.location.y },
      ],
      lineStyle: 'solid',
      strokeColor: '#dc2626',
      strokeWidth: 2.2,
      role: 'conflict',
    }));

  const elevation: ViewModel = {
    geometry: { ...elevGeo, paths: [...elevGeo.paths, ...conflictPaths] },
    annotations,
    conflicts,
  };

  const plan: ViewModel = {
    geometry: planGeo,
    annotations: { labels: [], leaders: [], dimensions: [] },
    conflicts: [],
  };

  return { plan, elevation, conflicts };
}

/** 俯视包络占位矩形（把矢状面 x 跨度映射到深度方向） */
function planEnvelopeRect(equipment: Equipment, hullBox: NonNullable<ReturnType<typeof boundingBox>>): Vec2[] {
  const depth = hullBox.max.y - hullBox.min.y;
  const w = equipment.footprint.width as number;
  const d = equipment.footprint.depth as number;
  const x0 = equipment.origin.x;
  const y0 = equipment.origin.y + d * 0.5 - depth * 0.5;
  return [
    { x: x0 as Vec2['x'], y: y0 as Vec2['y'] },
    { x: (x0 + w) as Vec2['x'], y: y0 as Vec2['y'] },
    { x: (x0 + w) as Vec2['x'], y: (y0 + depth) as Vec2['y'] },
    { x: x0 as Vec2['x'], y: (y0 + depth) as Vec2['y'] },
  ];
}
