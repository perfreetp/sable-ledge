import type { Box2, Vec2 } from '../types/geometry';
import type { Leader, LeaderSide } from '../types/annotation';
import { box } from '../geometry/box';
import { vec } from '../geometry/vec';
import { uid } from '../util/ids';

export interface SideItem {
  id: string;
  anchor: Vec2;
  labelWidth: number;
  labelHeight: number;
  text: string;
}

export interface SideLayout {
  leaders: Leader[];
  /** 标签盒（毫米），供渲染与障碍更新 */
  labelBoxes: { id: string; box: Box2; text: string; anchor: Vec2 }[];
  /** 汇聚主干线（共享通道） */
  trunk: Vec2[];
}

/**
 * 侧面通道重排：在视口外侧的专用通道内，把标签沿轴向按锚点投影排序后
 * 一维装箱均布，引线「锚点 → 汇聚主干 → 分叉标签」，同侧共享主干减少交叉。
 * 适用于侧立面第 3–7 档高度链（右侧垂直通道）等场景。
 */
export function packSideChannel(
  items: SideItem[],
  viewport: Box2,
  side: LeaderSide,
  channelGap = 14,
): SideLayout {
  const vertical = side === 'left' || side === 'right';
  const channelX =
    side === 'right'
      ? viewport.max.x - channelGap
      : viewport.min.x + channelGap;
  const trunkX = side === 'right' ? viewport.max.x - channelGap * 2.2 : viewport.min.x + channelGap * 2.2;

  // 按锚点在通道轴向上的坐标排序
  const sorted = items.slice().sort((a, b) =>
    vertical ? a.anchor.y - b.anchor.y : a.anchor.x - b.anchor.x,
  );

  const labelBoxes: SideLayout['labelBoxes'] = [];
  const leaders: Leader[] = [];
  const trunk: Vec2[] = [];

  // 通道可用长度与均布间距
  const axisMin = vertical ? viewport.min.y + channelGap : viewport.min.x + channelGap;
  const axisMax = vertical ? viewport.max.y - channelGap : viewport.max.x - channelGap;
  const usable = axisMax - axisMin;
  const step = sorted.length > 1 ? usable / (sorted.length - 1 || 1) : 0;

  sorted.forEach((item, idx) => {
    const labelId = uid('side-label');
    let bx: number, by: number, cx: number, cy: number;
    if (vertical) {
      cy = sorted.length === 1 ? (axisMin + axisMax) / 2 : axisMin + step * idx;
      by = cy - item.labelHeight / 2;
      if (side === 'right') {
        bx = channelX;
      } else {
        bx = channelX - item.labelWidth;
      }
      cx = bx;
    } else {
      cx = sorted.length === 1 ? (axisMin + axisMax) / 2 : axisMin + step * idx;
      bx = cx - item.labelWidth / 2;
      by = side === 'top' ? viewport.max.y - channelGap : viewport.min.y - channelGap + item.labelHeight;
      cy = by;
    }

    const labelBox: Box2 = box(bx, by, bx + item.labelWidth, by + item.labelHeight);
    labelBoxes.push({ id: labelId, box: labelBox, text: item.text, anchor: item.anchor });

    // 锚点 → 主干 → 标签入口，两段正交折线
    const entry: Vec2 = vertical ? vec(cx, cy) : vec(cx, cy);
    const trunkPoint: Vec2 = vertical ? vec(trunkX, item.anchor.y) : vec(item.anchor.x, trunkX);
    const elbowPoints = [item.anchor, trunkPoint, entry];
    trunk.push(trunkPoint);

    leaders.push({
      id: uid('side-leader'),
      anchor: item.anchor,
      elbowPoints,
      labelBoxId: labelId,
      side,
      status: 'movedToSide',
      obstacleHits: [],
    });
  });

  return { leaders, labelBoxes, trunk };
}
