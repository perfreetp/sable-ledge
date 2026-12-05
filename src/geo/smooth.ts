/** 拉普拉斯光滑:以未光滑基准面为起点,按滑杆强度迭代。边界顶点钉住防止收缩。 */

export function buildAdjacency(indices: Uint32Array, vertexCount: number): Int32Array[] {
  const sets: Set<number>[] = new Array(vertexCount);
  for (let i = 0; i < vertexCount; i++) sets[i] = new Set();
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t], b = indices[t + 1], c = indices[t + 2];
    sets[a].add(b); sets[a].add(c);
    sets[b].add(a); sets[b].add(c);
    sets[c].add(a); sets[c].add(b);
  }
  return sets.map(s => Int32Array.from(s));
}

/** 网格边界顶点(只属于一条边的顶点)标记 */
export function boundaryVertices(indices: Uint32Array, vertexCount: number): Uint8Array {
  const edgeCount = new Map<string, number>();
  const add = (a: number, b: number) => {
    const k = a < b ? a + '_' + b : b + '_' + a;
    edgeCount.set(k, (edgeCount.get(k) ?? 0) + 1);
  };
  for (let t = 0; t < indices.length; t += 3) {
    add(indices[t], indices[t + 1]);
    add(indices[t + 1], indices[t + 2]);
    add(indices[t + 2], indices[t]);
  }
  const pinned = new Uint8Array(vertexCount);
  for (const [k, c] of edgeCount) {
    if (c === 1) {
      const [a, b] = k.split('_').map(Number);
      pinned[a] = 1;
      pinned[b] = 1;
    }
  }
  return pinned;
}

/**
 * @param baseY   未光滑基准高度
 * @param strength 0..1,映射到迭代次数(0..40)
 */
export function laplacianSmooth(
  baseY: Float32Array,
  adjacency: Int32Array[],
  pinned: Uint8Array,
  strength: number,
  lambda = 0.5
): Float32Array {
  const iterations = Math.round(strength * 40);
  const y = Float32Array.from(baseY);
  if (iterations === 0) return y;
  const tmp = new Float32Array(y.length);
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < y.length; i++) {
      if (pinned[i]) { tmp[i] = y[i]; continue; }
      const nb = adjacency[i];
      if (nb.length === 0) { tmp[i] = y[i]; continue; }
      let avg = 0;
      for (let j = 0; j < nb.length; j++) avg += y[nb[j]];
      avg /= nb.length;
      tmp[i] = y[i] + lambda * (avg - y[i]);
    }
    y.set(tmp);
  }
  return y;
}
