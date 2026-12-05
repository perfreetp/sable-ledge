/** 固定图层顺序（自下而上）。渲染器按图层失效重绘，保证叠放次序确定 */
export const LAYER_NAMES = [
  'background',
  'corridor',
  'equipment',
  'envelope',
  'annotation',
  'conflict',
  'overlay',
] as const;

export type LayerName = (typeof LAYER_NAMES)[number];

/** 渲染 DTO 的 role → 所属图层映射 */
export const ROLE_LAYER: Record<string, LayerName> = {
  footprint: 'equipment',
  tube: 'equipment',
  hole: 'equipment',
  beam: 'equipment',
  'safety-zone': 'equipment',
  'level-mark': 'equipment',
  hook: 'equipment',
  'tube-round': 'equipment',
  corridor: 'corridor',
  envelope: 'envelope',
  dimension: 'annotation',
  leader: 'annotation',
  conflict: 'conflict',
};
