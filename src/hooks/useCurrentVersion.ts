import { useMemo } from 'react'
import { useCaseData } from '../store/CaseDataContext'
import { useWorkspace } from '../store/WorkspaceContext'
import { alignPeaks } from '../utils/align'
import type { AlignedRow, SpectrumVersion } from '../types'

/** 解析当前案件 + 当前级别 + 选中版本(缺省取最新版), 并计算对齐行 */
export function useCurrentVersion(): {
  detail: ReturnType<typeof useCaseData>['detail']
  loading: boolean
  error: string | null
  reload: () => void
  versions: SpectrumVersion[]
  version: SpectrumVersion | undefined
  rows: AlignedRow[]
} {
  const { detail, loading, error, reload } = useCaseData()
  const { level, selectedVersionId } = useWorkspace()

  const versions = useMemo(
    () => detail?.versions.filter((v) => v.level === level).sort((a, b) => b.versionNo - a.versionNo) ?? [],
    [detail, level],
  )
  const version = versions.find((v) => v.id === selectedVersionId) ?? versions[0]

  const rows = useMemo(() => {
    if (!version) return []
    const a = version.acquisitions.find((x) => x.side === 'A')?.peaks ?? []
    const b = version.acquisitions.find((x) => x.side === 'B')?.peaks ?? []
    return alignPeaks(a, b, 0.15)
  }, [version])

  return { detail, loading, error, reload, versions, version, rows }
}
