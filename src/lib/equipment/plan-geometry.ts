import type { Equipment } from '../types/equipment';
import type { PathDto, CircleDto, ViewGeometry } from '../types/view-model';
import type { Vec2 } from '../types/geometry';
import { vec, rotateAround, add } from '../geometry/vec';
import { boundingBox } from '../geometry/box';
import { uid } from '../util/ids';
import type { Mm } from '../units/mm';

/** 矩形四角（局部坐标，origin 为左下角，w×d） */
function rectCorners(x: number, y: number, w: number, d: number): Vec2[] {
  return [vec(x, y), vec(x + w, y), vec(x + w, y + d), vec(x, y + d)];
}

/** 应用器械原点平移与旋转，把局部点变换到场地毫米坐标 */
function toWorld(e: Equipment, p: Vec2): Vec2 {
  const rotated = e.rotationDeg ? rotateAround(p, vec(0, 0), e.rotationDeg) : p;
  return add(e.origin, rotated);
}

function worldRect(e: Equipment, x: number, y: number, w: number, d: number): Vec2[] {
  return rectCorners(x, y, w, d).map((p) => toWorld(e, p));
}

/**
 * 俯视（平面）几何：占地轮廓、四角立柱截面（方管双线表壁厚/圆管）、
 * 底脚横梁、安全区外扩虚线。全部为毫米域 DTO。
 */
export function buildPlanGeometry(e: Equipment): ViewGeometry {
  const paths: PathDto[] = [];
  const circles: CircleDto[] = [];
  const { width, depth, safetyZone } = e.footprint;
  const t = e.tube.outer as number;

  // 占地轮廓（实线粗框）
  paths.push({
    id: uid('plan-footprint'),
    points: worldRect(e, 0, 0, width, depth),
    closed: true,
    lineStyle: 'solid',
    strokeColor: '#1f2937',
    strokeWidth: 1.2,
    role: 'footprint',
  });

  // 四角立柱截面
  const corner = (cx: number, cy: number) => {
    const half = t / 2;
    if (e.tube.section === 'round') {
      circles.push({
        id: uid('plan-col'),
        center: toWorld(e, vec(cx, cy)),
        radius: (t / 2) as Mm,
        strokeColor: '#374151',
        fillColor: '#e5e7eb',
        role: 'tube-round',
      });
    } else {
      // 外框
      paths.push({
        id: uid('plan-col-outer'),
        points: worldRect(e, cx - half, cy - half, t, t),
        closed: true,
        strokeColor: '#374151',
        strokeWidth: 0.8,
        fillColor: '#e5e7eb',
        role: 'tube',
      });
      // 内框（壁厚）
      const inner = t - 2 * (e.tube.wall as number);
      if (inner > 0) {
        paths.push({
          id: uid('plan-col-inner'),
          points: worldRect(e, cx - inner / 2, cy - inner / 2, inner, inner),
          closed: true,
          strokeColor: '#9ca3af',
          strokeWidth: 0.5,
          role: 'tube',
        });
      }
    }
  };
  corner(0, 0);
  corner(width, 0);
  corner(0, depth);
  corner(width, depth);

  // 底脚横梁（前后/左右连接立柱）
  const beamW = Math.max(t * 0.6, 20);
  paths.push({
    id: uid('plan-beam-x'),
    points: worldRect(e, 0, -beamW / 2, width, beamW),
    closed: true,
    strokeColor: '#6b7280',
    strokeWidth: 0.6,
    role: 'beam',
  });
  paths.push({
    id: uid('plan-beam-x2'),
    points: worldRect(e, 0, depth - beamW / 2, width, beamW),
    closed: true,
    strokeColor: '#6b7280',
    strokeWidth: 0.6,
    role: 'beam',
  });

  // 安全区外扩虚线
  if (safetyZone) {
    const sx = -(safetyZone.left as number);
    const sy = -(safetyZone.front as number);
    const sw = width + (safetyZone.left as number) + (safetyZone.right as number);
    const sd = depth + (safetyZone.front as number) + (safetyZone.rear as number);
    paths.push({
      id: uid('plan-safety'),
      points: worldRect(e, sx, sy, sw, sd),
      closed: true,
      lineStyle: 'dashed',
      strokeColor: '#0891b2',
      strokeWidth: 0.6,
      role: 'safety-zone',
    });
  }

  const allPoints = paths.flatMap((p) => p.points).concat(circles.map((c) => c.center));
  return {
    paths,
    arcs: [],
    circles,
    texts: [],
    envelopes: [],
    traces: [],
    contentBounds: boundingBox(allPoints),
  };
}
