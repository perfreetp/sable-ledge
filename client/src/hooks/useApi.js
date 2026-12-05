import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 统一数据请求 hook:封装加载态/错误态/重试。
 * 刷新失败时保留已加载的数据(error 与 data 同时存在),配合全局断网条提示重试。
 * deps 变化或外部 refreshKey(护士提交后的 dataVersion)变化时自动重新请求。
 */
export function useApi(fetcher, deps = [], { enabled = true } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const seqRef = useRef(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const run = useCallback(async (isBackground = false) => {
    const seq = ++seqRef.current;
    if (!isBackground) setLoading(true);
    setError(null);
    try {
      const result = await fetcherRef.current();
      if (seq === seqRef.current) {
        setData(result);
        setLoading(false);
      }
    } catch (err) {
      if (seq === seqRef.current) {
        setError(err);
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!enabled) { setLoading(false); return; }
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  const retry = useCallback(() => run(false), [run]);
  const refresh = useCallback(() => run(true), [run]);

  return { data, loading, error, retry, refresh, setData };
}

/**
 * 无限分页列表:累积已加载页,IntersectionObserver 触底加载下一页。
 * fetcher 通过 ref 持有,reload 只由 deps 显式驱动,避免函数引用变化导致的重渲染风暴。
 * 返回 sentinelRef 挂到列表底部哨兵元素上。
 */
export function useInfiniteList(fetchPage, { pageSize = 15, deps = [] } = {}) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);
  const [hasMore, setHasMore] = useState(true);
  const sentinelRef = useRef(null);
  const pageRef = useRef(0);
  const resetRef = useRef(0);
  const fetcherRef = useRef(fetchPage);
  fetcherRef.current = fetchPage;
  const loadingMoreRef = useRef(false);
  const hasMoreRef = useRef(true);
  const errorRef = useRef(null);

  const loadFirst = useCallback(async () => {
    resetRef.current += 1;
    const token = resetRef.current;
    pageRef.current = 1;
    errorRef.current = null;
    setLoading(true); setError(null);
    try {
      const r = await fetcherRef.current(1, pageSize);
      if (token !== resetRef.current) return;
      setItems(r.list); setTotal(r.total);
      hasMoreRef.current = r.hasMore;
      setHasMore(r.hasMore); setLoading(false);
    } catch (err) {
      if (token !== resetRef.current) return;
      errorRef.current = err;
      setError(err); setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageSize]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreRef.current || errorRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const next = pageRef.current + 1;
      const r = await fetcherRef.current(next, pageSize);
      pageRef.current = next;
      setItems((prev) => [...prev, ...r.list]);
      setTotal(r.total);
      hasMoreRef.current = r.hasMore;
      setHasMore(r.hasMore);
    } catch (err) {
      errorRef.current = err;
      setError(err); // 已加载的 items 保留,页面展示重试条
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [pageSize]);

  // 仅由显式 deps 驱动重新加载首页
  useEffect(() => { loadFirst(); }, [loadFirst, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps

  // 哨兵可见时加载下一页:root 必须是最近的滚动容器,不能用默认视口,
  // 否则容器内部滚到底时哨兵相对视口仍不可见,分页永不触发
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return undefined;
    const root = el.closest('.vlist') || null;
    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) loadMore();
    }, { root, rootMargin: '160px' });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loadMore, items.length]);

  return {
    items, total, loading, loadingMore, error, hasMore,
    sentinelRef, retry: loadFirst, reload: loadFirst,
  };
}
