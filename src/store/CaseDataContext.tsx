import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, DATA_CHANGED_EVENT } from '../api/client'
import type { CaseDetail } from '../types'
import { useWorkspace } from './WorkspaceContext'

interface CaseDataContextValue {
  detail: CaseDetail | null
  loading: boolean
  error: string | null
  reload: () => void
  setDetail: (d: CaseDetail | null) => void
}

const CaseDataContext = createContext<CaseDataContextValue | null>(null)

export function CaseDataProvider({ children }: { children: ReactNode }) {
  const { caseId } = useWorkspace()
  const [detail, setDetail] = useState<CaseDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)

  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    api.caseDetail(caseId)
      .then((d) => { if (alive) setDetail(d) })
      .catch((e: Error) => { if (alive) { setError(e.message); setDetail(null) } })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [caseId, tick])

  // 写操作后全局刷新
  useEffect(() => {
    const handler = (e: Event) => {
      const cid = (e as CustomEvent<{ caseId?: string }>).detail?.caseId
      if (!cid || cid === caseId) reload()
    }
    window.addEventListener(DATA_CHANGED_EVENT, handler)
    return () => window.removeEventListener(DATA_CHANGED_EVENT, handler)
  }, [caseId, reload])

  const value = useMemo<CaseDataContextValue>(() => ({
    detail, loading, error, reload, setDetail,
  }), [detail, loading, error, reload])

  return <CaseDataContext.Provider value={value}>{children}</CaseDataContext.Provider>
}

export function useCaseData() {
  const ctx = useContext(CaseDataContext)
  if (!ctx) throw new Error('useCaseData must be used within CaseDataProvider')
  return ctx
}
