import React from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import './styles.css';
import { useAuthStore } from './store/auth.js';
import { useAppStore } from './store/app.js';
import { buildRoutes, preloadAllRoutes } from './router.jsx';
import { ensureBulk } from './lib/data.js';

function BootScreen({ title, sub }) {
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: '#0f2b3d', color: '#e2e8f0' }}>
      <div style={{ fontSize: 30 }}>🏥</div>
      <div style={{ fontWeight: 600 }}>{title}</div>
      <div className="small" style={{ color: '#7dd3fc' }}>{sub}</div>
      <span className="skeleton" style={{ width: 220, height: 6, borderRadius: 99 }} />
    </div>
  );
}

function Boot() {
  const [ready, setReady] = React.useState(false);
  const [info, setInfo] = React.useState(['正在启动…', '恢复登录状态']);
  const mode = useAppStore((s) => s.mode);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      await useAuthStore.getState().restore();
      if (cancelled) return;
      const user = useAuthStore.getState().user;

      if (mode === 'off') {
        // 优化关闭:一次性加载全部路由 chunk + 全量业务数据,首屏体积/耗时因此显著变大
        setInfo(['优化关闭模式', '正在一次性加载全部路由与全量数据…']);
        await Promise.all([
          preloadAllRoutes(),
          user ? ensureBulk().catch(() => null) : Promise.resolve(),
        ]);
      }
      // 优化开启:不预载,路由 chunk 与接口数据都在访问时按需获取
      if (!cancelled) setReady(true);
    })();
    return () => { cancelled = true; };
  }, [mode]);

  React.useEffect(() => {
    const on = () => useAppStore.getState().setOnline(true);
    const off = () => useAppStore.getState().setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const router = React.useMemo(() => createBrowserRouter(buildRoutes()), []);

  if (!ready) return <BootScreen title={info[0]} sub={info[1]} />;
  return <RouterProvider router={router} fallbackElement={<BootScreen title="路由加载中" sub="" />} />;
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Boot />
  </React.StrictMode>,
);
