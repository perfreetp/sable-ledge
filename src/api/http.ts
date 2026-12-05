/**
 * 统一请求管线（框架无关），在契约驱动的端点描述之上实现：
 *
 * 1. 缓存：GET 列表 / 详情按契约 cacheTtlMs 缓存，命中直接返回并记监控；
 * 2. 合并：同一 method+path+query+body 的请求在途时，后续触发复用同一个
 *    Promise（短时间重复触发只发一次真实请求），每个被合并的调用各记一条监控；
 * 3. 令牌过期排队：首个收到 401 TOKEN_EXPIRED 的请求发起刷新，刷新期间到达的
 *    其它并发请求全部等待同一个刷新 Promise；刷新成功后所有排队请求统一重放；
 * 4. 失效：写操作成功后按契约 invalidate 标签自动失效对应缓存；
 * 5. 监控：每次调用、每次尝试、排队等待、合并、重放、缓存命中都写入 monitor。
 */
import { API_CONTRACT } from './generated/contract-types'
import type { EndpointId, EndpointTypeMap } from './generated/contract-types'
import { monitor } from './monitor'
import { cacheStore } from './cache'
import { authStore } from './auth-store'
import { mockServer, type MockResponse } from './mock-server'
import type { RefreshResponse } from './generated/contract-types'

export class ApiError extends Error {
  status: number
  code?: string
  details?: unknown
  constructor(res: Pick<MockResponse, 'status' | 'code' | 'message' | 'details'>) {
    super(res.message ?? `请求失败（HTTP ${res.status}）`)
    this.name = 'ApiError'
    this.status = res.status
    this.code = res.code
    this.details = res.details
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError
}

export interface CallOptions {
  pathParams?: Record<string, string | number>
  query?: unknown
  body?: unknown
  /** 监控页 / 按钮来源描述 */
  trigger?: string
  /** 跳过缓存读取（演练用，确保走到网络与鉴权管线） */
  bypassCache?: boolean
}

interface ResolvedCall {
  method: string
  path: string
  query: unknown
  body: unknown
  ep: (typeof API_CONTRACT.endpoints)[number]
}

interface InflightEntry {
  promise: Promise<unknown>
  leaderSeq: number
}

/** 在途请求去重表：dedupKey → 主请求 */
const inflight = new Map<string, InflightEntry>()

/** 刷新令牌的单飞 Promise：多个 401 共用同一次刷新 */
let refreshChain: Promise<string> | null = null

function stableStringify(value: unknown): string {
  if (value === undefined) return ''
  if (value === null) return 'null'
  if (typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`
}

function cloneData<T>(data: T): T {
  return JSON.parse(JSON.stringify(data)) as T
}

function resolvePath(pattern: string, pathParams?: Record<string, string | number>): string {
  return pattern.replace(/:([\w]+)/g, (_, key: string) =>
    encodeURIComponent(String(pathParams?.[key] ?? '')),
  )
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  return String(e)
}

/** 调用刷新接口（单飞），成功后新令牌写入 authStore（含跨页签 storage 广播） */
function refreshAccessToken(): Promise<string> {
  if (refreshChain) return refreshChain

  refreshChain = (async () => {
    const session = authStore.getSession()
    if (!session?.tokens?.refreshToken) {
      authStore.clearSession('refresh-failed')
      throw new ApiError({ status: 401, code: 'NO_REFRESH_TOKEN', message: '登录已失效，请重新登录' })
    }

    const refreshEvent = monitor.start({
      endpointId: 'auth.refresh',
      name: '刷新访问令牌（并发请求共用一次）',
      method: 'POST',
      path: '/auth/refresh',
      url: '/auth/refresh',
      trigger: 'token-expired-queue',
      isRefresh: true,
    })
    const t0 = performance.now()
    try {
      const res = await mockServer.handle({
        method: 'POST',
        path: '/auth/refresh',
        body: { refreshToken: session.tokens.refreshToken },
        token: null,
      })
      const durationMs = Math.round(performance.now() - t0)
      if (res.status !== 200 || !res.data) {
        monitor.finish(refreshEvent.id, {
          status: 'error',
          durationMs,
          httpStatus: res.status,
          errorMessage: res.message ?? '刷新失败',
        })
        authStore.clearSession('refresh-failed')
        throw new ApiError(res)
      }
      const data = res.data as RefreshResponse
      authStore.setSession({ tokens: data.tokens, user: data.user })
      monitor.finish(refreshEvent.id, { status: 'success', durationMs, httpStatus: 200 })
      return data.tokens.accessToken
    } catch (e) {
      if (!(e instanceof ApiError)) {
        monitor.finish(refreshEvent.id, {
          status: 'error',
          durationMs: Math.round(performance.now() - t0),
          errorMessage: errorMessage(e),
        })
        authStore.clearSession('refresh-failed')
      }
      throw e
    } finally {
      refreshChain = null
    }
  })()

  return refreshChain
}

/**
 * 执行一次真实请求尝试；遇到访问令牌过期时进入刷新队列，
 * 刷新完成后用新令牌重放（仅重放一次，避免死循环）。
 */
async function executeWithAuth(call: ResolvedCall, eventId: string): Promise<unknown> {
  const { ep } = call
  let attempt = 0
  let token = authStore.getAccessToken()

  for (;;) {
    attempt += 1
    const t0 = performance.now()
    const res = await mockServer.handle({
      method: ep.method,
      path: call.path,
      query: call.query as Record<string, unknown> | undefined,
      body: call.body,
      token,
    })
    const durationMs = Math.round(performance.now() - t0)
    monitor.addAttempt(eventId, {
      attempt,
      at: Date.now(),
      status: res.status,
      durationMs,
      note: attempt === 1 ? `首次请求 → ${res.status}` : `令牌刷新后重放 → ${res.status}`,
    })

    const isAuthEndpoint = ep.id === 'auth.login' || ep.id === 'auth.refresh'
    const tokenRejected = res.status === 401 && (res.code === 'TOKEN_EXPIRED' || res.code === 'TOKEN_INVALID')

    if (tokenRejected && !isAuthEndpoint && attempt === 1 && authStore.getRefreshToken()) {
      // 进入排队：所有并发 401 复用同一个 refreshChain
      monitor.patch(eventId, { queued: true })
      const queueStart = performance.now()
      try {
        await refreshAccessToken()
      } catch {
        monitor.patch(eventId, { errorMessage: '令牌刷新失败，会话已清除并登出' })
        throw new ApiError({
          status: 401,
          code: 'REFRESH_FAILED',
          message: '登录状态已过期，自动刷新失败，请重新登录',
        })
      }
      const queueWaitMs = Math.round(performance.now() - queueStart)
      monitor.patch(eventId, { queueWaitMs, replayed: true, replayCount: 1 })
      token = authStore.getAccessToken()
      continue // 统一重放
    }

    if (res.status >= 200 && res.status < 300) {
      return res.data
    }
    throw new ApiError(res)
  }
}

/**
 * 契约驱动的统一请求入口。
 * 返回类型由生成的 EndpointTypeMap[Id]['response'] 自动推导。
 */
export async function request<Id extends EndpointId>(
  id: Id,
  options: CallOptions = {},
): Promise<EndpointTypeMap[Id]['response']> {
  const ep = API_CONTRACT.endpoints.find((e) => e.id === id)
  if (!ep) throw new Error(`契约中不存在端点: ${String(id)}`)

  const path = resolvePath(ep.path, options.pathParams)
  const query = options.query
  const body = options.body
  const queryPart = stableStringify(query)
  const target = `${ep.method} ${path}${queryPart ? `?${queryPart}` : ''}`
  const cacheKey = ep.method === 'GET' && (ep.cacheTtlMs ?? 0) > 0 ? target : null
  const dedupKey = `${target} :: ${stableStringify(body)}`
  const trigger = options.trigger ?? `调用「${ep.name}」`

  const call: ResolvedCall = { method: ep.method, path, query, body, ep }

  // 1) 缓存读取（列表 / 详情）
  if (cacheKey && !options.bypassCache) {
    const cached = cacheStore.get(cacheKey)
    if (cached !== undefined) {
      const ev = monitor.start({
        endpointId: id,
        name: ep.name,
        method: ep.method,
        path,
        url: target,
        trigger,
        status: 'cached',
        fromCache: true,
        dedupKey,
      })
      monitor.finish(ev.id, { status: 'cached', durationMs: 0, httpStatus: 200 })
      return cloneData(cached) as EndpointTypeMap[Id]['response']
    }
  }

  // 2) 在途合并：相同键的重复触发复用主请求
  const leader = inflight.get(dedupKey)
  if (leader) {
    const ev = monitor.start({
      endpointId: id,
      name: ep.name,
      method: ep.method,
      path,
      url: target,
      trigger,
      merged: true,
      leaderSeq: leader.leaderSeq,
      dedupKey,
      status: 'pending',
    })
    const t0 = performance.now()
    try {
      const data = await leader.promise
      monitor.finish(ev.id, {
        status: 'success',
        durationMs: Math.round(performance.now() - t0),
        httpStatus: 200,
      })
      return cloneData(data) as EndpointTypeMap[Id]['response']
    } catch (err) {
      monitor.finish(ev.id, {
        status: 'error',
        durationMs: Math.round(performance.now() - t0),
        httpStatus: isApiError(err) ? err.status : undefined,
        errorMessage: errorMessage(err),
      })
      throw err
    }
  }

  // 3) 主请求
  const event = monitor.start({
    endpointId: id,
    name: ep.name,
    method: ep.method,
    path,
    url: target,
    trigger,
    dedupKey,
    status: 'pending',
  })
  const t0 = performance.now()
  const job = executeWithAuth(call, event.id)
  inflight.set(dedupKey, { promise: job, leaderSeq: event.seq })

  try {
    const data = await job
    const durationMs = Math.round(performance.now() - t0)
    monitor.finish(event.id, { status: 'success', durationMs, httpStatus: 200 })

    // 写缓存
    if (cacheKey && ep.cacheTtlMs) {
      cacheStore.set(cacheKey, data, ep.cacheTtlMs, ep.tags ?? [])
    }
    // 写操作成功 → 按契约标签自动失效对应缓存
    if (ep.method !== 'GET' && ep.invalidate && ep.invalidate.length > 0) {
      cacheStore.invalidateTags(ep.invalidate, `${ep.name}成功`)
    }
    return data as EndpointTypeMap[Id]['response']
  } catch (err) {
    monitor.finish(event.id, {
      status: 'error',
      durationMs: Math.round(performance.now() - t0),
      httpStatus: isApiError(err) ? err.status : undefined,
      errorMessage: errorMessage(err),
    })
    throw err
  } finally {
    if (inflight.get(dedupKey)?.promise === job) {
      inflight.delete(dedupKey)
    }
  }
}
