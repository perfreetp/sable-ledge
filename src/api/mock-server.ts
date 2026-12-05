/**
 * 本地 Mock 后端：按 contract/api-contract.json 中声明的端点路由，
 * 实现登录 / 刷新 / 批次 / 领果 / 出油 / 结算 / 价格 / 演练设置等全部业务，
 * 数据持久化在 localStorage（src/api/db.ts）。
 *
 * 请求管线（http.ts）把调用送到这里；替换为真实 fetch 传输时，
 * 只要后端实现同一契约，上层代码与监控/缓存/排队逻辑无需改动。
 */
import { API_CONTRACT } from './generated/contract-types'
import type {
  Batch,
  BatchStatus,
  EndpointId,
  GradePrice,
  OilGrade,
  Settlement,
} from './generated/contract-types'
import { businessCode, loadDB, resetDB, saveDB, uid, type DB, type StoredUser } from './db'
import { mintToken, verifyToken } from './token-codec'
import { round2, round4 } from '../utils/format'

export interface MockRequest {
  method: string
  /** 已替换路径参数的真实路径，如 /batches/b-0001/pickups */
  path: string
  query?: Record<string, unknown>
  body?: unknown
  token?: string | null
}

export interface MockResponse<T = unknown> {
  status: number
  code?: string
  message?: string
  data?: T
  details?: unknown
}

export class MockHttpError extends Error {
  status: number
  code: string
  details?: unknown
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'MockHttpError'
    this.status = status
    this.code = code
    this.details = details
  }
}

interface HandlerCtx {
  db: DB
  body: Record<string, any>
  query: Record<string, any>
  params: Record<string, string>
  user: StoredUser | null
}

type Handler = (ctx: HandlerCtx) => unknown | Promise<unknown>

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
const rand = (min: number, max: number) => min + Math.random() * (max - min)

const ROLE_LABEL: Record<string, string> = {
  collector: '收果员',
  mill: '榨油坊记账员',
  chairman: '理事长',
}

/* ---------------- 路由匹配（由契约路径编译） ---------------- */

interface CompiledRoute {
  regex: RegExp
  paramNames: string[]
}
const routeCache = new Map<string, CompiledRoute>()

function compilePattern(pattern: string): CompiledRoute {
  const cached = routeCache.get(pattern)
  if (cached) return cached
  const paramNames: string[] = []
  const source = pattern
    .split('/')
    .map((seg) => {
      if (seg.startsWith(':')) {
        paramNames.push(seg.slice(1))
        return '([^/]+)'
      }
      return seg.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('/')
  const route = { regex: new RegExp(`^${source}$`), paramNames }
  routeCache.set(pattern, route)
  return route
}

interface MatchedRoute {
  endpoint: (typeof API_CONTRACT.endpoints)[number]
  params: Record<string, string>
}

function matchRoute(method: string, pathname: string): MatchedRoute | null {
  for (const endpoint of API_CONTRACT.endpoints) {
    if (endpoint.method !== method) continue
    const { regex, paramNames } = compilePattern(endpoint.path)
    const m = pathname.match(regex)
    if (m) {
      const params: Record<string, string> = {}
      paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(m[i + 1] ?? '')
      })
      return { endpoint, params }
    }
  }
  return null
}

/* ---------------- 业务校验辅助 ---------------- */

function requirePositiveNumber(value: unknown, field: string): number {
  const n = typeof value === 'string' ? Number(value) : (value as number)
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) {
    throw new MockHttpError(400, 'VALIDATION_ERROR', `${field}必须是大于 0 的数字`)
  }
  return n
}

const OIL_GRADES: OilGrade[] = ['一级', '二级', '三级']
const BATCH_STATUSES: BatchStatus[] = ['pending', 'pressing', 'settled']

function publicUser(u: StoredUser) {
  return { id: u.id, username: u.username, name: u.name, role: u.role, roleLabel: u.roleLabel }
}

function computeReview(yieldRate: number): boolean {
  const { oilYieldMin, oilYieldMax } = API_CONTRACT.constants
  return yieldRate < oilYieldMin || yieldRate > oilYieldMax
}

/* ---------------- 处理器 ---------------- */

const handlers: Record<EndpointId, Handler> = {
  'auth.login': ({ db, body }) => {
    const username = String(body.username ?? '').trim()
    const password = String(body.password ?? '')
    if (!username || !password) {
      throw new MockHttpError(400, 'VALIDATION_ERROR', '请输入账号和密码')
    }
    const user = db.users.find((u) => u.username === username)
    if (!user || user.password !== password) {
      throw new MockHttpError(401, 'BAD_CREDENTIALS', '账号或密码错误，请使用演示账号登录')
    }
    return {
      tokens: {
        accessToken: mintToken(user, 'access'),
        refreshToken: mintToken(user, 'refresh'),
        expiresIn: Math.round(API_CONTRACT.constants.accessTokenTtlMs / 1000),
      },
      user: publicUser(user),
    }
  },

  'auth.refresh': async ({ db, body }) => {
    // 刷新延迟可在监控页演练设置中调整，让“排队等刷新”肉眼可见
    await delay(db.settings.refreshDelayMs)
    const result = verifyToken(String(body.refreshToken ?? ''))
    if (!result.ok) {
      throw new MockHttpError(
        401,
        'REFRESH_EXPIRED',
        result.code === 'TOKEN_EXPIRED' ? '刷新令牌已过期，请重新登录' : '刷新令牌无效，请重新登录',
      )
    }
    if (result.claims.typ !== 'refresh') {
      throw new MockHttpError(401, 'REFRESH_INVALID', '令牌类型错误，请重新登录')
    }
    const user = db.users.find((u) => u.id === result.claims.sub)
    if (!user) throw new MockHttpError(401, 'REFRESH_EXPIRED', '用户不存在，请重新登录')
    return {
      tokens: {
        accessToken: mintToken(user, 'access'),
        refreshToken: mintToken(user, 'refresh'),
        expiresIn: Math.round(API_CONTRACT.constants.accessTokenTtlMs / 1000),
      },
      user: publicUser(user),
    }
  },

  'auth.logout': () => ({}),

  'gradePrice.list': ({ db }) => ({ prices: db.gradePrices }),

  'gradePrice.update': ({ db, body }) => {
    const prices = body.prices
    if (!Array.isArray(prices) || prices.length !== 3) {
      throw new MockHttpError(400, 'VALIDATION_ERROR', '需要提供三个油品等级的价格')
    }
    const next: GradePrice[] = []
    for (const grade of OIL_GRADES) {
      const item = prices.find((p) => p?.grade === grade)
      const unitPrice = requirePositiveNumber(item?.unitPrice, `「${grade}」等级价`)
      next.push({ grade, unitPrice: round2(unitPrice) })
    }
    db.gradePrices = next
    saveDB(db)
    return { prices: db.gradePrices }
  },

  'batch.list': ({ db, query }) => {
    const page = Math.max(1, Number(query.page ?? 1) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20) || 20))
    let list = [...db.batches]
    if (query.status && BATCH_STATUSES.includes(query.status as BatchStatus)) {
      list = list.filter((b) => b.status === query.status)
    }
    if (query.plotName) {
      list = list.filter((b) => b.plotName.includes(String(query.plotName)))
    }
    const keyword = String(query.keyword ?? '').trim().toLowerCase()
    if (keyword) {
      list = list.filter((b) =>
        [b.code, b.plotName, b.variety, b.collectorName, b.note ?? '']
          .join(' ')
          .toLowerCase()
          .includes(keyword),
      )
    }
    list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    const total = list.length
    const paged = list.slice((page - 1) * pageSize, page * pageSize)
    return { list: paged, total, page, pageSize }
  },

  'batch.stats': ({ db }) => {
    const batches = db.batches
    return {
      batchTotal: batches.length,
      pendingCount: batches.filter((b) => b.status === 'pending').length,
      pressingCount: batches.filter((b) => b.status === 'pressing').length,
      settledCount: batches.filter((b) => b.status === 'settled').length,
      fruitTotal: round2(batches.reduce((s, b) => s + b.fruitWeight, 0)),
      pickedTotal: round2(batches.reduce((s, b) => s + b.pickedWeight, 0)),
      oilTotal: round2(batches.reduce((s, b) => s + (b.pressing?.oilOutput ?? 0), 0)),
      amountTotal: round2(db.settlements.reduce((s, x) => s + x.amount, 0)),
    }
  },

  'batch.detail': ({ db, params }) => {
    const batch = db.batches.find((b) => b.id === params.id)
    if (!batch) throw new MockHttpError(404, 'BATCH_NOT_FOUND', `批次 ${params.id} 不存在`)
    return batch
  },

  'batch.create': ({ db, body, user }) => {
    if (!user) throw new MockHttpError(401, 'UNAUTHORIZED', '请先登录')
    const plotName = String(body.plotName ?? '').trim()
    const variety = String(body.variety ?? '').trim()
    const harvestDate = String(body.harvestDate ?? '').trim()
    if (!plotName) throw new MockHttpError(400, 'VALIDATION_ERROR', '请填写地块名称')
    if (!variety) throw new MockHttpError(400, 'VALIDATION_ERROR', '请选择或填写油茶品种')
    if (!harvestDate || Number.isNaN(new Date(harvestDate).getTime())) {
      throw new MockHttpError(400, 'VALIDATION_ERROR', '请选择采收日期')
    }
    const fruitWeight = requirePositiveNumber(body.fruitWeight, '鲜果重量')

    db.seq.batch += 1
    const now = new Date().toISOString()
    const batch: Batch = {
      id: uid('b'),
      code: businessCode('PC', db.seq.batch),
      plotName,
      variety,
      harvestDate,
      fruitWeight: round2(fruitWeight),
      pickedWeight: 0,
      remainingWeight: round2(fruitWeight),
      status: 'pending',
      collectorId: user.id,
      collectorName: user.name,
      note: String(body.note ?? '').trim(),
      pickups: [],
      pressing: null,
      createdAt: now,
      updatedAt: now,
    }
    db.batches.unshift(batch)
    saveDB(db)
    return batch
  },

  'batch.update': ({ db, params, body }) => {
    const batch = db.batches.find((b) => b.id === params.id)
    if (!batch) throw new MockHttpError(404, 'BATCH_NOT_FOUND', '批次不存在')
    if (batch.status !== 'pending') {
      throw new MockHttpError(400, 'BATCH_LOCKED', '批次已开始领果或已结算，基础信息不可修改')
    }
    if (body.plotName !== undefined) {
      const plotName = String(body.plotName).trim()
      if (!plotName) throw new MockHttpError(400, 'VALIDATION_ERROR', '地块名称不能为空')
      batch.plotName = plotName
    }
    if (body.variety !== undefined) {
      const variety = String(body.variety).trim()
      if (!variety) throw new MockHttpError(400, 'VALIDATION_ERROR', '品种不能为空')
      batch.variety = variety
    }
    if (body.harvestDate !== undefined) {
      if (Number.isNaN(new Date(String(body.harvestDate)).getTime())) {
        throw new MockHttpError(400, 'VALIDATION_ERROR', '采收日期无效')
      }
      batch.harvestDate = String(body.harvestDate)
    }
    if (body.fruitWeight !== undefined) {
      const fruitWeight = requirePositiveNumber(body.fruitWeight, '鲜果重量')
      batch.fruitWeight = round2(fruitWeight)
      batch.remainingWeight = round2(batch.fruitWeight - batch.pickedWeight)
    }
    if (body.note !== undefined) batch.note = String(body.note ?? '').trim()
    batch.updatedAt = new Date().toISOString()
    saveDB(db)
    return batch
  },

  'batch.pickup': ({ db, params, body, user }) => {
    if (!user) throw new MockHttpError(401, 'UNAUTHORIZED', '请先登录')
    const batch = db.batches.find((b) => b.id === params.id)
    if (!batch) throw new MockHttpError(404, 'BATCH_NOT_FOUND', '批次不存在')
    if (batch.status === 'settled') {
      throw new MockHttpError(400, 'BATCH_SETTLED', `批次 ${batch.code} 已结算，不能再领果`)
    }
    const quantity = requirePositiveNumber(body.quantity, '领果数量')
    const remaining = round2(batch.fruitWeight - batch.pickedWeight)
    if (quantity > remaining + 1e-6) {
      // 核心拦截：超出批次重量 / 剩余可领量
      throw new MockHttpError(
        400,
        'QUANTITY_EXCEEDED',
        `领果数量 ${round2(quantity)}kg 超出剩余可领量 ${remaining}kg（批次总重 ${batch.fruitWeight}kg，已领 ${batch.pickedWeight}kg）`,
        {
          requested: round2(quantity),
          remaining,
          fruitWeight: batch.fruitWeight,
          pickedWeight: batch.pickedWeight,
        },
      )
    }
    db.seq.pickup += 1
    batch.pickups.push({
      id: uid('pk'),
      quantity: round2(quantity),
      operatorName: user.name,
      at: new Date().toISOString(),
      note: String(body.note ?? '').trim() || undefined,
    })
    batch.pickedWeight = round2(batch.pickedWeight + quantity)
    batch.remainingWeight = round2(batch.fruitWeight - batch.pickedWeight)
    if (batch.status === 'pending') batch.status = 'pressing'
    batch.updatedAt = new Date().toISOString()
    saveDB(db)
    return batch
  },

  'batch.pressing': ({ db, params, body, user }) => {
    if (!user) throw new MockHttpError(401, 'UNAUTHORIZED', '请先登录')
    const batch = db.batches.find((b) => b.id === params.id)
    if (!batch) throw new MockHttpError(404, 'BATCH_NOT_FOUND', '批次不存在')
    if (batch.status === 'settled') {
      throw new MockHttpError(400, 'BATCH_SETTLED', `批次 ${batch.code} 已结算，出油记录不可修改`)
    }
    if (batch.pickedWeight <= 0) {
      throw new MockHttpError(400, 'NO_FRUIT_PICKED', '该批次还没有领果记录，请先登记领果再登记出油')
    }
    const oilOutput = requirePositiveNumber(body.oilOutput, '出油量')
    const grade = String(body.grade ?? '') as OilGrade
    if (!OIL_GRADES.includes(grade)) {
      throw new MockHttpError(400, 'VALIDATION_ERROR', '油品等级必须为 一级 / 二级 / 三级')
    }
    // 出油率 = 出油量 / 累计领果（投料鲜果）重量
    const yieldRate = round4(oilOutput / batch.pickedWeight)
    const review = computeReview(yieldRate)
    batch.pressing = {
      oilOutput: round2(oilOutput),
      yieldRate,
      grade,
      review,
      operatorName: user.name,
      at: new Date().toISOString(),
      note: String(body.note ?? '').trim() || undefined,
    }
    if (batch.status === 'pending') batch.status = 'pressing'
    batch.updatedAt = new Date().toISOString()
    saveDB(db)
    return batch
  },

  'settlement.list': ({ db, query }) => {
    const page = Math.max(1, Number(query.page ?? 1) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 20) || 20))
    let list = [...db.settlements]
    if (query.grade && OIL_GRADES.includes(query.grade as OilGrade)) {
      list = list.filter((s) => s.grade === query.grade)
    }
    const keyword = String(query.keyword ?? '').trim().toLowerCase()
    if (keyword) {
      list = list.filter((s) =>
        [s.code, s.batchCode, s.plotName, s.collectorName, s.chairmanName]
          .join(' ')
          .toLowerCase()
          .includes(keyword),
      )
    }
    list.sort((a, b) => (a.settledAt < b.settledAt ? 1 : -1))
    const total = list.length
    return { list: list.slice((page - 1) * pageSize, page * pageSize), total, page, pageSize }
  },

  'settlement.detail': ({ db, params }) => {
    const s = db.settlements.find((x) => x.id === params.id)
    if (!s) throw new MockHttpError(404, 'SETTLEMENT_NOT_FOUND', '结算单不存在')
    return s
  },

  'settlement.create': ({ db, body, user }) => {
    if (!user) throw new MockHttpError(401, 'UNAUTHORIZED', '请先登录')
    const batchId = String(body.batchId ?? '')
    const batch = db.batches.find((b) => b.id === batchId)
    if (!batch) throw new MockHttpError(404, 'BATCH_NOT_FOUND', '批次不存在')
    if (!batch.pressing) {
      throw new MockHttpError(400, 'NO_PRESSING', `批次 ${batch.code} 尚未登记出油率与等级，不能结算`)
    }
    if (batch.status === 'settled' || batch.settlementId) {
      throw new MockHttpError(400, 'ALREADY_SETTLED', `批次 ${batch.code} 已出具结算单，不能重复结算`)
    }
    const gradePrice = db.gradePrices.find((p) => p.grade === batch.pressing!.grade)
    const unitPrice =
      body.unitPrice === undefined || body.unitPrice === null || body.unitPrice === ''
        ? gradePrice?.unitPrice
        : requirePositiveNumber(body.unitPrice, '结算单价')
    if (!unitPrice) throw new MockHttpError(400, 'PRICE_MISSING', `未配置「${batch.pressing.grade}」等级价，请先在等级价格设置中维护`)

    db.seq.settlement += 1
    const amount = round2(batch.pressing.oilOutput * unitPrice)
    const settlement: Settlement = {
      id: uid('s'),
      code: businessCode('JS', db.seq.settlement),
      batchId: batch.id,
      batchCode: batch.code,
      plotName: batch.plotName,
      variety: batch.variety,
      collectorName: batch.collectorName,
      harvestDate: batch.harvestDate,
      fruitWeight: batch.fruitWeight,
      pickedWeight: batch.pickedWeight,
      oilOutput: batch.pressing.oilOutput,
      yieldRate: batch.pressing.yieldRate,
      grade: batch.pressing.grade,
      review: batch.pressing.review,
      unitPrice: round2(unitPrice),
      amount,
      chairmanName: user.name,
      settledAt: new Date().toISOString(),
      note: batch.pressing.review ? '该批次出油率超出合理区间，已经理事长复核后结算' : '',
    }
    db.settlements.unshift(settlement)
    batch.status = 'settled'
    batch.settlementId = settlement.id
    batch.updatedAt = settlement.settledAt
    saveDB(db)
    return settlement
  },

  'mock.settings.get': ({ db }) => ({ refreshDelayMs: db.settings.refreshDelayMs }),

  'mock.settings.update': ({ db, body }) => {
    const refreshDelayMs = Number(body.refreshDelayMs)
    if (!Number.isFinite(refreshDelayMs) || refreshDelayMs < 0 || refreshDelayMs > 10000) {
      throw new MockHttpError(400, 'VALIDATION_ERROR', '刷新延迟需在 0–10000ms 之间')
    }
    db.settings.refreshDelayMs = Math.round(refreshDelayMs)
    saveDB(db)
    return { refreshDelayMs: db.settings.refreshDelayMs }
  },

  'mock.reset': () => {
    const db = resetDB()
    return {
      ok: true,
      batches: db.batches.length,
      settlements: db.settlements.length,
      users: db.users.length,
    }
  },
}

/* ---------------- 入口 ---------------- */

let totalCalls = 0

export const mockServer = {
  get callCount() {
    return totalCalls
  },

  async handle(req: MockRequest): Promise<MockResponse> {
    totalCalls += 1
    const db = loadDB()
    await delay(rand(db.settings.latencyMinMs, db.settings.latencyMaxMs))

    const pathname = req.path.split('?')[0]
    const route = matchRoute(req.method.toUpperCase(), pathname)
    if (!route) {
      return {
        status: 404,
        code: 'NOT_FOUND',
        message: `Mock 未匹配到契约路由：${req.method} ${pathname}`,
      }
    }
    const { endpoint, params } = route

    let user: StoredUser | null = null
    if (endpoint.auth !== false) {
      const verification = verifyToken(req.token)
      if (!verification.ok) {
        return {
          status: 401,
          code: verification.code,
          message:
            verification.code === 'TOKEN_EXPIRED'
              ? '访问令牌已过期，正在刷新'
              : '登录状态无效，请重新登录',
        }
      }
      if (verification.claims.typ !== 'access') {
        return { status: 401, code: 'TOKEN_INVALID', message: '令牌类型错误' }
      }
      user = db.users.find((u) => u.id === verification.claims.sub) ?? null
      if (!user) {
        return { status: 401, code: 'TOKEN_INVALID', message: '账号不存在，请重新登录' }
      }
      if (endpoint.roles && endpoint.roles.length > 0 && !endpoint.roles.includes(user.role)) {
        return {
          status: 403,
          code: 'FORBIDDEN',
          message: `当前账号角色「${user.roleLabel}」无权执行「${endpoint.name}」，该操作需要：${endpoint.roles
            .map((r) => ROLE_LABEL[r] ?? r)
            .join('、')}`,
        }
      }
    }

    const ctx: HandlerCtx = {
      db,
      body: (req.body ?? {}) as Record<string, any>,
      query: (req.query ?? {}) as Record<string, any>,
      params,
      user,
    }

    try {
      const data = await handlers[endpoint.id](ctx)
      return { status: 200, data }
    } catch (err) {
      if (err instanceof MockHttpError) {
        return { status: err.status, code: err.code, message: err.message, details: err.details }
      }
      // 未预期错误：返回 500，便于监控页暴露问题
      return {
        status: 500,
        code: 'INTERNAL_ERROR',
        message: err instanceof Error ? err.message : 'Mock 服务器内部错误',
      }
    }
  },
}
