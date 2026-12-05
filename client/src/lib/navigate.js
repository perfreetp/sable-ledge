import { startTransition } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * 统一的编程式导航:用 startTransition 包裹。
 * 目标路由是 React.lazy 懒加载时,导航会让 Suspense 边界挂起;若该更新不在 transition 中,
 * React 18 会抛出 #426。包一层 startTransition 即可把"挂起型导航"标记为非紧急更新。
 */
export function useTransitionNavigate() {
  const navigate = useNavigate();
  return (to, opts) => {
    startTransition(() => {
      navigate(to, opts);
    });
  };
}
