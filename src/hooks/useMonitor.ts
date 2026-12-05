import { useSyncExternalStore } from 'react'
import { monitor } from '../api/monitor'
import { cacheStore } from '../api/cache'

/** 订阅请求监控事件流（每次管线状态变化都触发重渲染） */
export function useMonitorEvents() {
  return useSyncExternalStore(monitor.subscribe, monitor.getEvents)
}

/** 订阅缓存条目快照（引用稳定，仅在缓存变化时更换） */
export function useCacheEntries() {
  return useSyncExternalStore(cacheStore.subscribe, cacheStore.snapshot)
}
