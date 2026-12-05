import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  DEFAULT_PREFS, PREFS_KEY, bindPrefsGetter, clampPageSize, loadPrefs, type Prefs,
} from '../api/client'
import type { BrandKey, ThemeMode, UserRole } from '../types'

interface PrefsContextValue extends Prefs {
  setThemeMode: (m: ThemeMode) => void
  setBrand: (b: BrandKey) => void
  setApiBase: (v: string) => void
  setPageSize: (n: number) => void
  setUserId: (id: string) => void
  setRole: (role: UserRole) => void
  resetPrefs: () => void
  patch: (p: Partial<Prefs>) => void
}

const PrefsContext = createContext<PrefsContextValue | null>(null)

function applyThemeAttrs(mode: ThemeMode, brand: BrandKey) {
  const root = document.documentElement
  root.setAttribute('data-theme', mode)
  root.setAttribute('data-brand', brand)
  root.style.colorScheme = mode
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', mode === 'dark' ? '#0b1220' : brand === 'indigo' ? '#5b5bd6' : '#0e8a8f')
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs())

  // 让 API 客户端每次请求都读到最新偏好(端点地址/条数立即生效)
  useEffect(() => {
    bindPrefsGetter(() => prefs)
  }, [prefs])

  // 主题属性同步(首屏已由 index.html 引导脚本设置, 这里处理切换)
  useEffect(() => {
    applyThemeAttrs(prefs.themeMode, prefs.brand)
  }, [prefs.themeMode, prefs.brand])

  const persist = useCallback((next: Prefs) => {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)) } catch { /* 隐私模式等 */ }
  }, [])

  const patch = useCallback((p: Partial<Prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...p }
      if (p.pageSize !== undefined) next.pageSize = clampPageSize(next.pageSize)
      persist(next)
      return next
    })
  }, [persist])

  const value = useMemo<PrefsContextValue>(() => ({
    ...prefs,
    patch,
    setThemeMode: (themeMode) => patch({ themeMode }),
    setBrand: (brand) => patch({ brand }),
    setApiBase: (apiBase) => patch({ apiBase: apiBase.trim() || DEFAULT_PREFS.apiBase }),
    setPageSize: (pageSize) => patch({ pageSize }),
    setUserId: (userId) => patch({ userId }),
    setRole: (role) => patch({ userId: role === 'supervisor' ? 'u-supervisor' : 'u-analyst' }),
    resetPrefs: () => {
      const next = { ...DEFAULT_PREFS }
      setPrefs(next)
      persist(next)
    },
  }), [prefs, patch, persist])

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export function usePrefs() {
  const ctx = useContext(PrefsContext)
  if (!ctx) throw new Error('usePrefs must be used within PrefsProvider')
  return ctx
}
