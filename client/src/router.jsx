import { lazy, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore, ROLE_HOME } from './store/auth.js';
import { useTransitionNavigate } from './lib/navigate.js';
import AppLayout from './components/AppLayout.jsx';

/*
 * 两种模式共用同一份动态 import:
 * - 优化开启:React.lazy 按路由拆包,访问到哪个页面才拉哪个 chunk
 * - 优化关闭:应用启动时立刻预载全部 chunk(等价于"一次性加载全部路由")
 * Vite/Rollup 会为每个动态 import 生成独立 chunk,两种模式的差异只在加载时机。
 */
export const pageLoaders = {
  Home: () => import('./pages/Home.jsx'),
  Login: () => import('./pages/Login.jsx'),
  Workbench: () => import('./pages/Workbench.jsx'),
  PatientDetail: () => import('./pages/PatientDetail.jsx'),
  PatientList: () => import('./pages/PatientList.jsx'),
  Doctor: () => import('./pages/Doctor.jsx'),
  Quality: () => import('./pages/Quality.jsx'),
};

export const lazyPages = Object.fromEntries(
  Object.entries(pageLoaders).map(([k, loader]) => [k, lazy(loader)]),
);

/** 优化关闭模式:启动即拉取所有路由 chunk */
export function preloadAllRoutes() {
  return Promise.all(Object.values(pageLoaders).map((loader) => loader().catch(() => null)));
}

/** 响应式鉴权:未登录跳登录页;角色越权回到自己的首页。
 *  跳转放在 useEffect 内,避免在 Suspense 渲染期同步 navigate 触发 React #426。 */
function RequireRole({ roles, children }) {
  const user = useAuthStore((s) => s.user);
  const navigate = useTransitionNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true, state: { from: location.pathname } });
    } else if (roles && !roles.includes(user.role)) {
      navigate(ROLE_HOME[user.role] || '/login', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role]);

  if (!user) return null;
  if (roles && !roles.includes(user.role)) return null;
  return children;
}

/** 兜底跳转:已登录回角色首页,未登录回登录页。effect 内导航避免渲染期 navigate(#426)。 */
function RootRedirect() {
  const user = useAuthStore((s) => s.user);
  const navigate = useTransitionNavigate();
  useEffect(() => {
    navigate(user ? ROLE_HOME[user.role] || '/login' : '/login', { replace: true });
  }, [user, navigate]);
  return null;
}

export function buildRoutes() {
  const P = lazyPages;
  return [
    { path: '/login', element: <P.Login /> },
    {
      element: <AppLayout />,
      children: [
        { path: '/', element: <RequireRole><P.Home /></RequireRole> },
        {
          path: '/workbench',
          element: <RequireRole roles={['nurse']}><P.Workbench /></RequireRole>,
        },
        { path: '/patients', element: <RequireRole><P.PatientList /></RequireRole> },
        { path: '/patients/:id', element: <RequireRole><P.PatientDetail /></RequireRole> },
        {
          path: '/doctor',
          element: <RequireRole roles={['doctor']}><P.Doctor /></RequireRole>,
        },
        {
          path: '/qc',
          element: <RequireRole roles={['qc']}><P.Quality /></RequireRole>,
        },
        { path: '*', element: <RootRedirect /> },
      ],
    },
  ];
}
