import type { Vec2 } from './geometry';
import type { Mm } from '../units/mm';

export type Severity = 'info' | 'warning' | 'blocker';
export type ConflictKind =
  | 'envelope-corridor'
  | 'level-corridor'
  | 'label-overlap';

export type SuggestedAction =
  | 'reroute-leader'
  | 'move-label-side'
  | 'warn-only';

/** 一条检测到的冲突 */
export interface Conflict {
  id: string;
  kind: ConflictKind;
  /** 相关档位 id（档位-走廊/包络冲突时存在） */
  levelId?: string;
  corridorId: string;
  /** 毫米域最近冲突点 */
  location: Vec2;
  /** 净距 mm；负值表示侵入量 */
  clearance: Mm;
  severity: Severity;
  suggestedAction: SuggestedAction;
  /** 给用户的中文说明 */
  message: string;
}
