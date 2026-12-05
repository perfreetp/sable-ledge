<template>
  <div class="registrations-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">
          <span class="title-icon"><el-icon><Tickets /></el-icon></span>
          报名中心
        </h1>
        <p class="page-desc">各战队本赛季报名与队员名单。桌面端为横向表格（可横向滚动），窄屏自动切换为卡片列表；名单不足时标出缺口人数。</p>
      </div>
      <div class="page-head-actions">
        <el-button v-if="identity.isCaptain && myRegInSeason" type="primary" :icon="Edit" @click="openDetail(myRegInSeason)">
          管理我的报名
        </el-button>
        <el-button v-else-if="identity.isCaptain && currentSeason" type="primary" :icon="Plus" @click="openCreate">
          为我的战队报名
        </el-button>
        <el-button v-else-if="identity.isMember" @click="router.push('/me')">
          去个人中心确认参战
        </el-button>
      </div>
    </div>

    <!-- 身份与权限提示 -->
    <el-alert :type="permAlert.type" :closable="false" show-icon class="perm-alert">
      <template #title>
        {{ permAlert.text }}
        <span class="perm-identity">请求头 X-User-Id: {{ identity.currentId }}</span>
      </template>
    </el-alert>

    <!-- 统计 -->
    <div class="stat-grid">
      <div class="surface-card stat-card">
        <span class="stat-icon" style="background:var(--brand-soft);color:var(--brand)"><el-icon><Flag /></el-icon></span>
        <div><div class="stat-value">{{ allList.length }}</div><div class="stat-label">报名战队</div></div>
      </div>
      <div class="surface-card stat-card">
        <span class="stat-icon" style="background:var(--success-soft);color:var(--success)"><el-icon><CircleCheck /></el-icon></span>
        <div><div class="stat-value">{{ statusCount.approved }}</div><div class="stat-label">已通过</div></div>
      </div>
      <div class="surface-card stat-card">
        <span class="stat-icon" style="background:var(--warning-soft);color:var(--warning)"><el-icon><Bell /></el-icon></span>
        <div><div class="stat-value">{{ statusCount.submitted }}</div><div class="stat-label">待审核</div></div>
      </div>
      <div class="surface-card stat-card">
        <span class="stat-icon" style="background:var(--danger-soft);color:var(--danger)"><el-icon><WarningFilled /></el-icon></span>
        <div><div class="stat-value text-danger">{{ gapCount }}</div><div class="stat-label">名单缺口战队</div></div>
      </div>
    </div>

    <!-- 筛选栏（状态持久化在 Pinia，路由切换/返回均保留） -->
    <div class="surface-card filter-bar">
      <el-select v-model="view.regFilter.seasonId" placeholder="选择赛季" @change="onSeasonChange">
        <el-option v-for="s in seasonStore.seasons" :key="s.id" :value="s.id" :label="s.name" />
      </el-select>
      <el-select v-model="view.regFilter.status" placeholder="全部状态" clearable>
        <el-option v-for="(m, k) in STATUS_META" :key="k" :label="m.label" :value="k" />
      </el-select>
      <el-select v-model="view.regFilter.group" placeholder="全部分组" clearable>
        <el-option v-for="g in groupOptions" :key="g" :label="g" :value="g" />
      </el-select>
      <el-input
        v-model="view.regFilter.keyword"
        class="filter-keyword"
        placeholder="搜索战队 / 队长 / 队员 / 游戏ID"
        clearable
        :prefix-icon="Search"
      />
      <label class="filter-gap-switch">
        <el-switch v-model="view.regFilter.gapOnly" />
        只看缺口
      </label>
      <span class="filter-spacer"></span>
      <el-button :icon="RefreshLeft" @click="resetFilters">重置筛选</el-button>
    </div>

    <!-- ============ 桌面 / 平板：横向表格 ============ -->
    <section class="surface-card section-card" v-if="!bp.isMobile.value">
      <div class="table-scroll" v-loading="loading">
        <el-table :data="filteredList" stripe>
          <el-table-column label="战队" min-width="230">
            <template #default="{ row }">
              <div class="team-cell link-cell" @click="openDetail(row)">
                <span class="team-logo" :style="{ background: row.team?.logoColor || 'var(--brand-gradient)' }">{{ row.team?.tag }}</span>
                <div class="team-meta">
                  <div class="team-name">{{ row.team?.name }}</div>
                  <div class="team-tag">{{ row.team?.tag }} · {{ row.team?.motto }}</div>
                </div>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="分组" width="86" align="center">
            <template #default="{ row }"><el-tag effect="plain" round>{{ row.groupName || '未分组' }}</el-tag></template>
          </el-table-column>
          <el-table-column label="队长 / 联系人" width="140">
            <template #default="{ row }">
              <div class="cap-cell">
                <span class="cap-name">{{ row.captain?.name || row.contact || '—' }}</span>
                <span class="team-tag">{{ row.contactPhone || '—' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="名单人数" width="170">
            <template #default="{ row }">
              <div class="roster-count-cell">
                <span class="count-pill" :class="row.gapCount > 0 ? 'text-warning' : 'text-success'">
                  {{ row.rosterSize }}/{{ row.minRoster }}
                </span>
                <GapBadge v-if="row.gapCount > 0" :gap="row.gapCount" :warn="row.gapCount === 1" />
                <span v-else class="full-badge"><el-icon><CircleCheckFilled /></el-icon>满编</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="参战确认" width="150">
            <template #default="{ row }">
              <div class="confirm-cell">
                <el-progress
                  :percentage="row.rosterSize ? Math.round((row.confirmedCount / row.rosterSize) * 100) : 0"
                  :stroke-width="7" :color="confirmColor(row)"
                />
                <span class="t-num">{{ row.confirmedCount }}/{{ row.rosterSize }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100" align="center">
            <template #default="{ row }"><StatusTag :status="row.status" /></template>
          </el-table-column>
          <el-table-column label="提交时间" width="150">
            <template #default="{ row }"><span class="t-num text-2" style="font-size:12px">{{ fmtDateTime(row.submittedAt || row.createdAt) }}</span></template>
          </el-table-column>
          <el-table-column label="操作" width="110" align="center" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openDetail(row)">
                {{ identity.canManageRegistration(row) ? '编辑' : '查看' }}
              </el-button>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty description="没有符合筛选条件的报名记录" />
          </template>
        </el-table>
      </div>
    </section>

    <!-- ============ 手机：卡片列表 ============ -->
    <section v-else v-loading="loading">
      <div class="reg-cards">
        <article
          v-for="row in filteredList"
          :key="row.id"
          class="reg-card"
          :class="{ 'is-gap': row.gapCount > 0 }"
          @click="openDetail(row)"
        >
          <div class="reg-card-top">
            <span class="team-logo" :style="{ background: row.team?.logoColor || 'var(--brand-gradient)' }">{{ row.team?.tag }}</span>
            <div class="team-meta">
              <div class="team-name">{{ row.team?.name }}</div>
              <div class="team-tag">{{ row.groupName || '未分组' }} · 队长 {{ row.captain?.name || row.contact || '—' }}</div>
            </div>
            <StatusTag :status="row.status" />
          </div>

          <div class="reg-card-row">
            <span>名单 <b class="count-pill" :class="row.gapCount > 0 ? 'text-warning' : 'text-success'">{{ row.rosterSize }}/{{ row.minRoster }}</b></span>
            <GapBadge v-if="row.gapCount > 0" :gap="row.gapCount" :warn="row.gapCount === 1" />
            <span v-else class="full-badge"><el-icon><CircleCheckFilled /></el-icon>满编</span>
          </div>

          <div class="reg-card-row" style="justify-content:flex-start;gap:10px">
            <el-progress
              :percentage="row.rosterSize ? Math.round((row.confirmedCount / row.rosterSize) * 100) : 0"
              :stroke-width="6" :color="confirmColor(row)" style="flex:1"
            />
            <span class="t-num" style="font-size:12px">确认 {{ row.confirmedCount }}/{{ row.rosterSize }}</span>
          </div>

          <div class="reg-card-foot" @click.stop>
            <el-button :type="identity.canManageRegistration(row) ? 'primary' : 'default'" @click="openDetail(row)">
              {{ identity.canManageRegistration(row) ? '编辑报名' : '查看名单' }}
            </el-button>
          </div>
        </article>
        <el-empty v-if="!loading && !filteredList.length" description="没有符合筛选条件的报名记录" />
      </div>
    </section>

    <!-- 报名抽屉（编辑 / 查看 / 新建） -->
    <RegistrationDrawer
      v-model="drawerVisible"
      :season="currentSeason"
      :registration="drawerReg"
      :create-mode="drawerCreate"
      :group-options="groupOptions"
      @saved="onDrawerSaved"
    />
  </div>
</template>

<script setup>
import { computed, onActivated, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search, RefreshLeft, Plus, Edit } from '@element-plus/icons-vue'
import { useBreakpoint } from '../composables/useBreakpoint'
import { useSeasonStore } from '../stores/season'
import { useViewStore } from '../stores/view'
import { useIdentityStore } from '../stores/identity'
import { api } from '../api'
import { REG_STATUS_META as STATUS_META, fmtDateTime } from '../constants/meta'
import StatusTag from '../components/StatusTag.vue'
import GapBadge from '../components/GapBadge.vue'
import RegistrationDrawer from '../components/RegistrationDrawer.vue'

defineOptions({ name: 'Registrations' })

const route = useRoute()
const router = useRouter()
const bp = useBreakpoint()
const seasonStore = useSeasonStore()
const view = useViewStore()
const identity = useIdentityStore()

const loading = ref(false)
const allList = ref([])

const drawerVisible = ref(false)
const drawerReg = ref(null)
const drawerCreate = ref(false)

const currentSeason = computed(() =>
  seasonStore.seasons.find((s) => s.id === view.regFilter.seasonId) || seasonStore.current,
)

const groupOptions = computed(() => {
  const set = new Set()
  allList.value.forEach((r) => r.groupName && set.add(r.groupName))
  ;['S组', 'A组', 'B组'].forEach((g) => set.add(g))
  return [...set]
})

const filteredList = computed(() => {
  const f = view.regFilter
  const kw = (f.keyword || '').trim().toLowerCase()
  return allList.value.filter((r) => {
    if (f.status && r.status !== f.status) return false
    if (f.group && r.groupName !== f.group) return false
    if (f.gapOnly && r.gapCount <= 0) return false
    if (kw) {
      const hay = [
        r.team?.name, r.team?.tag, r.captain?.name, r.contact,
        ...(r.roster || []).flatMap((m) => [m.playerName, m.gameId]),
      ].filter(Boolean).join(' ').toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })
})

const statusCount = computed(() => ({
  approved: allList.value.filter((r) => r.status === 'approved').length,
  submitted: allList.value.filter((r) => r.status === 'submitted').length,
}))
const gapCount = computed(() => allList.value.filter((r) => r.gapCount > 0).length)

const myRegInSeason = computed(() =>
  allList.value.find((r) => r.captainId === identity.currentId || r.teamId === identity.current?.team?.id) || null,
)

const permAlert = computed(() => {
  if (identity.isOperator) {
    return { type: 'success', text: `运营身份：可编辑任意战队报名、调整状态与名单；越权限制对运营不生效，所有操作记入审计日志。` }
  }
  if (identity.isCaptain) {
    const team = identity.current?.team?.name || '我的战队'
    return { type: 'info', text: `队长身份（${team}）：仅可编辑本队报名与名单；打开其他战队报名为只读，可在抽屉中体验越权保存，服务端将返回 403 并弹提示。` }
  }
  return { type: 'warning', text: '队员身份：可查看全部报名与名单；参战确认请前往「个人中心」，只有名单中关联的本人可以确认。' }
})

function confirmColor(row) {
  if (row.confirmedCount >= row.rosterSize) return 'var(--success)'
  if (row.gapCount > 0) return 'var(--warning)'
  return 'var(--brand)'
}

async function load() {
  if (!view.regFilter.seasonId) return
  loading.value = true
  try {
    await seasonStore.fetchSeasons()
    const data = await api.registrations({ seasonId: view.regFilter.seasonId })
    allList.value = data
  } catch {
    /* 全局拦截器已提示 */
  } finally {
    loading.value = false
  }
}

function onSeasonChange(id) {
  view.setRegFilter({ seasonId: id })
  seasonStore.setCurrent(id)
}

function resetFilters() {
  view.resetRegFilter()
  load()
}

function openDetail(row) {
  drawerCreate.value = false
  drawerReg.value = row
  drawerVisible.value = true
}

function openCreate() {
  drawerCreate.value = true
  drawerReg.value = null
  drawerVisible.value = true
}

async function openDrawerById(id) {
  try {
    const reg = await api.registration(id)
    drawerCreate.value = false
    drawerReg.value = reg
    drawerVisible.value = true
  } catch { /* 404/403 已提示 */ }
}

async function handleIncomingRequest() {
  // 跨页跳转携带的开抽屉请求（个人中心 / 赛季主页）
  const req = view.consumeDrawerRequest()
  if (req?.id) { await openDrawerById(req.id); return }
  // 路由 query 形式 ?edit=id
  const editId = route.query.edit
  if (editId) {
    await openDrawerById(String(editId))
    router.replace({ path: route.path, query: {} })
  }
}

function onDrawerSaved() {
  load()
  seasonStore.fetchSeasons(true).catch(() => {})
}

onMounted(() => {
  load()
  handleIncomingRequest()
})
onActivated(() => {
  load()
  handleIncomingRequest()
})

// 身份切换后重新加载（权限提示/我的报名随之变化；列表数据本身与身份无关，但保留刷新）
watch(() => identity.currentId, () => load())
watch(() => view.regFilter.seasonId, () => load())
</script>

<style scoped>
.title-icon {
  width: 38px; height: 38px; border-radius: var(--radius-md);
  display: inline-grid; place-items: center;
  background: var(--brand-gradient); color: #fff; font-size: 20px;
  box-shadow: var(--shadow-brand);
}
.perm-alert { margin-bottom: var(--space-5); border-radius: var(--radius-md); }
.perm-identity {
  float: right;
  font-family: var(--font-family-num);
  font-size: var(--fs-xs);
  opacity: .75;
}
.team-cell { display: flex; align-items: center; gap: 12px; min-width: 0; }
.link-cell { cursor: pointer; }
.link-cell:hover .team-name { color: var(--brand); }
.cap-cell { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cap-name { font-weight: 700; font-size: var(--fs-sm); }
.roster-count-cell { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.confirm-cell { display: flex; align-items: center; gap: 10px; }
.confirm-cell .el-progress { flex: 1; min-width: 50px; }
.confirm-cell .t-num { font-size: var(--fs-xs); color: var(--text-2); white-space: nowrap; }
:deep(.el-table) { font-size: var(--fs-sm); }
@media (max-width: 640px) {
  .perm-identity { float: none; display: block; margin-top: 2px; }
}
</style>
