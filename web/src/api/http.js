import axios from 'axios'
import { ElMessage } from 'element-plus'

/**
 * 统一 HTTP 客户端
 * - baseURL=/api，由 Vite 代理到本地 SQLite 模拟接口（127.0.0.1:8797）
 * - 每个请求注入 X-User-Id 当前身份（身份切换后立即生效）
 * - 403（越权）等错误统一弹提示；业务层 catch 仅用于收尾 loading
 */

export const IDENTITY_STORAGE_KEY = 'eg_identity_id'
export const DEFAULT_IDENTITY_ID = 'u_cap_1'

export function getIdentityId() {
  try {
    return localStorage.getItem(IDENTITY_STORAGE_KEY) || DEFAULT_IDENTITY_ID
  } catch {
    return DEFAULT_IDENTITY_ID
  }
}

class ApiError extends Error {
  constructor(status, message, data) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

const http = axios.create({
  baseURL: '/api',
  timeout: 15000,
})

http.interceptors.request.use((config) => {
  config.headers = config.headers || {}
  config.headers['X-User-Id'] = getIdentityId()
  return config
})

http.interceptors.response.use(
  (response) => {
    const body = response.data
    // 后端统一信封 { code:0, data }
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 0) return body.data
      const msg = body.message || '请求失败'
      ElMessage.error(msg)
      return Promise.reject(new ApiError(body.code, msg, body))
    }
    return body
  },
  (error) => {
    const status = error.response?.status
    const data = error.response?.data
    const message = data?.message || error.message || '网络异常，请确认模拟接口服务已启动'
    if (status === 403) {
      // 越权访问：明确弹出后端返回的权限提示
      ElMessage.error({ message: `权限拦截（403）：${message}`, duration: 3600, showClose: true })
    } else if (status === 401) {
      ElMessage.error({ message: '身份缺失或无效（401），请在左下角切换当前身份', duration: 3200 })
    } else if (status >= 500) {
      ElMessage.error({ message: `服务异常（${status}）：${message}`, duration: 3200 })
    } else {
      ElMessage.error(message)
    }
    return Promise.reject(new ApiError(status || 0, message, data))
  },
)

export default http
export { ApiError }
