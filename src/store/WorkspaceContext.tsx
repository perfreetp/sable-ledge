import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Level } from '../types'

/**
 * 跨页面工作台联动状态: 当前复核单 / 谱图级别 / 版本 / 对齐行选中 / 归一开关。
 * 谱图审阅页与峰表比对页共享同一份 selectedRowKey,
 * 保证"选中行 -> 两侧峰位同步加亮"以及跨页联动。
 */
interface WorkspaceContextValue {
  caseId: string
  level: Level
  selectedVersionId: string | null
  selectedRowKey: string | null
  normalize: boolean
  setCaseId: (id: string) => void
  selectCase: (id: string) => void
  setLevel: (l: Level) => void
  selectVersion: (versionId: string | null) => void
  setSelectedRowKey: (key: string | null) => void
  toggleNormalize: (v?: boolean) => void
  /** 跳到某个退回意见所挂的版本 */
  focusVersion: (level: Level, versionId: string) => void
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null)

export const DEFAULT_CASE_ID = 'case-amy-02'

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [caseId, setCaseIdState] = useState(DEFAULT_CASE_ID)
  const [level, setLevelState] = useState<Level>('MS1')
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null)
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null)
  const [normalize, setNormalize] = useState(true)

  const selectCase = useCallback((id: string) => {
    setCaseIdState(id)
    setSelectedVersionId(null)
    setSelectedRowKey(null)
  }, [])

  const setCaseId = useCallback((id: string) => selectCase(id), [selectCase])

  const setLevel = useCallback((l: Level) => {
    setLevelState(l)
    setSelectedVersionId(null)
    setSelectedRowKey(null)
  }, [])

  const selectVersion = useCallback((versionId: string | null) => {
    setSelectedVersionId(versionId)
    setSelectedRowKey(null)
  }, [])

  const focusVersion = useCallback((l: Level, versionId: string) => {
    setLevelState(l)
    setSelectedVersionId(versionId)
    setSelectedRowKey(null)
  }, [])

  const toggleNormalize = useCallback((v?: boolean) => {
    setNormalize((prev) => (typeof v === 'boolean' ? v : !prev))
  }, [])

  const value = useMemo<WorkspaceContextValue>(() => ({
    caseId, level, selectedVersionId, selectedRowKey, normalize,
    setCaseId, selectCase, setLevel, selectVersion, setSelectedRowKey,
    toggleNormalize, focusVersion,
  }), [caseId, level, selectedVersionId, selectedRowKey, normalize, setCaseId, selectCase, setLevel, selectVersion, focusVersion, toggleNormalize])

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace must be used within WorkspaceProvider')
  return ctx
}
