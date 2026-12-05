/** 四档调节线型。Paper 渲染器与 HTML 图例共用同一常量，保证线型语义一致 */
export type LineStyleName = 'solid' | 'dashed' | 'dashDot' | 'dotted';

export const LINE_STYLES: Record<LineStyleName, number[]> = {
  solid: [],
  dashed: [8, 4],
  dashDot: [10, 3, 2, 3],
  dotted: [1, 3],
};

/** 线型的中文图例名 */
export const LINE_STYLE_LABELS: Record<LineStyleName, string> = {
  solid: '实线',
  dashed: '虚线',
  dashDot: '点划线',
  dotted: '点线',
};

export const LINE_STYLE_ORDER: LineStyleName[] = ['solid', 'dashed', 'dashDot', 'dotted'];
