import type { AnnotationSet, LabelBox, Leader } from '../types/annotation';
import type { Box2, Vec2 } from '../types/geometry';
import type { PathDto } from '../types/view-model';
import { pathsToObstacles, labelBoxesToObstacles, type Obstacle } from './obstacles';
import { routeLeader } from './router';
import { packSideChannel, type SideItem } from './label-packing';
import { measureText } from './text-measure';
import { uid } from '../util/ids';

export interface AnnotationInput {
  /** 需要引出标注的项 */
  items: Array<{
    id: string;
    anchor: Vec2;
    text: string;
    priority: number;
    /** 冲突时建议的侧面通道方向 */
    preferredSide?: Leader['side'];
  }>;
  /** 场景已有路径，作为避让障碍 */
  scenePaths: PathDto[];
  viewport: Box2;
  pxPerMm: number;
  fontSizeMm?: number;
  /** 强制走侧面通道的项 id（如冲突重排） */
  forceSideIds?: string[];
  side?: Leader['side'];
}

const FONT_MM = 9;

/**
 * 标注装配器：测量 → 障碍快照 → 逐个路由落位（每定一个加入障碍集）
 * → 退化/强制项进侧面通道 → 全局复核，输出完整 AnnotationSet。
 */
export function buildAnnotations(input: AnnotationInput): AnnotationSet {
  const fontSizeMm = input.fontSizeMm ?? FONT_MM;
  const force = new Set(input.forceSideIds ?? []);
  const obstacles: Obstacle[] = pathsToObstacles(input.scenePaths);

  const labels: LabelBox[] = [];
  const leaders: Leader[] = [];

  // 1) 侧面通道项（冲突重排或高度链）
  const sideItems: SideItem[] = [];
  const normalItems = input.items.slice().sort((a, b) => a.priority - b.priority);

  for (const item of normalItems) {
    const m = measureText(item.text, fontSizeMm, input.pxPerMm);
    if (force.has(item.id)) {
      sideItems.push({
        id: item.id,
        anchor: item.anchor,
        labelWidth: m.width,
        labelHeight: m.height,
        text: item.text,
      });
      continue;
    }
    // 2) 普通项：正交路由
    const leader = routeLeader({
      anchor: item.anchor,
      labelWidth: m.width,
      labelHeight: m.height,
      viewport: input.viewport,
      obstacles,
      preferredSide: item.preferredSide,
    });
    // 路由退化也转入侧面通道
    if (leader.status === 'degenerate') {
      sideItems.push({ id: item.id, anchor: item.anchor, labelWidth: m.width, labelHeight: m.height, text: item.text });
      continue;
    }
    // 用路由结果反推标签盒位置（取末拐点作为盒入口）
    const entry = leader.elbowPoints[leader.elbowPoints.length - 1] ?? item.anchor;
    const box: Box2 = {
      min: { x: entry.x, y: (entry.y - m.height / 2) as Vec2['y'] },
      max: { x: (entry.x + m.width) as Vec2['x'], y: (entry.y + m.height / 2) as Vec2['y'] },
    };
    const label: LabelBox = {
      id: leader.labelBoxId,
      box,
      text: item.text,
      anchor: item.anchor,
      priority: item.priority,
    };
    labels.push(label);
    leaders.push(leader);
    // 已落位标签加入障碍，避免后续重叠
    obstacles.push(...labelBoxesToObstacles([{ id: label.id, box: label.box }]));
  }

  // 3) 侧面通道统一装箱
  if (sideItems.length > 0) {
    const layout = packSideChannel(sideItems, input.viewport, input.side ?? 'right');
    for (const lb of layout.labelBoxes) {
      labels.push({ id: lb.id, box: lb.box, text: lb.text, anchor: lb.anchor, priority: 99 });
    }
    leaders.push(...layout.leaders);
    obstacles.push(...labelBoxesToObstacles(layout.labelBoxes.map((l) => ({ id: l.id, box: l.box }))));
  }

  return { labels, leaders, dimensions: [] };
}

/** 全局复核：检测标签盒两两重叠，返回需要重排的标签 id */
export function findOverlappingLabels(labels: LabelBox[]): string[] {
  const bad = new Set<string>();
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i].box;
      const b = labels[j].box;
      if (
        a.min.x <= b.max.x &&
        a.max.x >= b.min.x &&
        a.min.y <= b.max.y &&
        a.max.y >= b.min.y
      ) {
        bad.add(labels[j].id);
      }
    }
  }
  return [...bad];
}

export { uid };
