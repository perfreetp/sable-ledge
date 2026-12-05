import { createRouter, createWebHistory } from 'vue-router'

/**
 * 路由 + 滚动位置记忆：
 * - 离开某页时记录 window.scrollY；
 * - 浏览器前进/后退优先使用 savedPosition；
 * - 普通点击导航回到已访问页面时，还原该页缓存的滚动位置；
 * - 筛选条件保存在 Pinia（useViewStore），视图本身由 <keep-alive> 缓存。
 */
const scrollCache = new Map()

const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('../views/SeasonHome.vue'),
    meta: { title: '赛季主页', keepAlive: true, viewName: 'SeasonHome' },
  },
  {
    path: '/registrations',
    name: 'registrations',
    component: () => import('../views/Registrations.vue'),
    meta: { title: '报名中心', keepAlive: true, viewName: 'Registrations' },
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('../views/AdminConsole.vue'),
    meta: { title: '运营台', keepAlive: true, viewName: 'AdminConsole' },
  },
  {
    path: '/me',
    name: 'me',
    component: () => import('../views/PlayerCenter.vue'),
    meta: { title: '个人中心', keepAlive: true, viewName: 'PlayerCenter' },
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    const cached = scrollCache.get(to.path)
    if (cached != null) return { top: cached, left: 0 }
    return { top: 0, left: 0 }
  },
})

router.beforeEach((to, from) => {
  if (from && from.path && typeof window !== 'undefined') {
    scrollCache.set(from.path, window.scrollY || document.documentElement.scrollTop || 0)
  }
  return true
})

router.afterEach((to) => {
  const title = to.meta?.title ? `${to.meta.title} · 燎原电竞公会` : '燎原电竞公会 · 赛季运营平台'
  document.title = title
})

// 供调试 / 测试使用
export { scrollCache }
export default router
