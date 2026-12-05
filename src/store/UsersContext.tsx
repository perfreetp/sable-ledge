import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../api/client'
import { usePrefs } from './PrefsContext'
import type { User } from '../types'

interface UsersContextValue {
  users: User[]
  currentUser: User
  loading: boolean
  reload: () => void
}

const FALLBACK_ANALYST: User = {
  id: 'u-analyst', name: '林知夏', role: 'analyst', title: '质谱分析员 · 峰表校准', color: '#0e8a8f',
}
const FALLBACK_SUPERVISOR: User = {
  id: 'u-supervisor', name: '周砚舟', role: 'supervisor', title: '实验室主管 · 复核签字放行', color: '#6d5dfc',
}

const UsersContext = createContext<UsersContextValue | null>(null)

export function UsersProvider({ children }: { children: ReactNode }) {
  const { userId } = usePrefs()
  const [users, setUsers] = useState<User[]>([FALLBACK_ANALYST, FALLBACK_SUPERVISOR])
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let alive = true
    setLoading(true)
    api.users()
      .then((r) => { if (alive && r.users.length) setUsers(r.users) })
      .catch(() => { /* 用兜底用户 */ })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [tick])

  const currentUser = useMemo(
    () => users.find((u) => u.id === userId) ?? (userId === 'u-supervisor' ? FALLBACK_SUPERVISOR : FALLBACK_ANALYST),
    [users, userId],
  )

  const value = useMemo<UsersContextValue>(() => ({
    users, currentUser, loading, reload: () => setTick((t) => t + 1),
  }), [users, currentUser, loading])

  return <UsersContext.Provider value={value}>{children}</UsersContext.Provider>
}

export function useUsers() {
  const ctx = useContext(UsersContext)
  if (!ctx) throw new Error('useUsers must be used within UsersProvider')
  return ctx
}
