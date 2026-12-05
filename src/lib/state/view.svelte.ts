import type { LeaderSide } from '../types/annotation';

/** 两视口各自的视图交互状态（zoom/pan/选中） */
interface ViewportState {
  zoom: number;
  panX: number;
  panY: number;
}

export class ViewState {
  plan = $state<ViewportState>({ zoom: 1, panX: 0, panY: 0 });
  elevation = $state<ViewportState>({ zoom: 1, panX: 0, panY: 0 });
  selectedLevelId = $state<string | null>(null);
  selectedConflictId = $state<string | null>(null);
  activeTab = $state<'equipment' | 'anthropometry' | 'levels' | 'sheet' | 'conflict'>('levels');
  /** 冲突触发的强制侧面重排方向与档位 id（默认空，由冲突面板触发） */
  forcedSide = $state<{ ids: string[]; side: LeaderSide }>({ ids: [], side: 'right' });

  selectLevel(id: string | null) {
    this.selectedLevelId = id;
  }
  selectConflict(id: string | null) {
    this.selectedConflictId = id;
  }
}
