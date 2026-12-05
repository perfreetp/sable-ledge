import type { Dimension } from '../types/annotation';
import type { Vec2 } from '../types/geometry';
import { uid } from '../util/ids';
import { formatDimension } from '../units/format';
import type { DimensionKind } from '../units/format';
import type { Mm } from '../units/mm';

/** 构造一条尺寸标注（数值文本按 hard/soft 规则自动格式化） */
export function makeDimension(
  from: Vec2,
  to: Vec2,
  offset: Mm,
  orientation: Dimension['orientation'],
  kind: DimensionKind,
  value: Mm,
): Dimension {
  return {
    id: uid('dim'),
    from,
    to,
    offset,
    orientation,
    kind,
    text: formatDimension(value, kind),
  };
}

/** 生成一组等距垂直尺寸（如挂钩高度链）的标注数据 */
export function makeVerticalDimensionChain(
  points: { levelId: string; y: number; x: number }[],
  chainX: number,
  kind: DimensionKind = 'hard',
): Dimension[] {
  return points.map((p) =>
    makeDimension(
      { x: p.x as Vec2['x'], y: 0 as Vec2['y'] },
      { x: p.x as Vec2['x'], y: p.y as Vec2['y'] },
      (chainX - p.x) as Mm,
      'vertical',
      kind,
      p.y as Mm,
    ),
  );
}
