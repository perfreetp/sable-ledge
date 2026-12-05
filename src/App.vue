<template>
  <div class="app-shell">
    <header class="app-header">
      <div class="brand">
        <div class="brand-logo">
          <el-icon><Cherry /></el-icon>
        </div>
        <div class="brand-text">
          <div class="brand-name">油茶林地块面积与株数核对平台</div>
          <div class="brand-sub">Oil-tea Forest Plot Area &amp; Tree Count Verification</div>
        </div>
      </div>

      <div class="header-right">
        <router-link to="/entry" class="staged-badge" :class="{ active: store.stagedCount > 0 }">
          <el-icon><EditPen /></el-icon>
          本地暂存 <b class="mono">{{ store.stagedCount }}</b> 行
        </router-link>

        <el-divider direction="vertical" />

        <div class="role-switch">
          <span class="role-label">当前角色</span>
          <el-radio-group v-model="roleModel" size="small">
            <el-radio-button v-for="r in store.ROLES" :key="r.key" :value="r.key">
              {{ r.label }}
            </el-radio-button>
          </el-radio-group>
          <div class="role-user">
            <el-avatar :size="26" class="role-avatar">{{ store.roleMeta.user.slice(0, 1) }}</el-avatar>
            <div>
              <div class="role-user-name">{{ store.roleMeta.user }}</div>
              <div class="role-user-desc">{{ store.roleMeta.desc }}</div>
            </div>
          </div>
        </div>
      </div>
    </header>

    <div class="app-body">
      <aside class="app-side">
        <el-menu :default-active="route.path" router class="side-menu">
          <el-menu-item v-for="m in menus" :key="m.path" :index="m.path">
            <el-icon><component :is="m.icon" /></el-icon>
            <span>{{ m.title }}</span>
            <el-badge v-if="m.path === '/submissions' && pendingCount > 0" :value="pendingCount"
              class="menu-badge" type="warning" />
            <el-badge v-if="m.path === '/entry' && store.stagedCount > 0" :value="store.stagedCount"
              class="menu-badge" />
          </el-menu-item>
        </el-menu>

        <div class="side-foot panel">
          <div class="side-foot-title">核对规则</div>
          <ul>
            <li>品种代码须在在册目录</li>
            <li>面积须为正数（亩）</li>
            <li>株数 / 面积 ∈ 0.5 ~ 3</li>
          </ul>
          <el-button text type="primary" size="small" @click="showHelp = true">
            <el-icon><QuestionFilled /></el-icon> 操作指引
          </el-button>
        </div>
      </aside>

      <main class="app-main">
        <router-view v-slot="{ Component }">
          <transition name="fade" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </main>
    </div>

    <el-dialog v-model="showHelp" title="操作指引" width="640px">
      <el-steps direction="vertical" :active="5" finish-status="success">
        <el-step title="① 导入地块台账" description="在「地块台账」页导入 Excel/CSV，或使用内置 2 万行演示台账。" />
        <el-step title="② 逐行核对" description="在「核对录入」页双击单元格修改品种、面积、株数；异常行自动标红并说明原因。" />
        <el-step title="③ 拖选批量填值 / 粘贴" description="按住鼠标拖选一片单元格后在浮条填值；从 Excel 复制区域后直接 Ctrl+V 粘贴，自动校验。" />
        <el-step title="④ 批量修订" description="在「批量修订」页按片区/品种/状态筛选后批量改值，改动进入本地暂存。" />
        <el-step title="⑤ 统一提交" description="所有暂存组装为一次提交，返回成功/失败明细；失败行保留暂存可修正重试。" />
        <el-step title="⑥ 主管抽查批注 / 审核员锁定" description="主管在网格中批注抽查；审核员在「提交记录」确认批次，确认后整批锁定不可改。" />
      </el-steps>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { usePlatform } from '@/store/platform.js'

const route = useRoute()
const store = usePlatform()
const showHelp = ref(false)

const roleModel = computed({
  get: () => store.role,
  set: (v) => store.setRole(v)
})

const pendingCount = computed(() =>
  store.submissions.filter((s) => s.status === 'pending').reduce((n, s) => n + s.successCount, 0)
)

const menus = [
  { path: '/ledger', title: '地块台账', icon: 'Files' },
  { path: '/entry', title: '核对录入', icon: 'EditPen' },
  { path: '/batch', title: '批量修订', icon: 'Operation' },
  { path: '/submissions', title: '提交记录', icon: 'DocumentChecked' }
]
</script>

<style scoped>
.app-shell {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.app-header {
  height: 60px;
  flex: none;
  background: linear-gradient(90deg, var(--yc-primary-dark), var(--yc-primary));
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 18px;
  gap: 16px;
  box-shadow: 0 2px 8px rgba(31, 92, 56, 0.25);
  z-index: 20;
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.brand-logo {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.35);
  display: grid;
  place-items: center;
  font-size: 22px;
  flex: none;
}

.brand-name {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.5px;
  white-space: nowrap;
}

.brand-sub {
  font-size: 10.5px;
  opacity: 0.75;
  letter-spacing: 0.4px;
  white-space: nowrap;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: none;
}

.staged-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #fff;
  text-decoration: none;
  font-size: 12.5px;
  padding: 6px 12px;
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.12);
  border: 1px solid rgba(255, 255, 255, 0.25);
  transition: background 0.15s;
}
.staged-badge.active {
  background: var(--yc-accent);
  border-color: #e3c57e;
  color: #2c2108;
  font-weight: 600;
}
.staged-badge b {
  font-size: 14px;
}

.role-switch {
  display: flex;
  align-items: center;
  gap: 10px;
}
.role-label {
  font-size: 12px;
  opacity: 0.85;
  white-space: nowrap;
}
.role-switch :deep(.el-radio-button__inner) {
  font-weight: 600;
}
.role-user {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 10px;
  border-left: 1px solid rgba(255, 255, 255, 0.25);
}
.role-avatar {
  background: var(--yc-accent);
  color: #2c2108;
  font-weight: 700;
}
.role-user-name {
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
}
.role-user-desc {
  font-size: 10.5px;
  opacity: 0.75;
  max-width: 210px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.app-body {
  flex: 1;
  min-height: 0;
  display: flex;
}

.app-side {
  width: 196px;
  flex: none;
  background: var(--yc-panel);
  border-right: 1px solid var(--yc-border);
  display: flex;
  flex-direction: column;
  padding: 12px 10px;
  gap: 12px;
}

.side-menu {
  border-right: none;
  flex: none;
}
.side-menu :deep(.el-menu-item) {
  border-radius: 8px;
  margin-bottom: 4px;
  height: 44px;
  font-size: 14px;
  position: relative;
}
.side-menu :deep(.el-menu-item.is-active) {
  background: var(--yc-primary-soft);
  color: var(--yc-primary-dark);
  font-weight: 700;
}
.menu-badge {
  margin-left: auto;
}

.side-foot {
  margin-top: auto;
  padding: 12px 14px;
  font-size: 12px;
}
.side-foot-title {
  font-weight: 700;
  margin-bottom: 6px;
  color: var(--yc-primary-dark);
}
.side-foot ul {
  margin: 0 0 6px;
  padding-left: 16px;
  color: var(--yc-text-2);
  line-height: 1.9;
}

.app-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.12s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@media (max-width: 1700px) {
  .role-user-desc {
    display: none;
  }
  .header-right {
    gap: 10px;
  }
  .role-switch {
    gap: 8px;
  }
}
@media (max-width: 1200px) {
  .role-user {
    display: none;
  }
  .brand-sub {
    display: none;
  }
}
@media (max-width: 960px) {
  .app-side {
    width: 64px;
    padding: 12px 6px;
  }
  .side-menu :deep(.el-menu-item span) {
    display: none;
  }
  .side-menu :deep(.el-menu-item) {
    justify-content: center;
  }
  .side-foot {
    display: none;
  }
  .role-label {
    display: none;
  }
  .brand-name {
    font-size: 15px;
  }
}
</style>
