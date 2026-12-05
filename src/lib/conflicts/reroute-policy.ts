import type { Conflict } from '../types/conflicts';
import type { LeaderSide } from '../types/annotation';

export interface ReroutePlan {
  forceSideIds: string[];
  side: LeaderSide;
}

/**
 * 冲突 → 标注重路由策略。
 * - 档位自身与动线冲突：该档标注直接进侧面通道；
 * - 包络侵入动线（blocker）：把重点挂钩档位（第 3–7 档）的标注一并引到侧面，
 *   给红色高亮冲突区让出空间，避免引线穿过包络弧线与动线虚线带。
 */
export function reroutePlan(
  conflicts: Conflict[],
  levelIds: string[] = [],
): ReroutePlan {
  const forceSideIds = new Set<string>();
  let side: LeaderSide = 'right';

  for (const c of conflicts) {
    if (c.suggestedAction === 'move-label-side' && c.levelId) {
      forceSideIds.add(c.levelId);
    }
    if (c.kind === 'envelope-corridor' && c.severity === 'blocker') {
      for (const id of levelIds) forceSideIds.add(id);
      side = c.location.x > 0 ? 'right' : 'left';
    }
  }
  return { forceSideIds: [...forceSideIds], side };
}
