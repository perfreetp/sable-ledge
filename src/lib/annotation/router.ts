import type { Box2, Vec2 } from '../types/geometry';
import type { Leader, LeaderSide, RoutingStatus } from '../types/annotation';
import { box, boxIntersect, expand } from '../geometry/box';
import { segmentHitsObstacle, type Obstacle } from './obstacles';
import { uid } from '../util/ids';

export interface RouteRequest {
  anchor: Vec2;
  labelWidth: number;
  labelHeight: number;
  viewport: Box2;
  obstacles: Obstacle[];
  /** 已存在的引线（避免共享路径过度重叠） */
  existingLeaders?: { elbowPoints: Vec2[] }[];
  preferredSide?: LeaderSide;
}

interface Candidate {
  side: LeaderSide;
  box: Box2;
  entry: Vec2;
  distance: number;
}

const GAP = 8; // 候选盒与锚点的基础间距 mm
const TURN_PENALTY = 6;
const NEAR_PENALTY = 4;

/** 生成四主方向、多档距离的候选标签盒 */
function buildCandidates(req: RouteRequest): Candidate[] {
  const { anchor, labelWidth: w, labelHeight: h, viewport } = req;
  const out: Candidate[] = [];
  const distances = [GAP, GAP * 2, GAP * 3.5, GAP * 5.5];
  const defs: Array<{ side: LeaderSide; make: (d: number) => { box: Box2; entry: Vec2 } }> = [
    {
      side: 'right',
      make: (d) => ({
        box: box(anchor.x + d, anchor.y - h / 2, anchor.x + d + w, anchor.y + h / 2),
        entry: { x: anchor.x + d, y: anchor.y },
      }),
    },
    {
      side: 'left',
      make: (d) => ({
        box: box(anchor.x - d - w, anchor.y - h / 2, anchor.x - d, anchor.y + h / 2),
        entry: { x: anchor.x - d, y: anchor.y },
      }),
    },
    {
      side: 'top',
      make: (d) => ({
        box: box(anchor.x - w / 2, anchor.y + d, anchor.x + w / 2, anchor.y + d + h),
        entry: { x: anchor.x, y: anchor.y + d },
      }),
    },
    {
      side: 'bottom',
      make: (d) => ({
        box: box(anchor.x - w / 2, anchor.y - d - h, anchor.x + w / 2, anchor.y - d),
        entry: { x: anchor.x, y: anchor.y - d },
      }),
    },
  ];
  for (const d of distances) {
    for (const def of defs) {
      const { box: b, entry } = def.make(d);
      // 必须整体落在视口内
      if (
        b.min.x >= viewport.min.x &&
        b.max.x <= viewport.max.x &&
        b.min.y >= viewport.min.y &&
        b.max.y <= viewport.max.y
      ) {
        out.push({
          side: def.side,
          box: b,
          entry,
          distance: d + (def.side === req.preferredSide ? -2 : 0),
        });
      }
    }
  }
  // 外侧偏好优先，其次距离短
  const sideRank: Record<LeaderSide, number> = {
    [req.preferredSide ?? 'right']: 0,
    right: 1,
    top: 2,
    left: 3,
    bottom: 4,
  };
  return out.sort((a, b) => sideRank[a.side] - sideRank[b.side] || a.distance - b.distance);
}

/** 收集障碍盒边坐标 + 锚点/候选盒边，构成正交路由网格 */
function buildGridLines(req: RouteRequest, candidate: Candidate) {
  const xs = new Set<number>([req.anchor.x, candidate.entry.x, candidate.box.min.x, candidate.box.max.x]);
  const ys = new Set<number>([req.anchor.y, candidate.entry.y, candidate.box.min.y, candidate.box.max.y]);
  for (const o of req.obstacles) {
    xs.add(o.box.min.x - GAP);
    xs.add(o.box.max.x + GAP);
    ys.add(o.box.min.y - GAP);
    ys.add(o.box.max.y + GAP);
  }
  return {
    xs: [...xs].sort((a, b) => a - b),
    ys: [...ys].sort((a, b) => a - b),
  };
}

/** 网格上的正交 A*，仅水平/垂直移动，输出含拐点的路径 */
function astarOrthogonal(req: RouteRequest, candidate: Candidate): Vec2[] | null {
  const { xs, ys } = buildGridLines(req, candidate);
  const key = (i: number, j: number) => i * 1000 + j;
  const start = { i: nearestIndex(xs, req.anchor.x), j: nearestIndex(ys, req.anchor.y) };
  const goal = { i: nearestIndex(xs, candidate.entry.x), j: nearestIndex(ys, candidate.entry.y) };

  const open = new Map<number, { i: number; j: number; g: number; f: number; parent: number | null }>();
  const cameFrom = new Map<number, number | null>();
  const gScore = new Map<number, number>();
  const startKey = key(start.i, start.j);
  gScore.set(startKey, 0);
  open.set(startKey, { ...start, g: 0, f: heuristic(start, goal, xs, ys), parent: null });

  let guard = 0;
  const maxIter = xs.length * ys.length * 4;

  while (open.size > 0 && guard++ < maxIter) {
    // 取 f 最小
    let currentKey = -1;
    let current = open.values().next().value;
    for (const [k, node] of open) {
      if (!current || node.f < current.f) {
        current = node;
        currentKey = k;
      }
    }
    if (currentKey < 0 || !current) break;
    if (current.i === goal.i && current.j === goal.j) {
      return reconstruct(cameFrom, currentKey, xs, ys);
    }
    open.delete(currentKey);

    const neighbors: Array<{ i: number; j: number }> = [
      { i: current.i + 1, j: current.j },
      { i: current.i - 1, j: current.j },
      { i: current.i, j: current.j + 1 },
      { i: current.i, j: current.j - 1 },
    ];
    for (const nb of neighbors) {
      if (nb.i < 0 || nb.i >= xs.length || nb.j < 0 || nb.j >= ys.length) continue;
      const a: Vec2 = { x: xs[current.i] as Vec2['x'], y: ys[current.j] as Vec2['y'] };
      const b: Vec2 = { x: xs[nb.i] as Vec2['x'], y: ys[nb.j] as Vec2['y'] };
      // 段穿过障碍则不可行
      if (segmentHitsObstacle(a, b, req.obstacles)) continue;
      const nbKey = key(nb.i, nb.j);
      const stepLen = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      const turn = cameFrom.has(currentKey) && isTurn(cameFrom, currentKey, nb) ? TURN_PENALTY : 0;
      const near = NEAR_PENALTY * proximity(nb, req.obstacles, xs, ys);
      const tentative = (gScore.get(currentKey) ?? Infinity) + stepLen + turn + near;
      if (tentative < (gScore.get(nbKey) ?? Infinity)) {
        cameFrom.set(nbKey, currentKey);
        gScore.set(nbKey, tentative);
        const h = heuristic(nb, goal, xs, ys);
        open.set(nbKey, { ...nb, g: tentative, f: tentative + h, parent: currentKey });
      }
    }
  }
  return null;
}

function nearestIndex(arr: number[], v: number): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < arr.length; i++) {
    const d = Math.abs(arr[i] - v);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function heuristic(a: { i: number; j: number }, b: { i: number; j: number }, xs: number[], ys: number[]): number {
  return Math.abs(xs[a.i] - xs[b.i]) + Math.abs(ys[a.j] - ys[b.j]);
}

function reconstruct(cameFrom: Map<number, number | null>, endKey: number, xs: number[], ys: number[]): Vec2[] {
  const pathKeys: number[] = [];
  let cur: number | null = endKey;
  while (cur !== null && cur !== undefined) {
    pathKeys.push(cur);
    cur = cameFrom.get(cur) ?? null;
  }
  pathKeys.reverse();
  return pathKeys.map((k) => {
    const i = Math.floor(k / 1000);
    const j = k % 1000;
    return { x: xs[i] as Vec2['x'], y: ys[j] as Vec2['y'] };
  });
}

function isTurn(
  cameFrom: Map<number, number | null>,
  currentKey: number,
  next: { i: number; j: number },
): boolean {
  const parentKey = cameFrom.get(currentKey);
  if (parentKey === undefined || parentKey === null) return false;
  const pj = parentKey % 1000;
  const cj = currentKey % 1000;
  const prevHorizontal = pj === cj;
  const nextHorizontal = next.j === cj;
  return prevHorizontal !== nextHorizontal;
}

function proximity(node: { i: number; j: number }, obstacles: Obstacle[], xs: number[], ys: number[]): number {
  const p: Vec2 = { x: xs[node.i] as Vec2['x'], y: ys[node.j] as Vec2['y'] };
  let score = 0;
  for (const o of obstacles) {
    const inflated = expand(o.box, GAP);
    if (boxIntersect({ min: p, max: p }, inflated)) score += 1;
  }
  return score;
}

/** 贪心回退：优先直行，遇盒在其外缘 + 余量插拐点绕行，限 maxDetour 次 */
function greedyOrthogonal(req: RouteRequest, candidate: Candidate, maxDetour = 3): Vec2[] | null {
  const path: Vec2[] = [req.anchor];
  let cur = req.anchor;
  let detours = 0;
  const target = candidate.entry;
  for (let step = 0; step < 12; step++) {
    if (Math.abs(cur.x - target.x) < 0.5 && Math.abs(cur.y - target.y) < 0.5) {
      path.push(target);
      return path;
    }
    // 先水平后垂直
    const horizontal: Vec2 = { x: target.x, y: cur.y };
    const hitH = segmentHitsObstacle(cur, horizontal, req.obstacles);
    if (!hitH && Math.abs(target.x - cur.x) > 0.5) {
      path.push(horizontal);
      cur = horizontal;
      continue;
    }
    const vertical: Vec2 = { x: cur.x, y: target.y };
    const hitV = segmentHitsObstacle(cur, vertical, req.obstacles);
    if (!hitV && Math.abs(target.y - cur.y) > 0.5) {
      path.push(vertical);
      cur = vertical;
      continue;
    }
    // 需要绕行
    if (detours >= maxDetour) return null;
    detours += 1;
    const blocker = req.obstacles.find((o) => hitH && segmentHitsObstacle(cur, horizontal, [o]));
    if (!blocker) return null;
    const goUp = target.y >= cur.y;
    const detourY = goUp ? blocker.box.max.y + GAP : blocker.box.min.y - GAP;
    const waypoint: Vec2 = { x: cur.x, y: detourY as Vec2['y'] };
    if (segmentHitsObstacle(cur, waypoint, req.obstacles)) return null;
    path.push(waypoint);
    cur = waypoint;
  }
  return null;
}

/** 主入口：为一条标注求正交引线路由 */
export function routeLeader(req: RouteRequest): Leader {
  const candidates = buildCandidates(req);
  const labelBoxId = uid('label');
  let firstFallback: Candidate | null = null;

  for (const cand of candidates) {
    if (req.obstacles.some((o) => boxIntersect(o.box, cand.box))) continue;
    if (!firstFallback) firstFallback = cand;
    const path = astarOrthogonal(req, cand);
    if (path) {
      return makeLeader(req, cand, path, labelBoxId, 'ok');
    }
  }

  // A* 全部无解：贪心回退
  if (firstFallback) {
    const g = greedyOrthogonal(req, firstFallback);
    if (g) return makeLeader(req, firstFallback, g, labelBoxId, 'rerouted');
  }
  // 彻底失败：退化直线，标记由上层转入侧面通道
  return makeLeader(
    req,
    firstFallback ?? candidates[0],
    [req.anchor, firstFallback?.entry ?? req.anchor],
    labelBoxId,
    'degenerate',
  );
}

function makeLeader(
  req: RouteRequest,
  cand: Candidate | undefined,
  elbowPoints: Vec2[],
  labelBoxId: string,
  status: RoutingStatus,
): Leader {
  return {
    id: uid('leader'),
    anchor: req.anchor,
    elbowPoints,
    labelBoxId,
    side: cand?.side ?? req.preferredSide ?? 'right',
    status,
    obstacleHits: [],
  };
}

export { box };
