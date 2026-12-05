import { createEffect } from 'solid-js';
import { useLocation } from '@solidjs/router';
import { actions } from '../state/store';
import type { PageId } from '../data/types';

function pathToPage(path: string): PageId | null {
  if (path === '/' || path === '') return 'overview';
  if (path.startsWith('/district')) return 'district';
  if (path.startsWith('/layers')) return 'layers';
  if (path.startsWith('/compare')) return 'compare';
  return null; // /apply 等过渡路由不覆盖目标页
}

/** 把当前路由同步进全局状态（评审链接与持久化需要知道当前页） */
export default function RouteSync() {
  const loc = useLocation();
  createEffect(() => {
    const p = pathToPage(loc.pathname);
    if (p) actions.setPage(p);
  });
  return null;
}
