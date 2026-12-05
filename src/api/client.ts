import type {
  CaseDetail, CaseListResp, HealthResp, SpectraResp, User,
} from '../types'

/**
 * API 客户端: 服务地址来自偏好(端点配置页可改), 每次请求实时读取, 改完立即生效。
 * 默认直连 Node 模拟服务 3301; 也可填 /api 走 Vite 代理或同源托管。
 */

export const PREFS_KEY = 'msrw.prefs.v1'
export const DEFAULT_API_BASE = 'http://127.0.0.1:3301/api'
export const DEFAULT_PAGE_SIZE = 8

export interface Prefs {
  themeMode: 'light' | 'dark'
  brand: 'teal' | 'indigo'
  apiBase: string
  pageSize: number
  userId: string
}

export const DEFAULT_PREFS: Prefs = {
  themeMode: 'light',
  brand: 'teal',
  apiBase: DEFAULT_API_BASE,
  pageSize: DEFAULT_PAGE_SIZE,
  userId: 'u-analyst',
}

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const parsed = JSON.parse(raw) as Partial<Prefs>
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      themeMode: parsed.themeMode === 'dark' ? 'dark' : 'light',
      brand: parsed.brand === 'indigo' ? 'indigo' : 'teal',
      pageSize: clampPageSize(Number(parsed.pageSize) || DEFAULT_PAGE_SIZE),
      apiBase: typeof parsed.apiBase === 'string' && parsed.apiBase.trim() ? parsed.apiBase.trim() : DEFAULT_API_BASE,
      userId: typeof parsed.userId === 'string' && parsed.userId ? parsed.userId : DEFAULT_PREFS.userId,
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export function clampPageSize(n: number) {
  if (!Number.isFinite(n)) return DEFAULT_PAGE_SIZE
  return Math.min(50, Math.max(2, Math.round(n)))
}

let prefsGetter: () => Prefs = () => DEFAULT_PREFS
export function bindPrefsGetter(fn: () => Prefs) {
  prefsGetter = fn
}

export class ApiError extends Error {
  status: number
  data: unknown
  constructor(message: string, status: number, data?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

function resolveUrl(path: string): string {
  const base = (prefsGetter().apiBase || DEFAULT_API_BASE).replace(/\/+$/, '')
  if (/^https?:\/\//i.test(path) || path.startsWith('/')) {
    // path 以 / 开头时拼到 base(含 /api) 之后
    if (path.startsWith('/')) return `${base}${path}`
    return path
  }
  return `${base}/${path}`
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = resolveUrl(path)
  let res: Response
  try {
    res = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    })
  } catch (e) {
    throw new ApiError(
      `无法连接模拟服务（${url}）。请在「主题与端点配置」中检查服务地址，或启动 Node 服务 (npm run server)。`,
      0,
      { cause: String(e) },
    )
  }
  const text = await res.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const msg = (data as { error?: string })?.error || `请求失败 (HTTP ${res.status})`
    throw new ApiError(msg, res.status, data)
  }
  return data as T
}

export interface CreateCasePayload {
  code?: string
  sampleName: string
  analyte: string
  matrix?: string
  instrument?: string
  actorId: string
  level: 'MS1' | 'MS2'
  note?: string
  mock?: boolean
  A?: SidePayload | null
  B?: SidePayload | null
}

export interface SidePayload {
  points?: [number, number][]
  peaks?: Array<Record<string, unknown>>
}

export const api = {
  health: () => request<HealthResp>('/health'),
  users: () => request<{ users: User[] }>('/users'),
  cases: (params: { status?: string; q?: string; limit?: number } = {}) => {
    const qs = new URLSearchParams()
    if (params.status) qs.set('status', params.status)
    if (params.q) qs.set('q', params.q)
    if (params.limit) qs.set('limit', String(params.limit))
    const q = qs.toString()
    return request<CaseListResp>(`/cases${q ? `?${q}` : ''}`)
  },
  caseDetail: (id: string) => request<CaseDetail>(`/cases/${encodeURIComponent(id)}`),
  spectra: (params: { limit?: number; offset?: number; caseId?: string } = {}) => {
    const qs = new URLSearchParams()
    if (params.limit) qs.set('limit', String(params.limit))
    if (params.offset) qs.set('offset', String(params.offset))
    if (params.caseId) qs.set('caseId', params.caseId)
    const q = qs.toString()
    return request<SpectraResp>(`/spectra${q ? `?${q}` : ''}`)
  },
  createCase: (payload: CreateCasePayload) =>
    request<CaseDetail>('/cases', { method: 'POST', body: JSON.stringify(payload) }),
  newVersion: (caseId: string, payload: {
    level: 'MS1' | 'MS2'; note?: string; actorId: string; mock?: boolean
    A?: SidePayload | null; B?: SidePayload | null
  }) => request<CaseDetail>(`/cases/${encodeURIComponent(caseId)}/versions`, {
    method: 'POST', body: JSON.stringify(payload),
  }),
  updatePeak: (peakId: string, patch: Record<string, unknown>, actorId: string) =>
    request<import('../types').Peak>(`/peaks/${encodeURIComponent(peakId)}`, {
      method: 'PUT', body: JSON.stringify({ ...patch, actorId }),
    }),
  submit: (caseId: string, actorId: string, note?: string) =>
    request<CaseDetail>(`/cases/${encodeURIComponent(caseId)}/submit`, {
      method: 'POST', body: JSON.stringify({ actorId, note }),
    }),
  review: (caseId: string, payload: {
    actorId: string; decision: 'approve' | 'reject'; comment?: string
    signature?: string; level?: 'MS1' | 'MS2'; versionId?: string
  }) => request<CaseDetail>(`/cases/${encodeURIComponent(caseId)}/review`, {
    method: 'POST', body: JSON.stringify(payload),
  }),
  reset: () => request<{ ok: boolean; versions: number }>('/admin/reset', { method: 'POST' }),
}

/** 数据变更事件: 任何写操作后派发, 各页面监听后重新拉取 */
export const DATA_CHANGED_EVENT = 'msrw:data-changed'
export function emitDataChanged(caseId?: string) {
  window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail: { caseId } }))
}
export const CASES_CHANGED_EVENT = 'msrw:cases-changed'
export function emitCasesChanged() {
  window.dispatchEvent(new CustomEvent(CASES_CHANGED_EVENT))
}
