/**
 * 类型化 API 客户端：每个方法的入参与返回类型均来自契约生成的
 * src/api/generated/contract-types.ts（npm run gen:types 自动生成）。
 * 页面只允许通过本对象访问接口，不直接拼 URL。
 */
import { request } from './http'
import type {
  BatchCreateRequest,
  BatchListQuery,
  BatchUpdateRequest,
  GradePriceUpdateRequest,
  LoginRequest,
  MockSettingsUpdateRequest,
  PickupCreateRequest,
  PressingCreateRequest,
  SettlementCreateRequest,
  SettlementListQuery,
} from './generated/contract-types'

export const api = {
  /** 登录 */
  login(body: LoginRequest) {
    return request('auth.login', { body, trigger: '登录页 · 提交账号密码' })
  },
  /** 退出登录 */
  logout() {
    return request('auth.logout', { trigger: '页头 · 退出登录' })
  },

  /** 等级价格 */
  gradePrices() {
    return request('gradePrice.list', { trigger: '等级价加载' })
  },
  updateGradePrices(body: GradePriceUpdateRequest) {
    return request('gradePrice.update', { body, trigger: '结算页 · 保存等级价' })
  },

  /** 批次 */
  batchList(query?: BatchListQuery) {
    return request('batch.list', { query, trigger: '批次登记页 · 列表查询' })
  },
  batchStats() {
    return request('batch.stats', { trigger: '批次登记页 · 统计卡片' })
  },
  batchDetail(id: string) {
    return request('batch.detail', { pathParams: { id }, trigger: '批次详情抽屉' })
  },
  createBatch(body: BatchCreateRequest) {
    return request('batch.create', { body, trigger: '批次登记弹窗 · 提交' })
  },
  updateBatch(id: string, body: BatchUpdateRequest) {
    return request('batch.update', { pathParams: { id }, body, trigger: '批次编辑弹窗 · 提交' })
  },
  pickupBatch(id: string, body: PickupCreateRequest) {
    return request('batch.pickup', { pathParams: { id }, body, trigger: '榨油工序 · 领果登记' })
  },
  registerPressing(id: string, body: PressingCreateRequest) {
    return request('batch.pressing', { pathParams: { id }, body, trigger: '榨油工序 · 出油登记' })
  },

  /** 结算单 */
  settlementList(query?: SettlementListQuery) {
    return request('settlement.list', { query, trigger: '结算单页 · 列表查询' })
  },
  settlementDetail(id: string) {
    return request('settlement.detail', { pathParams: { id }, trigger: '结算单详情' })
  },
  createSettlement(body: SettlementCreateRequest) {
    return request('settlement.create', { body, trigger: '结算单页 · 出具结算单' })
  },

  /** 演练 / 系统 */
  mockSettings() {
    return request('mock.settings.get', { trigger: '监控页 · 演练设置' })
  },
  updateMockSettings(body: MockSettingsUpdateRequest) {
    return request('mock.settings.update', { body, trigger: '监控页 · 调整刷新延迟' })
  },
  resetData() {
    return request('mock.reset', { trigger: '监控页 · 重置演示数据' })
  },
}

export type ApiClient = typeof api
