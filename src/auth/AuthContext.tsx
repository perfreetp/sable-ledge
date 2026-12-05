import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { useSyncExternalStore } from 'react'
import { App as AntdApp } from 'antd'
import { authStore } from '../api/auth-store'
import { api } from '../api/client'
import type { User } from '../api/generated/contract-types'

interface AuthContextValue {
  user: User | null
  login: (username: string, password: string) => Promise<User>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(authStore.subscribe, authStore.getSnapshot)
  const { message } = AntdApp.useApp()

  // 其他页签退出 / 刷新失败清会话 → 本页同步登出并提示
  useEffect(() => {
    return authStore.onRemoteLogout((info) => {
      message.warning(
        info.reason === 'refresh-failed'
          ? '登录令牌刷新失败，所有页签已同步退出登录'
          : '检测到同一账号在另一个页签退出登录，本页已同步登出',
        6,
      )
    })
  }, [message])

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      async login(username: string, password: string) {
        const res = await api.login({ username, password })
        authStore.setSession({ tokens: res.tokens, user: res.user })
        return res.user
      },
      async logout() {
        try {
          await api.logout()
        } catch {
          // 无论接口成败都清除本地会话
        }
        authStore.clearSession('logout')
      },
    }),
    [session],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用')
  return ctx
}
