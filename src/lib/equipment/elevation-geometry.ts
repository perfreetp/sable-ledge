import type { Equipment, AdjustLevel } from '../types/equipment';
import type { PathDto, CircleDto, TextDto, ViewGeometry } from '../types/view-model';
import type { Vec2 } from '../types/geometry';
import { vec } from '../geometry/vec';
import { boundingBox } from '../geometry/box';
import { uid } from '../util/ids';
import { formatDimension } from '../units/format';
import { mm } from '../units/mm';
import type { Mm } from '../units/mm';

/**
 * 侧立面几何。局部坐标：x 为框架净宽方向（0..width），y 为离地高度（0..columnHeight）。
 * 两根立柱在 x=0 与 x=width，孔位沿 y 等距，每档在 hookHeight 画短钩 + 横贯极限标记线。
 */
export function buildElevationGeometry(e: Equipment): ViewGeometry {
  const paths: PathDto[] = [];
  const circles: CircleDto[] = [];
  const texts: TextDto[] = [];
  const w = e.footprint.width as number;
  const h = e.holes.columnHeight as number;
  const t = e.tube.outer as number;
  const half = t / 2;

  const column = (cx: number) => {
    paths.push({
      id: uid('el-col'),
      points: [vec(cx - half, 0), vec(cx + half, 0), vec(cx + half, h), vec(cx - half, h)],
      closed: true,
      strokeColor: '#374151',
      strokeWidth: 0.9,
      fillColor: '#f3f4f6',
      role: 'tube',
    });
  };
  column(0);
  column(w);

  // 底座横梁
  paths.push({
    id: uid('el-base'),
    points: [vec(-half, 0), vec(w + half, 0), vec(w + half, (e.baseHeight as number) || t), vec(-half, (e.baseHeight as number) || t)],
    closed: true,
    strokeColor: '#6b7280',
    strokeWidth: 0.7,
    fillColor: '#e5e7eb',
    role: 'beam',
  });

  // 孔位（两立柱都画）
  const first = e.holes.firstHoleHeight as number;
  const spacing = e.holes.spacing as number;
  const holeR = (e.holes.diameter as number) / 2;
  const holeCount = Math.floor((h - first) / spacing) + 1;
  for (let i = 0; i < holeCount; i++) {
    const y = first + i * spacing;
    if (y > h) break;
    for (const cx of [0, w]) {
      circles.push({
        id: uid('el-hole'),
        center: vec(cx, y),
        radius: holeR as Mm,
        strokeColor: '#6b7280',
        role: 'hole',
      });
    }
  }

  // 每档挂钩短钩 + 横贯极限位置标记线（按档位线型区分）
  for (const lv of e.levels) {
    const y = lv.hookHeight as number;
    // 横贯净宽的极限标记线
    paths.push({
      id: uid('el-level'),
      points: [vec(0, y), vec(w, y)],
      lineStyle: lv.lineStyle,
      strokeColor: '#b45309',
      strokeWidth: 0.9,
      role: 'level-mark',
    });
    // 左立柱内侧短钩
    paths.push({
      id: uid('el-hook'),
      points: [vec(0, y), vec(t * 1.6, y)],
      lineStyle: 'solid',
      strokeColor: '#b45309',
      strokeWidth: 1.4,
      role: 'hook',
    });
  }

  // 第 3–7 档右侧垂直挂钩高度尺寸链（标注数据；实际引线避让交给 annotation 模块）
  const chain = e.levels.filter((l) => l.index >= 3 && l.index <= 7).sort((a, b) => a.index - b.index);
  const chainX = w + t * 4;
  if (chain.length > 0) {
    // 一条垂直主干 + 各档短水平界标
    const minY = chain[0].hookHeight as number;
    const maxY = chain[chain.length - 1].hookHeight as number;
    paths.push({
      id: uid('el-chain'),
      points: [vec(chainX, minY), vec(chainX, maxY)],
      lineStyle: 'solid',
      strokeColor: '#111827',
      strokeWidth: 0.6,
      role: 'dimension',
    });
    for (const lv of chain) {
      const y = lv.hookHeight as number;
      paths.push({
        id: uid('el-chain-tick'),
        points: [vec(chainX - t, y), vec(chainX + t, y)],
        lineStyle: 'solid',
        strokeColor: '#111827',
        strokeWidth: 0.6,
        role: 'dimension',
      });
      texts.push(levelLabel(lv, vec(chainX + t * 1.6, y)));
    }
  }

  const allPoints = paths.flatMap((p) => p.points).concat(circles.map((c) => c.center));
  return {
    paths,
    arcs: [],
    circles,
    texts,
    envelopes: [],
    traces: [],
    contentBounds: boundingBox(allPoints),
  };
}

/** 档位标签文本：第 N 档 · 适用身高段 · 承重 */
export function levelLabel(lv: AdjustLevel, point: Vec2): TextDto {
  const fromCm = Math.round((lv.applicableHeightBand.from as number) / 10);
  const toCm = Math.round((lv.applicableHeightBand.to as number) / 10);
  return {
    id: uid('el-level-text'),
    point,
    content: `第${lv.index}档 · ${fromCm}–${toCm}cm · ${lv.loadCapacity}kg`,
    fontSizeMm: mm(9),
    justification: 'left',
    fillColor: '#92400e',
    role: 'label',
  };
}

/** 供标注模块使用的纯文本（不含坐标） */
export function levelLabelText(lv: AdjustLevel): string {
  const fromCm = Math.round((lv.applicableHeightBand.from as number) / 10);
  const toCm = Math.round((lv.applicableHeightBand.to as number) / 10);
  return `第${lv.index}档 ${fromCm}–${toCm}cm ${formatDimension(lv.hookHeight, 'hard')} ${lv.loadCapacity}kg`;
}
