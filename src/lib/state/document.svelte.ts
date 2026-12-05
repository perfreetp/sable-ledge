import type { EquipmentDocument } from '../types/equipment';
import type { AnthropometrySettings } from '../types/anthropometry';
import type { Corridor } from '../types/geometry';
import type { SheetSpec } from '../types/sheet';
import { mm } from '../units/mm';
import { vec } from '../geometry/vec';
import { buildSheetSpec } from '../sheet/layout';
import sampleDoc from '../data/sample-squat-rack.json';
import { toDomain } from '../validation/import-json';
import type { Mm } from '../units/mm';

/** 应用级文档状态（runes）。器械/人因/图幅/动线集中在此，面板只读改写这里 */
export class DocumentState {
  doc = $state<EquipmentDocument>(toDomain(sampleDoc as never));
  anthropometry = $state<AnthropometrySettings>({
    heightRange: { from: mm(1650), to: mm(1900) },
    heightSteps: mm(50),
    percentiles: [5, 50, 95],
    sex: 'male',
  });
  sheet = $state<SheetSpec>(buildSheetSpec('A3', 'landscape'));
  /** 场地动线走廊（应用级，不属于厂商器械 JSON） */
  corridors = $state<Corridor[]>([
    {
      id: '后方动线',
      halfWidth: mm(220),
      // 矢状面（侧立面）内的垂直通道带：中心线沿高度方向，
      // 半宽向前后展开，刻意压到肩/肘下蹲前扫包络以演示冲突检测与重排。
      centerline: {
        points: [vec(800, 0), vec(800, 2400)],
      },
    },
  ]);
  showEnvelope = $state(true);
  showCorridors = $state(true);

  get equipment() {
    return this.doc.equipments[0];
  }

  replaceDocument(next: EquipmentDocument) {
    this.doc = next;
  }

  setHeightRange(from: Mm, to: Mm) {
    this.anthropometry.heightRange = { from, to };
  }
}
