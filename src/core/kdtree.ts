// 轻量二维 KD 树 + 反距离加权（IDW）插值，用于多波束测点 -> 规则网格地形

export interface KdPoint {
  x: number;
  y: number;
  z: number;
}

interface Node {
  p: KdPoint;
  axis: 0 | 1;
  left: Node | null;
  right: Node | null;
}

export class KdTree {
  private root: Node | null = null;
  readonly size: number;

  constructor(points: KdPoint[]) {
    this.size = points.length;
    this.root = this.build(points.slice(), 0);
  }

  private build(pts: KdPoint[], depth: number): Node | null {
    if (pts.length === 0) return null;
    const axis = (depth % 2) as 0 | 1;
    pts.sort((a, b) => (axis === 0 ? a.x - b.x : a.y - b.y));
    const mid = pts.length >> 1;
    return {
      p: pts[mid],
      axis,
      left: this.build(pts.slice(0, mid), depth + 1),
      right: this.build(pts.slice(mid + 1), depth + 1),
    };
  }

  /** 返回距 (x,y) 最近的 k 个点（含距离平方） */
  nearestK(x: number, y: number, k: number): Array<{ p: KdPoint; d2: number }> {
    const best: Array<{ p: KdPoint; d2: number }> = [];
    const push = (item: { p: KdPoint; d2: number }) => {
      best.push(item);
      best.sort((a, b) => a.d2 - b.d2);
      if (best.length > k) best.pop();
    };
    const search = (node: Node | null) => {
      if (!node) return;
      const dx = x - node.p.x;
      const dy = y - node.p.y;
      const d2 = dx * dx + dy * dy;
      if (best.length < k || d2 < best[best.length - 1].d2) push({ p: node.p, d2 });
      const diff = node.axis === 0 ? dx : dy;
      const near = diff < 0 ? node.left : node.right;
      const far = diff < 0 ? node.right : node.left;
      search(near);
      const worst = best.length >= k ? best[best.length - 1].d2 : Infinity;
      if (diff * diff < worst) search(far);
    };
    search(this.root);
    return best;
  }
}

/**
 * IDW 插值：取最近 k 个测点，幂次 power，距离加微小 epsilon 防止除零。
 * 若最近点几乎重合则直接采用其高程。
 */
export function idwInterpolate(tree: KdTree, x: number, y: number, k = 10, power = 2.2): number {
  const neigh = tree.nearestK(x, y, k);
  if (neigh.length === 0) return 0;
  let num = 0;
  let den = 0;
  for (const n of neigh) {
    const d = Math.sqrt(n.d2);
    if (d < 1e-6) return n.p.z;
    const w = 1 / Math.pow(d + 0.05, power);
    num += w * n.p.z;
    den += w;
  }
  return num / den;
}
