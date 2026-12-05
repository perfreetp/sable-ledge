/**
 * 请求监控页的演练工具：确定性地触发
 *  - Token 过期 → 多并发排队 → 一次刷新 → 统一重放
 *  - 同一接口短时间 6 连触发 → 合并为 1 次真实请求
 *  - 列表/详情缓存命中
 */
import { authStore } from './auth-store'
import { forgeExpiredAccessToken } from './token-codec'
import { cacheStore } from './cache'
import { request } from './http'
import { api } from './client'

/** 把当前访问令牌改写为已过期（签名合法），下一次请求必然 401 TOKEN_EXPIRED */
export function expireCurrentToken(): boolean {
  const session = authStore.getSession()
  if (!session) return false
  const expiredAccess = forgeExpiredAccessToken(session.tokens.accessToken)
  authStore.setSession({
    ...session,
    tokens: { ...session.tokens, accessToken: expiredAccess },
  })
  return true
}

/**
 * 并发过期演练：先令令牌过期，再同一时刻并发 5 个不同接口。
 * 预期：5 条事件全部 401 → 共用 1 次刷新（刷新接口 1 条事件）
 * → 5 条全部排队等待后重放成功。所有请求 bypassCache 以保证走到鉴权管线。
 */
export async function runExpiryQueueDrill(): Promise<void> {
  expireCurrentToken()
  const calls = [
    request('batch.list', { query: { page: 1, pageSize: 10 }, bypassCache: true, trigger: '演练·并发1 批次列表' }),
    request('batch.stats', { bypassCache: true, trigger: '演练·并发2 批次统计' }),
    request('settlement.list', { query: { page: 1, pageSize: 10 }, bypassCache: true, trigger: '演练·并发3 结算单列表' }),
    request('gradePrice.list', { bypassCache: true, trigger: '演练·并发4 等级价' }),
    request('batch.detail', { pathParams: { id: 'b-0003' }, bypassCache: true, trigger: '演练·并发5 批次详情' }),
  ]
  await Promise.allSettled(calls)
}

/**
 * 合并演练：同一接口、同一参数在同一 tick 触发 6 次。
 * 预期：1 条主请求成功，5 条 follower 事件标记「已合并」并指向主请求序号，
 * Mock 端实际只收到 1 次调用。
 */
export async function runMergeDrill(): Promise<void> {
  const calls = Array.from({ length: 6 }, (_, i) =>
    request('batch.list', {
      query: { page: 1, pageSize: 10, keyword: 'merge-drill' },
      bypassCache: true,
      trigger: `演练·重复触发 #${i + 1}`,
    }),
  )
  await Promise.allSettled(calls)
}

/** 缓存演练：清空缓存后连续两次请求同一统计接口，第二次应命中缓存 */
export async function runCacheDrill(): Promise<void> {
  cacheStore.clear()
  await api.batchStats()
  await api.batchStats()
}
