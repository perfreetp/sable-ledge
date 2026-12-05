import paper from 'paper';

/** 导出当前 project 为 SVG 字符串（矢量，供打印与交付） */
export function exportProjectSVG(scope: paper.PaperScope): string {
  return scope.project!.exportSVG({
    asString: true,
    precision: 3,
    matchShapes: true,
    embedImages: false,
  }) as unknown as string;
}

/** 导出指定边界的 SVG（用于按图幅视口裁切） */
export function exportBoundsSVG(
  scope: paper.PaperScope,
  bounds: { x: number; y: number; width: number; height: number },
): string {
  return scope.project!.exportSVG({
    asString: true,
    bounds: new paper.Rectangle(bounds.x, bounds.y, bounds.width, bounds.height),
    precision: 3,
    matchShapes: true,
  }) as unknown as string;
}
