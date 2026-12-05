import { useEffect, useRef, useState } from 'react';

/**
 * 窗口化列表:DOM 中只保留可视区域 ± overscan 的行,上百条记录也只渲染十几个节点。
 * 固定行高 rowHeight;header 为可选的吸顶表头。
 * sentinel 由调用方传入(无限分页哨兵),渲染在总高度容器底部。
 */
export default function VirtualList({
  items,
  rowHeight = 68,
  height = 560,
  overscan = 6,
  renderRow,
  header = null,
  sentinel = null,
  rowKey = (item, i) => item.id ?? i,
}) {
  const scrollRef = useRef(null);
  const [scrollTop, setScrollTop] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setScrollTop(el.scrollTop));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);

  const viewportH = height;
  const totalH = items.length * rowHeight;
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const visibleCount = Math.ceil(viewportH / rowHeight) + overscan * 2;
  const end = Math.min(items.length, start + visibleCount);
  const visibleItems = items.slice(start, end);

  return (
    <div className="vlist" ref={scrollRef} style={{ height }}>
      {header}
      <div style={{ height: totalH, position: 'relative' }}>
        {visibleItems.map((item, i) => {
          const index = start + i;
          return (
            <div
              key={rowKey(item, index)}
              className="vrow"
              style={{ position: 'absolute', top: index * rowHeight, left: 0, right: 0, height: rowHeight }}
            >
              {renderRow(item, index)}
            </div>
          );
        })}
        {sentinel && (
          <div style={{ position: 'absolute', top: totalH, left: 0, right: 0 }}>
            {sentinel}
          </div>
        )}
      </div>
    </div>
  );
}
