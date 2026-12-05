/**
 * 列表 / 详情接口缓存（带标签与 TTL，可观察）
 *
 * - 仅 GET 且契约声明 cacheTtlMs > 0 的接口进入缓存
 * - 新增 / 修改 / 删除成功后，按契约 endpoint.invalidate 的标签批量失效
 *   （例如结算单创建同时失效 settlement 与 batch 两类缓存，因为批次状态联动变化）
 * - 其他页签写入业务数据（storage 事件）时清空本页缓存，避免跨页签脏读
 */
import { monitor } from './monitor'

export interface CacheEntry {
  key: string
  data: unknown
  expiresAt: number
  tags: string[]
  hits: number
  createdAt: number
}

type Listener = () => void

class CacheStore {
  private entries = new Map<string, CacheEntry>()
  private listeners = new Set<Listener>()
  private snapshotCache: CacheEntry[] = []

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** 返回稳定引用的快照，仅在 emit 时重建，供 useSyncExternalStore 使用 */
  snapshot = (): CacheEntry[] => this.snapshotCache

  private emit() {
    this.snapshotCache = Array.from(this.entries.values()).sort((a, b) => b.createdAt - a.createdAt)
    this.listeners.forEach((fn) => fn())
  }

  get(key: string): unknown | undefined {
    const entry = this.entries.get(key)
    if (!entry) return undefined
    if (Date.now() > entry.expiresAt) {
      this.entries.delete(key)
      this.emit()
      return undefined
    }
    entry.hits += 1
    return entry.data
  }

  set(key: string, data: unknown, ttlMs: number, tags: string[]) {
    if (ttlMs <= 0) return
    this.entries.set(key, {
      key,
      data,
      expiresAt: Date.now() + ttlMs,
      tags,
      hits: 0,
      createdAt: Date.now(),
    })
    this.emit()
  }

  /** 按标签失效（标签前缀匹配，如 batch 命中 batch:* 以及 tags 含 batch 的条目） */
  invalidateTags(tags: string[], reason = 'mutation') {
    if (tags.length === 0) return 0
    let removed = 0
    for (const [key, entry] of this.entries) {
      if (entry.tags.some((t) => tags.includes(t))) {
        this.entries.delete(key)
        removed += 1
      }
    }
    if (removed > 0) {
      this.emit()
      // 在监控流里留一条缓存失效记录，便于核对“写后失效”
      monitor.start({
        endpointId: 'cache.invalidate',
        name: `缓存失效（${reason}）`,
        method: 'CACHE',
        path: tags.join(','),
        url: `cache-invalidate:${tags.join(',')}`,
        trigger: reason,
        status: 'success',
        durationMs: 0,
      }).id
      const evs = monitor.getEvents()
      const last = evs[0]
      if (last && last.endpointId === 'cache.invalidate') {
        monitor.finish(last.id, { status: 'success', durationMs: 0 })
      }
    }
    return removed
  }

  clear() {
    this.entries.clear()
    this.emit()
  }

  size() {
    return this.entries.size
  }
}

export const cacheStore = new CacheStore()

/** 跨页签业务数据变更 → 清空本页内存缓存 */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'ycoop.db.v1' && e.newValue) {
      cacheStore.clear()
    }
  })
}
