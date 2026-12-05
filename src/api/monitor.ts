/**
 * 请求监控事件仓库（轻量可观察 store）
 *
 * 每一次对接口的调用都会产生一条 MonitorEvent：
 *  - 正常请求：pending → success / error
 *  - 短时间重复触发被合并：follower 事件标记 merged，指向 leader 序号
 *  - Token 过期排队：事件标记 queued / queueWaitMs，刷新后标记 replayed / replayCount
 *  - 缓存命中：status = 'cached'
 *
 * 监控页通过 useMonitorEvents() 订阅，事件逐条实时列出。
 */

export type MonitorStatus = 'pending' | 'success' | 'error' | 'cached'

export interface AttemptInfo {
  attempt: number
  at: number
  status?: number
  durationMs?: number
  note?: string
}

export interface MonitorEvent {
  id: string
  /** 自增序号，监控页展示为 #序号 */
  seq: number
  endpointId: string
  name: string
  method: string
  /** 不含 query 的路径，如 /batches/:id 已替换为真实 id */
  path: string
  /** 含 query 的完整请求目标 */
  url: string
  /** 触发来源，如 页面加载 / 按钮:登记批次 / 并发演练 */
  trigger: string
  startedAt: number
  finishedAt?: number
  durationMs?: number
  status: MonitorStatus
  httpStatus?: number
  errorMessage?: string

  /** 缓存命中 */
  fromCache?: boolean

  /** 被合并的重复请求（follower） */
  merged?: boolean
  /** 合并到的主请求序号 */
  leaderSeq?: number

  /** 曾进入刷新等待队列 */
  queued?: boolean
  /** 排队等待刷新的毫秒数 */
  queueWaitMs?: number
  /** 刷新后已重放 */
  replayed?: boolean
  replayCount?: number

  /** 底层 HTTP 尝试记录（首次 401、重放等） */
  attempts: AttemptInfo[]

  /** 本次调用使用的去重键 */
  dedupKey?: string
  /** 是否为刷新令牌请求本身 */
  isRefresh?: boolean
}

const MAX_EVENTS = 400

type Listener = () => void

let seqCounter = 0
let idCounter = 0

class MonitorStore {
  private events: MonitorEvent[] = []
  private listeners = new Set<Listener>()

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  getEvents = (): MonitorEvent[] => this.events

  private emit() {
    this.listeners.forEach((fn) => fn())
  }

  start(init: Omit<MonitorEvent, 'id' | 'seq' | 'startedAt' | 'status' | 'attempts'> &
    Partial<Pick<MonitorEvent, 'status'>>): MonitorEvent {
    seqCounter += 1
    idCounter += 1
    const event: MonitorEvent = {
      attempts: [],
      startedAt: Date.now(),
      status: 'pending',
      ...init,
      id: `evt_${idCounter}_${Date.now().toString(36)}`,
      seq: seqCounter,
    }
    // 最新的排在最前
    this.events = [event, ...this.events].slice(0, MAX_EVENTS)
    this.emit()
    return event
  }

  patch(id: string, patch: Partial<MonitorEvent>) {
    const idx = this.events.findIndex((e) => e.id === id)
    if (idx === -1) return
    this.events = this.events.map((e) => (e.id === id ? { ...e, ...patch } : e))
    this.emit()
  }

  addAttempt(id: string, attempt: AttemptInfo) {
    const idx = this.events.findIndex((e) => e.id === id)
    if (idx === -1) return
    this.events = this.events.map((e) =>
      e.id === id ? { ...e, attempts: [...e.attempts, attempt] } : e,
    )
    this.emit()
  }

  finish(
    id: string,
    result: Pick<MonitorEvent, 'status'> &
      Partial<Pick<MonitorEvent, 'durationMs' | 'httpStatus' | 'errorMessage' | 'finishedAt'>>,
  ) {
    this.patch(id, { finishedAt: Date.now(), ...result })
  }

  clear() {
    this.events = []
    this.emit()
  }

  /** 统计信息（监控页卡片用） */
  stats() {
    const evs = this.events
    return {
      total: evs.length,
      success: evs.filter((e) => e.status === 'success').length,
      error: evs.filter((e) => e.status === 'error').length,
      cached: evs.filter((e) => e.fromCache).length,
      merged: evs.filter((e) => e.merged).length,
      queued: evs.filter((e) => e.queued).length,
      replayed: evs.filter((e) => e.replayed).length,
      pending: evs.filter((e) => e.status === 'pending').length,
    }
  }
}

export const monitor = new MonitorStore()
