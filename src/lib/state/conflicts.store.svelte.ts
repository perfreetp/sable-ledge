import type { Conflict } from '../types/conflicts';

/** 冲突列表（由派生几何模型计算后写入），供面板与高亮联动 */
export class ConflictStore {
  conflicts = $state<Conflict[]>([]);
  selectedId = $state<string | null>(null);

  set(list: Conflict[]) {
    this.conflicts = list;
  }

  select(id: string | null) {
    this.selectedId = id;
  }

  get blockers() {
    return this.conflicts.filter((c) => c.severity === 'blocker');
  }
}

export const conflictStore = new ConflictStore();
