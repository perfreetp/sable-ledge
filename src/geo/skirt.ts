/**
 * 裁切/边界封口:找出只被一个三角形使用的边(网格边界边),
 * 向下挤出裙边墙,使裁切边和调查区外缘不露空。
 */
export function addSkirt(
  positions: Float32Array,
  indices: Uint32Array,
  bottomY: number
): { positions: Float32Array; indices: Uint32Array } {
  const vcount = positions.length / 3;
  // 统计边使用次数,记录边界边在三角形中的有向出现
  const edgeUse = new Map<string, { count: number; a: number; b: number }>();
  const addEdge = (a: number, b: number) => {
    const k = a < b ? a + '_' + b : b + '_' + a;
    const e = edgeUse.get(k);
    if (e) e.count++;
    else edgeUse.set(k, { count: 1, a, b });
  };
  for (let t = 0; t < indices.length; t += 3) {
    addEdge(indices[t], indices[t + 1]);
    addEdge(indices[t + 1], indices[t + 2]);
    addEdge(indices[t + 2], indices[t]);
  }

  const pos = Array.from(positions);
  const idx = Array.from(indices);
  const bottomVid = new Map<number, number>();
  const bottomOf = (top: number): number => {
    let v = bottomVid.get(top);
    if (v === undefined) {
      v = pos.length / 3;
      bottomVid.set(top, v);
      pos.push(pos[top * 3], bottomY, pos[top * 3 + 2]);
    }
    return v;
  };

  for (const e of edgeUse.values()) {
    if (e.count !== 1) continue;
    const aD = bottomOf(e.a), bD = bottomOf(e.b);
    // 裙边墙(双面渲染,绕向不敏感)
    idx.push(e.a, e.b, bD);
    idx.push(e.a, bD, aD);
  }

  return {
    positions: new Float32Array(pos),
    indices: new Uint32Array(idx),
  };
}
