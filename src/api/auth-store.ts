/**
 * 认证会话存储（localStorage 持久化 + 跨页签同步）
 *
 * 会话键 ycoop.auth.v1 被所有页签共享：
 *  - 任一页签登录 / 刷新令牌 → 写入并通知本页 React
 *  - 任一页签退出 → 删除键；其他页签收到 storage 事件后同步登出
 *    （storage 事件只在“其他”页签触发，正好满足跨页签同步要求）
 */
import type { AuthTokens, User } from './generated/contract-types'

const AUTH_KEY = 'ycoop.auth.v1'

export interface AuthSession {
  tokens: AuthTokens
  user: User
}

type Listener = () => void

function readSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as AuthSession
    if (!parsed.tokens?.accessToken || !parsed.user) return null
    return parsed
  } catch {
    return null
  }
}

let session: AuthSession | null = typeof localStorage === 'undefined' ? null : readSession()
const listeners = new Set<Listener>()

/** 跨页签远程登出通知（AuthProvider 据此弹出提示） */
type RemoteLogoutListener = (info: { reason: 'logout' | 'refresh-failed' }) => void
const remoteLogoutListeners = new Set<RemoteLogoutListener>()

function emit() {
  listeners.forEach((fn) => fn())
}

export const authStore = {
  subscribe(fn: Listener): () => void {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
  getSnapshot(): AuthSession | null {
    return session
  },
  getSession(): AuthSession | null {
    return session
  },
  getAccessToken(): string | null {
    return session?.tokens.accessToken ?? null
  },
  getRefreshToken(): string | null {
    return session?.tokens.refreshToken ?? null
  },
  setSession(next: AuthSession) {
    session = next
    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(next))
    } catch {
      /* 隐私模式等场景下内存会话仍可用 */
    }
    emit()
  },
  /** 本页主动退出 / 刷新失败：清除并广播 */
  clearSession(reason: 'logout' | 'refresh-failed' = 'logout') {
    const had = !!session
    session = null
    try {
      localStorage.removeItem(AUTH_KEY)
    } catch {
      /* ignore */
    }
    emit()
    if (had) {
      remoteLogoutListeners.forEach((fn) => fn({ reason }))
    }
  },
  onRemoteLogout(fn: RemoteLogoutListener): () => void {
    remoteLogoutListeners.add(fn)
    return () => remoteLogoutListeners.delete(fn)
  },
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== AUTH_KEY) return
    if (e.newValue) {
      try {
        session = JSON.parse(e.newValue) as AuthSession
      } catch {
        session = null
      }
      emit()
    } else {
      // 其他页签退出登录（或刷新失败清除会话）
      const had = !!session
      session = null
      emit()
      if (had) {
        remoteLogoutListeners.forEach((fn) => fn({ reason: 'logout' }))
      }
    }
  })
}

export { AUTH_KEY }
