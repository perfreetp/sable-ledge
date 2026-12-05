import { useCallback, useEffect, useState } from 'react'

/**
 * 页面数据加载 Hook：
 * - deps 变化或调用 reload() 时重新请求（请求层自带缓存 / 合并 / 监控）
 * - 卸载后不 setState
 */
export function useApi<T>(
  fetcher: () => Promise<T>,
  deps: unknown[],
  options?: { enabled?: boolean },
) {
  const [data, setData] = useState<T | undefined>(undefined)
  const [loading, setLoading] = useState<boolean>(options?.enabled === false ? false : true)
  const [error, setError] = useState<unknown>(null)
  const [tick, setTick] = useState(0)

  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (options?.enabled === false) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    fetcher()
      .then((result) => {
        if (!cancelled) {
          setData(result)
          setLoading(false)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err)
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  return { data, loading, error, reload, setData }
}
