<template>
  <div class="app-shell">
    <!-- ============ 桌面：固定完整侧边导航（左右两栏） / 平板：图标栏 ============ -->
    <aside v-if="!bp.isMobile.value" class="side-nav" :class="{ 'is-rail': bp.isTablet.value }">
      <div class="brand-block">
        <span class="brand-logo"><el-icon :size="24"><Trophy /></el-icon></span>
        <span class="brand-text">
          <span class="brand-name">燎原电竞</span>
          <span class="brand-sub">GUILD SEASON OPS</span>
        </span>
      </div>

      <nav class="nav-list">
        <RouterLink
          v-for="item in navs"
          :key="item.path"
          :to="item.path"
          class="nav-item"
          :class="{ 'is-active': isActive(item) }"
        >
          <el-icon class="nav-icon"><component :is="item.icon" /></el-icon>
          <span class="nav-label">{{ item.label }}</span>
          <span v-if="item.key === 'me' && view.pendingConfirmCount > 0" class="nav-badge">
            {{ view.pendingConfirmCount }}
          </span>
        </RouterLink>
      </nav>

      <div class="nav-spacer"></div>

      <div class="nav-footer">
        <ThemeSwitcher :compact="bp.isTablet.value" placement="top-start" />
        <IdentitySwitcher :compact="bp.isTablet.value" placement="top-start" />
      </div>
    </aside>

    <!-- ============ 手机：顶部栏 ============ -->
    <header v-if="bp.isMobile.value" class="mobile-topbar">
      <div class="brand-block">
        <span class="brand-logo"><el-icon :size="18"><Trophy /></el-icon></span>
        <span class="brand-text">
          <span class="brand-name">燎原电竞 · 赛季平台</span>
        </span>
      </div>
      <div class="mobile-top-actions">
        <ThemeSwitcher compact placement="bottom-end" />
        <IdentitySwitcher compact placement="bottom-end" />
      </div>
    </header>

    <!-- ============ 手机：底部标签栏 ============ -->
    <nav v-if="bp.isMobile.value" class="bottom-tabbar">
      <RouterLink
        v-for="item in navs"
        :key="item.path"
        :to="item.path"
        class="bottom-tab"
        :class="{ 'is-active': isActive(item) }"
      >
        <el-icon class="tab-icon"><component :is="item.icon" /></el-icon>
        <span>{{ item.label }}</span>
        <span v-if="item.key === 'me' && view.pendingConfirmCount > 0" class="tab-dot">
          {{ view.pendingConfirmCount }}
        </span>
      </RouterLink>
    </nav>

    <!-- ============ 主内容（路由页 + 缓存 + 过渡） ============ -->
    <main class="app-main" :class="{ 'is-rail': bp.isTablet.value, 'is-mobile': bp.isMobile.value }">
      <div class="app-main-inner">
        <RouterView v-slot="{ Component }">
          <Transition name="route-fade" mode="out-in">
            <KeepAlive :include="cachedViews">
              <component :is="Component" />
            </KeepAlive>
          </Transition>
        </RouterView>
      </div>
    </main>
  </div>
</template>

<script setup>
import { onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import ThemeSwitcher from '../components/ThemeSwitcher.vue'
import IdentitySwitcher from '../components/IdentitySwitcher.vue'
import { useBreakpoint } from '../composables/useBreakpoint'
import { useIdentityStore } from '../stores/identity'
import { useViewStore } from '../stores/view'
import { api } from '../api'

const route = useRoute()
const bp = useBreakpoint()
const identity = useIdentityStore()
const view = useViewStore()

const cachedViews = ['SeasonHome', 'Registrations', 'AdminConsole', 'PlayerCenter']

const navs = [
  { key: 'home', path: '/', label: '赛季主页', icon: 'Trophy' },
  { key: 'regs', path: '/registrations', label: '报名中心', icon: 'List' },
  { key: 'admin', path: '/admin', label: '运营台', icon: 'Setting' },
  { key: 'me', path: '/me', label: '个人中心', icon: 'User' },
]

function isActive(item) {
  if (item.path === '/') return route.path === '/'
  return route.path.startsWith(item.path)
}

async function refreshPendingBadge() {
  if (!identity.isMember) {
    view.pendingConfirmCount = 0
    return
  }
  try {
    const overview = await api.myOverview()
    view.pendingConfirmCount = overview.pendingConfirmCount || 0
  } catch {
    /* 401/网络异常时静默，页面内会有各自的错误提示 */
  }
}

onMounted(async () => {
  if (!identity.loaded) {
    try { await identity.fetchUsers() } catch {}
  }
  refreshPendingBadge()
})

watch(() => identity.currentId, () => {
  refreshPendingBadge()
})
</script>
