import { useEffect, useRef, useState } from 'react';

/**
 * 图片按可见区域懒加载:
 * - IntersectionObserver 进入视口前不发起图片请求(只订阅一次)
 * - 未加载时展示由数据 hue 决定的占位色块
 * - 加载完成淡入;加载失败展示错误占位,可点击重试
 */
export default function LazyImage({ src, hue = 200, alt = '', label = '' }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  // 图片按可见区域懒加载:
  // 用负向 rootMargin 把"有效视口"的底边向上收缩 120px。首屏骨架屏→真实内容会让元素
  // 发生约几十 px 的布局下移,负边距形成安全区,使元素在真正滚入视口足够深度前不触发;
  // 既避免布局抖动导致的提前加载,又保证用户滚动到图片位置时稳定加载。
  // 未加载时展示由数据 hue 决定的占位色块,加载完成淡入,失败可点击重试。
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setVisible(true); return undefined; }

    const io = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) {
        setVisible(true);
        io.disconnect();
      }
    }, { rootMargin: '0px 0px -120px 0px', threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const bg = `linear-gradient(135deg, hsl(${hue},45%,86%), hsl(${(hue + 40) % 360},40%,74%))`;

  return (
    <div className="lazy-img-wrap" ref={ref}>
      <div className="ph-color" style={{ background: bg, aspectRatio: '3 / 2' }}>
        {!visible && <span>等待进入可视区域…</span>}
        {visible && !loaded && !failed && <span className="small">图片加载中…</span>}
        {failed && <span>图片加载失败,点击重试</span>}
      </div>
      {visible && (
        <img
          key={`${src}-${retryKey}`}
          src={src}
          alt={alt || label}
          className={loaded ? 'loaded' : 'loading'}
          loading="lazy"
          onLoad={() => { setLoaded(true); setFailed(false); }}
          onError={() => setFailed(true)}
          onClick={failed ? () => { setFailed(false); setLoaded(false); setRetryKey((k) => k + 1); } : undefined}
          style={failed ? { cursor: 'pointer' } : undefined}
        />
      )}
      {label && (
        <div style={{
          position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 2,
          background: 'rgba(15,23,42,.62)', color: '#fff', fontSize: 12, padding: '6px 10px',
        }}
        >
          {label}
        </div>
      )}
    </div>
  );
}
