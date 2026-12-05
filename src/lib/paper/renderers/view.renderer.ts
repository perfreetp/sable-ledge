import type { ViewEngine } from '../view-engine';
import type { ViewGeometry, ViewModel, PathDto } from '../../types/view-model';
import type { AnnotationSet } from '../../types/annotation';
import { LINE_STYLES } from '../../geometry/line-styles';
import { ROLE_LAYER, type LayerName } from '../layers';

/** PaperScope 类型经 ViewEngine 间接取得，避免直接导入仅用于类型的 paper 默认绑定 */
type Scope = ViewEngine['scope'];
type PaperPath = InstanceType<Scope['Path']>;

interface RenderCtx {
  engine: {
    scope: Scope;
    transform: { scale: number; offsetX: number; offsetY: number };
    activateLayer: (n: LayerName) => void;
    clearLayer: (n: LayerName) => void;
  };
}

const px = (ctx: RenderCtx, mmX: number, mmY: number) => ({
  x: mmX * ctx.engine.transform.scale + ctx.engine.transform.offsetX,
  y: mmY * ctx.engine.transform.scale + ctx.engine.transform.offsetY,
});

function applyLineStyle(scope: Scope, item: PaperPath, dto: PathDto) {
  const dash = LINE_STYLES[dto.lineStyle ?? 'solid'] ?? [];
  if (dash.length > 0) item.dashArray = dash;
  if (dto.strokeColor) item.strokeColor = new scope.Color(dto.strokeColor);
  // 线宽按毫米换算到像素（因不缩放 Item，需手工换算保证物理一致）
  item.strokeWidth = (dto.strokeWidth ?? 0.8) * ctxScale(item);
  if (dto.fillColor) item.fillColor = new scope.Color(dto.fillColor);
}

// 借助闭包外的 scale：渲染时统一在 drawPath 内设置
function ctxScale(_item: PaperPath): number {
  return currentScale;
}
let currentScale = 1;

export function renderViewModel(ctx: RenderCtx, model: ViewModel) {
  currentScale = ctx.engine.transform.scale || 1;
  renderGeometry(ctx, model.geometry);
  renderAnnotations(ctx, model.annotations);
}

function renderGeometry(ctx: RenderCtx, geo: ViewGeometry) {
  const { scope } = ctx.engine;
  for (const layerName of ['corridor', 'equipment', 'envelope', 'annotation', 'conflict'] as LayerName[]) {
    ctx.engine.clearLayer(layerName);
  }

  // 路径（含走廊、器械、包络参考线、冲突高亮）
  for (const dto of geo.paths) {
    const layer = ROLE_LAYER[dto.role] ?? 'equipment';
    ctx.engine.activateLayer(layer);
    drawPath(ctx, dto);
  }

  // 圆（孔位、圆管）
  for (const c of geo.circles) {
    ctx.engine.activateLayer(c.role === 'hole' ? 'equipment' : 'equipment');
    const center = px(ctx, c.center.x, c.center.y);
    const circle = new scope.Path.Circle({
      center: new scope.Point(center.x, center.y),
      radius: Math.max(0.5, c.radius * currentScale),
    });
    if (c.strokeColor) circle.strokeColor = new scope.Color(c.strokeColor);
    if (c.fillColor) circle.fillColor = new scope.Color(c.fillColor);
  }

  // 弧
  for (const arc of geo.arcs) {
    ctx.engine.activateLayer('envelope');
    const from = px(ctx, arc.center.x + arc.radius, arc.center.y);
    const through = px(
      ctx,
      arc.center.x + arc.radius * Math.cos(((arc.startDeg + arc.endDeg) / 2) * (Math.PI / 180)),
      arc.center.y + arc.radius * Math.sin(((arc.startDeg + arc.endDeg) / 2) * (Math.PI / 180)),
    );
    const to = px(
      ctx,
      arc.center.x + arc.radius * Math.cos(arc.endDeg * (Math.PI / 180)),
      arc.center.y + arc.radius * Math.sin(arc.endDeg * (Math.PI / 180)),
    );
    const p = new scope.Path.Arc(new scope.Point(from.x, from.y), new scope.Point(through.x, through.y), new scope.Point(to.x, to.y));
    if (arc.strokeColor) p.strokeColor = new scope.Color(arc.strokeColor);
    p.strokeWidth = (arc.strokeWidth ?? 0.8) * currentScale;
  }

  // 包络弧带（内/外边界 + 半透明填充）
  for (const band of geo.envelopes) {
    ctx.engine.activateLayer('envelope');
    drawEnvelope(ctx, band);
  }

  // 文字
  for (const t of geo.texts) {
    ctx.engine.activateLayer('annotation');
    const p = px(ctx, t.point.x, t.point.y);
    const text = new scope.PointText({
      point: new scope.Point(p.x, p.y),
      content: t.content,
      fontSize: t.fontSizeMm * currentScale,
      justification: t.justification ?? 'left',
      fillColor: new scope.Color(t.fillColor ?? '#111827'),
    });
    void text;
  }
}

function drawPath(ctx: RenderCtx, dto: PathDto) {
  const { scope } = ctx.engine;
  const pts = dto.points.map((p) => {
    const q = px(ctx, p.x, p.y);
    return new scope.Point(q.x, q.y);
  });
  if (pts.length < 2) return;
  const path = new scope.Path({ segments: pts, closed: dto.closed ?? false });
  applyLineStyle(scope, path, dto);
}

function drawEnvelope(ctx: RenderCtx, band: ViewGeometry['envelopes'][number]) {
  const { scope } = ctx.engine;
  const toPts = (poly: { x: number; y: number }[]) =>
    poly.map((p) => {
      const q = px(ctx, p.x, p.y);
      return new scope.Point(q.x, q.y);
    });
  // 外边界填充带（外边界闭合）
  const outer = new scope.Path({ segments: toPts(band.outer.points), closed: false });
  outer.strokeColor = new scope.Color(band.color);
  outer.strokeWidth = 0.7 * currentScale;
  outer.dashArray = [6, 3];
  const inner = new scope.Path({ segments: toPts(band.inner.points), closed: false });
  inner.strokeColor = new scope.Color(band.color);
  inner.strokeWidth = 0.5 * currentScale;
  inner.opacity = 0.7;
  // 凸包半透明填充
  const hull = new scope.Path({ segments: toPts(band.convexHull.points), closed: true });
  hull.strokeColor = new scope.Color(band.color);
  hull.strokeWidth = 0.4 * currentScale;
  hull.fillColor = new scope.Color(band.color);
  hull.opacity = 0.08;
}

function renderAnnotations(ctx: RenderCtx, ann: AnnotationSet) {
  const { scope } = ctx.engine;
  ctx.engine.activateLayer('annotation');

  // 引线
  for (const leader of ann.leaders) {
    const pts = [leader.anchor, ...leader.elbowPoints].map((p) => {
      const q = px(ctx, p.x, p.y);
      return new scope.Point(q.x, q.y);
    });
    const path = new scope.Path({ segments: pts, closed: false });
    path.strokeColor = new scope.Color(leader.status === 'movedToSide' ? '#7c3aed' : '#374151');
    path.strokeWidth = 0.5 * currentScale;
    if (leader.status === 'movedToSide') path.dashArray = [4, 2];
    // 末端小圆点
    const end = pts[pts.length - 1];
    const dot = new scope.Path.Circle({ center: end, radius: 1.1 * currentScale });
    dot.fillColor = new scope.Color('#374151');
  }

  // 标签文字（盒中心）
  for (const label of ann.labels) {
    const cx = (label.box.min.x + label.box.max.x) / 2;
    const cy = (label.box.min.y + label.box.max.y) / 2;
    const p = px(ctx, cx, cy);
    const text = new scope.PointText({
      point: new scope.Point(p.x, p.y),
      content: label.text,
      fontSize: 3.2 * currentScale,
      justification: 'center',
      fillColor: new scope.Color('#1f2937'),
    });
    text.justification = 'center';
  }

  // 尺寸线
  for (const dim of ann.dimensions) {
    const a = px(ctx, dim.from.x, dim.from.y);
    const b = px(ctx, dim.to.x, dim.to.y);
    const line = new scope.Path({
      segments: [new scope.Point(a.x, a.y), new scope.Point(b.x, b.y)],
    });
    line.strokeColor = new scope.Color('#111827');
    line.strokeWidth = 0.4 * currentScale;
  }
}
