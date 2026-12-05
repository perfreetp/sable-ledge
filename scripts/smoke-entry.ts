/**
 * 核心请求管线与业务规则的 Node 冒烟测试（由 scripts/run-smoke.mjs 注入
 * localStorage / window 垫片后调用 runSmoke）。
 * 运行: npm run smoke
 */
import { api } from '../src/api/client'
import { monitor } from '../src/api/monitor'
import { cacheStore } from '../src/api/cache'
import { authStore, AUTH_KEY } from '../src/api/auth-store'
import { mockServer } from '../src/api/mock-server'
import { runExpiryQueueDrill, runMergeDrill, runCacheDrill } from '../src/api/dev-tools'
import { verifyToken } from '../src/api/token-codec'
import { isApiError } from '../src/api/http'

let passed = 0
let failed = 0

function assert(cond: unknown, label: string, extra?: unknown) {
  if (cond) {
    passed += 1
    console.log(`  \x1b[32m✓\x1b[0m ${label}`)
  } else {
    failed += 1
    console.error(`  \x1b[31m✗ ${label}\x1b[0m`, extra ?? '')
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms))
}

/** 模拟 AuthContext.login：调登录接口后把会话写入 authStore */
async function loginAs(username: string, password = '123456') {
  const res = await api.login({ username, password })
  authStore.setSession({ tokens: res.tokens, user: res.user })
  return res
}

export async function runSmoke() {
  console.log('\n=== 1. 登录（记账员） ===')
  const millLogin = await loginAs('zhayou')
  assert(millLogin.user.role === 'mill', '记账员登录成功且角色正确', millLogin.user)
  assert(!!authStore.getAccessToken(), '会话已写入 authStore')

  console.log('\n=== 2. 重复触发合并（同接口 6 连 → 1 次真实请求） ===')
  const callsBeforeMerge = mockServer.callCount
  const mergeEventsBefore = monitor.getEvents().length
  await runMergeDrill()
  await sleep(50)
  const mergeEvents = monitor.getEvents().filter((e) => e.trigger.startsWith('演练·重复触发'))
  assert(mergeEvents.length === 6, `产生 6 条调用事件（实际 ${mergeEvents.length}）`)
  const leaders = mergeEvents.filter((e) => !e.merged)
  const followers = mergeEvents.filter((e) => e.merged)
  assert(leaders.length === 1, '恰好 1 条主请求事件', leaders.map((e) => e.seq))
  assert(followers.length === 5, '恰好 5 条被合并事件', followers.map((e) => e.seq))
  assert(
    followers.every((f) => f.leaderSeq === leaders[0]?.seq),
    `所有合并事件指向主请求 #${leaders[0]?.seq}`,
  )
  assert(
    followers.every((f) => f.status === 'success' && typeof f.durationMs === 'number'),
    '被合并请求最终状态为成功且有耗时',
  )
  const mergeMockDelta = mockServer.callCount - callsBeforeMerge
  assert(mergeMockDelta === 1, `Mock 实际只受理 1 次调用（实际 ${mergeMockDelta}）`, mergeMockDelta)
  assert(monitor.getEvents().length > mergeEventsBefore, '监控事件流有新增')

  console.log('\n=== 3. 缓存命中（连续两次统计请求） ===')
  cacheStore.clear()
  const callsBeforeCache = mockServer.callCount
  await runCacheDrill()
  const statsEvents = monitor
    .getEvents()
    .filter((e) => e.endpointId === 'batch.stats')
    .slice(0, 2)
  assert(statsEvents.length >= 2, '产生两次 batch.stats 事件')
  const cachedEvent = monitor.getEvents().find((e) => e.fromCache && e.endpointId === 'batch.stats')
  assert(!!cachedEvent, '第二次请求命中缓存并记录 cached 事件', cachedEvent?.status)
  const cacheMockDelta = mockServer.callCount - callsBeforeCache
  assert(cacheMockDelta === 1, `两次调用仅 1 次到达 Mock（实际 ${cacheMockDelta}）`, cacheMockDelta)

  console.log('\n=== 4. Token 过期 → 并发排队 → 一次刷新 → 统一重放 ===')
  const callsBeforeExpiry = mockServer.callCount
  const refreshEventsBefore = monitor.getEvents().filter((e) => e.isRefresh).length
  const t0 = Date.now()
  await runExpiryQueueDrill()
  const drillMs = Date.now() - t0
  const expiryEvents = monitor.getEvents().filter((e) => e.trigger.startsWith('演练·并发'))
  assert(expiryEvents.length === 5, `并发演练产生 5 条事件（实际 ${expiryEvents.length}）`)
  assert(expiryEvents.every((e) => e.status === 'success'), '5 个并发请求最终全部成功', expiryEvents.map((e) => e.status))
  assert(expiryEvents.every((e) => e.queued && e.replayed), '5 条均经历排队与重放', expiryEvents.map((e) => ({ q: e.queued, r: e.replayed, w: e.queueWaitMs })))
  assert(
    expiryEvents.every((e) => (e.queueWaitMs ?? 0) >= 700),
    `排队等待时长约等于刷新延迟（最小 ${Math.min(...expiryEvents.map((e) => e.queueWaitMs ?? 0))}ms）`,
  )
  const refreshEvents = monitor.getEvents().filter((e) => e.isRefresh)
  assert(refreshEvents.length - refreshEventsBefore === 1, '并发期间只发起 1 次刷新请求', refreshEvents.length)
  assert(refreshEvents[0]?.status === 'success' && (refreshEvents[0]?.durationMs ?? 0) >= 700, '刷新请求成功且耗时包含模拟延迟')
  const expiryMockDelta = mockServer.callCount - callsBeforeExpiry
  assert(
    expiryMockDelta === 11,
    `Mock 受理 = 5 首次 + 1 刷新 + 5 重放 = 11（实际 ${expiryMockDelta}）`,
    expiryMockDelta,
  )
  const freshToken = authStore.getAccessToken()
  const verify = verifyToken(freshToken)
  assert(verify.ok && verify.claims.typ === 'access', '刷新后写入新的有效 access token')
  console.log(`     演练总耗时 ${drillMs}ms`)

  console.log('\n=== 5. 领果超额拦截（给出剩余可领量） ===')
  const pending = await api.batchList({ status: 'pending', pageSize: 100 })
  const b1 = pending.list.find((b) => b.id === 'b-0001')!
  assert(!!b1 && b1.remainingWeight === 1250, '种子批次 b-0001 剩余可领 1250kg', b1?.remainingWeight)
  let overErr: unknown = null
  try {
    await api.pickupBatch('b-0001', { quantity: 99999 })
  } catch (e) {
    overErr = e
  }
  assert(isApiError(overErr) && overErr.status === 400 && overErr.code === 'QUANTITY_EXCEEDED', '超额领果被 400 拦截', (overErr as Error)?.message)
  const details = (overErr as { details?: any })?.details
  assert(
    details?.remaining === 1250 && details?.fruitWeight === 1250 && details?.pickedWeight === 0 && details?.requested === 99999,
    '错误详情包含剩余可领量等字段',
    details,
  )
  assert(/剩余可领量\s*1250/.test((overErr as Error).message), '错误消息中给出剩余可领量', (overErr as Error).message)

  const pickupOk = await api.pickupBatch('b-0002', { quantity: 300, note: '冒烟测试首车' })
  assert(pickupOk.pickedWeight === 300 && pickupOk.remainingWeight === 680 && pickupOk.status === 'pressing', '部分领果成功并转为榨油中', {
    picked: pickupOk.pickedWeight,
    remaining: pickupOk.remainingWeight,
    status: pickupOk.status,
  })

  console.log('\n=== 6. 出油率合理区间黄标复核 ===')
  const reviewBatch = await api.registerPressing('b-0007', { oilOutput: 200, grade: '一级' })
  assert(reviewBatch.pressing?.review === true, '出油率 28.6% 超区间 → review=true 黄标', reviewBatch.pressing)
  assert(Math.abs((reviewBatch.pressing?.yieldRate ?? 0) - 200 / 700) < 1e-4, '出油率 = 出油量/累计领果')
  const normalBatch = await api.registerPressing('b-0007', { oilOutput: 42, grade: '二级' })
  assert(normalBatch.pressing?.review === false, '更正为 6% 后 review=false', normalBatch.pressing)

  console.log('\n=== 7. 理事长结算：金额 = 出油量 × 等级价 + 状态联动 + 缓存失效 ===')
  await loginAs('lishizhang')
  assert(authStore.getSession()?.user.role === 'chairman', '切换理事长登录')

  // 先填充结算列表与批次列表缓存
  await api.settlementList({ page: 1, pageSize: 20 })
  await api.batchList({ page: 1, pageSize: 20 })
  assert(cacheStore.snapshot().some((c) => c.key.includes('/settlements')), '结算列表已入缓存')
  assert(cacheStore.snapshot().some((c) => c.key.includes('/batches')), '批次列表已入缓存')

  const settled1 = await api.createSettlement({ batchId: 'b-0003' })
  assert(settled1.amount === 132 * 128, `b-0003 金额 = 132 × 128 = 16896（实际 ${settled1.amount}）`)
  assert(settled1.grade === '二级' && settled1.unitPrice === 128, '默认取二级等级价 128')

  // 写操作成功后按契约标签自动失效（在任何后续详情请求重新填缓存之前断言）
  assert(!cacheStore.snapshot().some((c) => c.key.includes('/settlements')), '结算单创建后 settlement 缓存自动失效')
  assert(!cacheStore.snapshot().some((c) => c.key.includes('/batches')), '结算单创建后 batch 缓存也联动失效')

  const batchAfter = await api.batchDetail('b-0003')
  assert(batchAfter.status === 'settled' && batchAfter.settlementId === settled1.id, '批次状态联动为已结算并关联结算单')

  let dupErr: unknown = null
  try {
    await api.createSettlement({ batchId: 'b-0003' })
  } catch (e) {
    dupErr = e
  }
  assert(isApiError(dupErr) && (dupErr as any).code === 'ALREADY_SETTLED', '重复结算被拦截', (dupErr as Error)?.message)

  const settled2 = await api.createSettlement({ batchId: 'b-0004', unitPrice: 170 })
  assert(settled2.amount === Math.round(306 * 170 * 100) / 100, '自定义单价 170 → 金额 52020', settled2.amount)
  assert(settled2.review === true, '异常复核标记随结算单保留')

  console.log('\n=== 8. 角色权限：记账员不能出具结算单 ===')
  await loginAs('zhayou')
  let forbidErr: unknown = null
  try {
    await api.createSettlement({ batchId: 'b-0007' })
  } catch (e) {
    forbidErr = e
  }
  assert(isApiError(forbidErr) && forbidErr.status === 403 && (forbidErr as any).code === 'FORBIDDEN', '记账员调用结算接口 → 403', (forbidErr as Error)?.message)

  console.log('\n=== 9. 收果员批次登记 / 修改 / 等级价权限 ===')
  await loginAs('shouguo')
  const created = await api.createBatch({
    plotName: '冒烟测试地块',
    variety: '长林4号',
    harvestDate: '2026-12-06',
    fruitWeight: 1320.5,
    note: 'smoke',
  })
  assert(
    created.code.startsWith('PC-') && created.status === 'pending' && created.remainingWeight === 1320.5,
    '登记批次成功：单号 PC- 开头、状态待领果、剩余=总重',
    { code: created.code, status: created.status, remaining: created.remainingWeight },
  )
  const updated = await api.updateBatch(created.id, { fruitWeight: 1400 })
  assert(updated.fruitWeight === 1400 && updated.remainingWeight === 1400, '修改待领批次重量后剩余可领联动')

  let lockedErr: unknown = null
  try {
    // b-0002 在第 5 步已登记 300kg 领果 → 榨油中，基础信息应锁定
    await api.updateBatch('b-0002', { note: '尝试修改已领果批次' })
  } catch (e) {
    lockedErr = e
  }
  assert(isApiError(lockedErr) && lockedErr.status === 400 && (lockedErr as any).code === 'BATCH_LOCKED', '已开始领果的批次禁止修改基础信息', (lockedErr as Error)?.message)

  let priceForbidden: unknown = null
  try {
    await api.updateGradePrices({
      prices: [
        { grade: '一级', unitPrice: 170 },
        { grade: '二级', unitPrice: 130 },
        { grade: '三级', unitPrice: 90 },
      ],
    })
  } catch (e) {
    priceForbidden = e
  }
  assert(isApiError(priceForbidden) && priceForbidden.status === 403, '收果员调整等级价 → 403', (priceForbidden as Error)?.message)

  await loginAs('lishizhang')
  const priceRes = await api.updateGradePrices({
    prices: [
      { grade: '一级', unitPrice: 168 },
      { grade: '二级', unitPrice: 128 },
      { grade: '三级', unitPrice: 96 },
    ],
  })
  assert(priceRes.prices.length === 3 && priceRes.prices[0].unitPrice === 168, '理事长保存等级价成功')

  console.log('\n=== 10. 跨页签退出同步（storage 事件） ===')
  await loginAs('lishizhang')
  let remoteLogoutReason: string | null = null
  const off = authStore.onRemoteLogout((info) => {
    remoteLogoutReason = info.reason
  })
  const storageHandlers = (globalThis as any).__storageHandlers as Array<(e: any) => void>
  assert(Array.isArray(storageHandlers) && storageHandlers.length >= 2, '已注册 storage 监听（auth + cache）')
  const { localStorage } = globalThis as any
  localStorage.removeItem(AUTH_KEY)
  storageHandlers.forEach((h) => h({ key: AUTH_KEY, newValue: null }))
  await sleep(20)
  assert(authStore.getSession() === null, '模拟另一页签退出后，本页会话同步清除')
  assert(remoteLogoutReason === 'logout', '触发远程退出通知', remoteLogoutReason)
  off()

  console.log(`\n========================================`)
  console.log(`冒烟结果：\x1b[32m ${passed} 通过 \x1b[0m / \x1b[31m ${failed} 失败 \x1b[0m`)
  console.log(`监控事件总数：${monitor.getEvents().length}，Mock 累计调用：${mockServer.callCount}`)
  if (failed > 0) process.exitCode = 1
}
