<template>
  <div class="admin-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">
          <span class="title-icon"><el-icon><Setting /></el-icon></span>
          运营台
        </h1>
        <p class="page-desc">公会运营专属：创建赛季活动并配置报名截止、参赛段位门槛与分组规则，审核战队报名，查看权限审计日志。</p>
      </div>
    </div>

    <!-- 非运营身份的访问守卫 -->
    <section v-if="!identity.isOperator" class="surface-card no-perm">
      <div class="np-icon"><el-icon><Lock /></el-icon></div>
      <h2 style="font-size:var(--fs-xl);margin-bottom:8px">运营台仅对「公会运营」身份开放</h2>
      <p class="text-2" style="max-width:560px;margin:0 auto 22px;font-size:var(--fs-sm);line-height:1.8">
        当前身份为 <b>{{ identity.current?.name || '未知' }}（{{ roleLabel }}）</b>。
        本平台通过请求头 <code>X-User-Id</code> 识别身份，服务端会强制执行角色权限：
        队长只能修改本队报名，越权操作返回 403。你可以一键切换到运营账号体验完整配置流程。
      </p>
      <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
        <el-button type="primary" size="large" :loading="switching" @click="switchOperator">
          切换为运营 · 林岚
        </el-button>
        <el-button size="large" @click="router.push('/registrations')">先去报名中心看看</el-button>
      </div>
      <p class="text-3" style="margin-top:18px;font-size:var(--fs-xs)">也可使用左侧导航底部（手机端为右上角）的身份切换器，在 6 个模拟账号间切换。</p>
    </section>

    <template v-else>
      <el-tabs v-model="view.adminTab" class="admin-tabs surface-card" @tab-change="onTabChange">
        <!-- ================= 赛季配置 ================= -->
        <el-tab-pane name="season">
          <template #label>
            <span class="tab-label"><el-icon><TrophyBase /></el-icon>赛季配置</span>
          </template>

          <div class="tab-toolbar">
            <p class="text-2" style="font-size:13px">共 {{ seasonStore.seasons.length }} 个赛季，创建后即刻出现在赛季主页与报名中心。</p>
            <el-button type="primary" :icon="Plus" @click="openCreateSeason">创建赛季活动</el-button>
          </div>

          <div class="season-grid" v-loading="seasonStore.loading">
            <article v-for="s in seasonStore.seasons" :key="s.id" class="season-admin-card">
              <div class="sac-cover" :style="{ background: `linear-gradient(135deg, ${s.coverColor}, color-mix(in srgb, ${s.coverColor} 45%, #14162e))` }">
                <span class="sac-code">{{ s.code }}</span>
                <StatusTag :status="s.status" kind="season" effect="dark" />
                <h3>{{ s.name }}</h3>
              </div>
              <div class="sac-body">
                <div class="sac-row"><span>报名截止</span><b :class="isDeadlinePassed(s) ? 'text-3' : 'text-warning'">{{ fmtDateTime(s.registerDeadline) }}</b></div>
                <div class="sac-row"><span>段位门槛</span><b>{{ s.rankMinLabel }} 及以上</b></div>
                <div class="sac-row"><span>分组规则</span><b class="sac-rule">{{ s.groupRuleLabel }}</b></div>
                <div class="sac-row"><span>名单规模</span><b>{{ s.minRoster }}–{{ s.maxRoster }} 人/队</b></div>
                <div class="sac-row"><span>奖金池</span><b class="text-brand">¥ {{ s.prizePool.toLocaleString() }}</b></div>
                <div class="sac-row"><span>报名情况</span><b>{{ s.registrationCount }} 条报名 · {{ s.teamCount }} 支战队</b></div>
              </div>
              <div class="sac-foot">
                <el-button type="primary" plain :icon="Edit" @click="openEditSeason(s)">编辑配置</el-button>
                <el-button :icon="View" @click="viewSeasonRegs(s)">查看报名</el-button>
              </div>
            </article>
          </div>
        </el-tab-pane>

        <!-- ================= 报名审核 ================= -->
        <el-tab-pane name="review">
          <template #label>
            <span class="tab-label"><el-icon><CircleCheck /></el-icon>报名审核</span>
          </template>

          <div class="tab-toolbar">
            <el-select v-model="reviewSeasonId" style="width:320px" @change="loadReview">
              <el-option v-for="s in seasonStore.seasons" :key="s.id" :value="s.id" :label="s.name" />
            </el-select>
            <span class="text-3" style="font-size:12px">运营可通过 / 驳回任意战队报名，状态变更即时同步到报名中心与赛季主页</span>
          </div>

          <div class="table-scroll" v-loading="reviewLoading">
            <el-table :data="reviewList" stripe>
              <el-table-column label="战队" min-width="200">
                <template #default="{ row }">
                  <div class="team-cell">
                    <span class="team-logo" :style="{ background: row.team?.logoColor }">{{ row.team?.tag }}</span>
                    <div class="team-meta"><div class="team-name">{{ row.team?.name }}</div><div class="team-tag">{{ row.captain?.name || row.contact }}</div></div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="分组" width="90" align="center">
                <template #default="{ row }"><el-tag round effect="plain">{{ row.groupName }}</el-tag></template>
              </el-table-column>
              <el-table-column label="名单" width="150">
                <template #default="{ row }">
                  <span class="count-pill" :class="row.gapCount > 0 ? 'text-warning' : 'text-success'">{{ row.rosterSize }}/{{ row.minRoster }}</span>
                  <GapBadge v-if="row.gapCount > 0" :gap="row.gapCount" :warn="row.gapCount === 1" style="margin-left:8px" />
                </template>
              </el-table-column>
              <el-table-column label="确认" width="110" align="center">
                <template #default="{ row }"><span class="t-num">{{ row.confirmedCount }}/{{ row.rosterSize }}</span></template>
              </el-table-column>
              <el-table-column label="状态" width="100" align="center">
                <template #default="{ row }"><StatusTag :status="row.status" /></template>
              </el-table-column>
              <el-table-column label="提交时间" width="150">
                <template #default="{ row }"><span class="t-num text-2" style="font-size:12px">{{ fmtDateTime(row.submittedAt) }}</span></template>
              </el-table-column>
              <el-table-column label="审核操作" width="190" align="center" fixed="right">
                <template #default="{ row }">
                  <el-button link type="success" :disabled="row.status === 'approved'" :loading="row._busy" @click="review(row, 'approved')">通过</el-button>
                  <el-button link type="danger" :disabled="row.status === 'rejected'" :loading="row._busy" @click="review(row, 'rejected')">驳回</el-button>
                  <el-button link type="primary" @click="openRegDrawer(row)">详情</el-button>
                </template>
              </el-table-column>
              <template #empty><el-empty description="该赛季暂无报名" /></template>
            </el-table>
          </div>
        </el-tab-pane>

        <!-- ================= 审计日志 ================= -->
        <el-tab-pane name="logs">
          <template #label>
            <span class="tab-label"><el-icon><Document /></el-icon>操作日志</span>
          </template>
          <div class="tab-toolbar">
            <p class="text-2" style="font-size:13px">记录赛季配置、报名变更与越权拦截（403）事件，便于权限审计。</p>
            <el-button :icon="Refresh" @click="loadLogs">刷新</el-button>
          </div>
          <div class="table-scroll" v-loading="logsLoading">
            <el-table :data="logs" stripe>
              <el-table-column label="时间" width="170">
                <template #default="{ row }"><span class="t-num" style="font-size:12px">{{ fmtDateTime(row.createdAt) }}</span></template>
              </el-table-column>
              <el-table-column label="操作者" width="180">
                <template #default="{ row }">
                  <span v-if="row.actor" style="display:inline-flex;align-items:center;gap:8px">
                    <span class="team-logo is-sm" :style="{ background: row.actor.avatarColor }">{{ row.actor.name.slice(0, 1) }}</span>
                    {{ row.actor.name }}<span class="role-tag" :class="row.actor.role">{{ ROLE_META[row.actor.role]?.label }}</span>
                  </span>
                  <span v-else class="text-3">系统</span>
                </template>
              </el-table-column>
              <el-table-column label="动作" width="130">
                <template #default="{ row }">
                  <el-tag :type="ACTION_META[row.action]?.type || 'info'" size="small">{{ ACTION_META[row.action]?.label || row.action }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="detail" label="详情" min-width="280" />
            </el-table>
          </div>
        </el-tab-pane>
      </el-tabs>
    </template>

    <!-- 赛季创建/编辑弹窗 -->
    <SeasonFormDialog v-model="dialogVisible" :season="editingSeason" @saved="onSeasonSaved" />

    <!-- 报名详情抽屉（运营可编辑任意报名） -->
    <RegistrationDrawer v-model="regDrawerVisible" :season="reviewSeasonObj" :registration="drawerReg" @saved="loadReview" />
  </div>
</template>

<script setup>
import { computed, onActivated, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessageBox, ElMessage } from 'element-plus'
import { Plus, Edit, View, Refresh } from '@element-plus/icons-vue'
import { useSeasonStore } from '../stores/season'
import { useViewStore } from '../stores/view'
import { useIdentityStore } from '../stores/identity'
import { api } from '../api'
import { fmtDateTime, ROLE_META } from '../constants/meta'
import StatusTag from '../components/StatusTag.vue'
import GapBadge from '../components/GapBadge.vue'
import SeasonFormDialog from '../components/SeasonFormDialog.vue'
import RegistrationDrawer from '../components/RegistrationDrawer.vue'

defineOptions({ name: 'AdminConsole' })

const router = useRouter()
const seasonStore = useSeasonStore()
const view = useViewStore()
const identity = useIdentityStore()

const switching = ref(false)
const dialogVisible = ref(false)
const editingSeason = ref(null)

const reviewSeasonId = ref(view.regFilter.seasonId || 's7_autumn')
const reviewList = ref([])
const reviewLoading = ref(false)

const logs = ref([])
const logsLoading = ref(false)

const regDrawerVisible = ref(false)
const drawerReg = ref(null)

const roleLabel = computed(() => ROLE_META[identity.role]?.label || '未登录')
const reviewSeasonObj = computed(() => seasonStore.seasons.find((s) => s.id === reviewSeasonId.value) || seasonStore.current)

const ACTION_META = {
  'season.create': { label: '创建赛季', type: 'primary' },
  'season.update': { label: '更新赛季', type: 'primary' },
  'registration.create': { label: '创建报名', type: 'success' },
  'registration.update': { label: '更新报名', type: 'success' },
  'registration.denied': { label: '越权拦截', type: 'danger' },
  'roster.confirm': { label: '参战确认', type: 'success' },
  'roster.confirm.denied': { label: '确认拦截', type: 'danger' },
}

function isDeadlinePassed(s) {
  return new Date(s.registerDeadline).getTime() < Date.now()
}

async function switchOperator() {
  switching.value = true
  try {
    await identity.fetchUsers()
    identity.switchToRole('operator')
    ElMessage.success('已切换为公会运营「林岚」')
  } finally {
    switching.value = false
  }
}

function openCreateSeason() {
  editingSeason.value = null
  dialogVisible.value = true
}
function openEditSeason(s) {
  editingSeason.value = s
  dialogVisible.value = true
}
async function onSeasonSaved() {
  await seasonStore.fetchSeasons(true)
}
function viewSeasonRegs(s) {
  view.setRegFilter({ seasonId: s.id })
  router.push('/registrations')
}

async function loadReview() {
  if (!reviewSeasonId.value) return
  reviewLoading.value = true
  try {
    const data = await api.registrations({ seasonId: reviewSeasonId.value })
    reviewList.value = data.map((r) => ({ ...r, _busy: false }))
  } catch { /* 提示已统一 */ } finally {
    reviewLoading.value = false
  }
}

async function review(row, status) {
  const actionText = status === 'approved' ? '通过' : '驳回'
  try {
    await ElMessageBox.confirm(
      `确认${actionText}「${row.team?.name}」在${reviewSeasonObj.value?.name || '本赛季'}的报名？`,
      '报名审核',
      { confirmButtonText: `确认${actionText}`, cancelButtonText: '取消', type: status === 'approved' ? 'success' : 'warning' },
    )
  } catch { return }
  row._busy = true
  try {
    await api.updateRegistration(row.id, { status })
    ElMessage.success(`已${actionText}「${row.team?.name}」的报名`)
    await loadReview()
    seasonStore.fetchSeasons(true).catch(() => {})
  } catch { /* 403 等已由拦截器提示 */ } finally {
    row._busy = false
  }
}

function openRegDrawer(row) {
  drawerReg.value = row
  regDrawerVisible.value = true
}

async function loadLogs() {
  logsLoading.value = true
  try {
    logs.value = await api.auditLogs()
  } catch { /* 非运营 403 会提示 */ } finally {
    logsLoading.value = false
  }
}

function onTabChange(name) {
  if (name === 'review') loadReview()
  if (name === 'logs') loadLogs()
}

onMounted(async () => {
  await seasonStore.fetchSeasons().catch(() => {})
  if (identity.isOperator) {
    if (view.adminTab === 'review') loadReview()
    if (view.adminTab === 'logs') loadLogs()
  }
})
onActivated(() => {
  seasonStore.fetchSeasons().catch(() => {})
  if (identity.isOperator && view.adminTab === 'review') loadReview()
})
</script>

<style scoped>
.title-icon {
  width: 38px; height: 38px; border-radius: var(--radius-md);
  display: inline-grid; place-items: center;
  background: var(--brand-gradient); color: #fff; font-size: 20px;
  box-shadow: var(--shadow-brand);
}
.admin-tabs { padding: var(--space-5) var(--space-6) var(--space-6); }
.admin-tabs :deep(.el-tabs__header) { margin-bottom: var(--space-5); }
.tab-label { display: inline-flex; align-items: center; gap: 6px; font-size: var(--fs-md); }
.tab-toolbar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); margin-bottom: var(--space-5); flex-wrap: wrap; }

.season-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: var(--space-5); }
.season-admin-card {
  border: 1px solid var(--border-color); border-radius: var(--radius-lg);
  background: var(--bg-surface); overflow: hidden; box-shadow: var(--shadow-card);
  display: flex; flex-direction: column;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) ease;
}
.season-admin-card:hover { transform: translateY(-3px); box-shadow: var(--shadow-pop); }
.sac-cover { position: relative; padding: var(--space-5); color: #fff; min-height: 118px; }
.sac-cover .sac-code { font-size: 11px; font-weight: 800; letter-spacing: .2em; opacity: .9; }
.sac-cover h3 { color: #fff; font-size: var(--fs-lg); margin-top: 8px; padding-right: 90px; }
.sac-cover .el-tag { position: absolute; top: 16px; right: 16px; }
.sac-body { padding: var(--space-4) var(--space-5); display: flex; flex-direction: column; gap: 9px; flex: 1; }
.sac-row { display: flex; justify-content: space-between; gap: 12px; font-size: var(--fs-sm); }
.sac-row span { color: var(--text-3); flex: none; }
.sac-row b { color: var(--text-1); font-weight: 600; text-align: right; }
.sac-rule { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; max-width: 62%; line-height: 1.5; }
.sac-foot { display: flex; gap: var(--space-3); padding: 0 var(--space-5) var(--space-5); }
.sac-foot .el-button { flex: 1; }
.team-cell { display: flex; align-items: center; gap: 12px; min-width: 0; }
:deep(.el-table) { font-size: var(--fs-sm); }
@media (max-width: 640px) {
  .admin-tabs { padding: var(--space-4); }
  .season-grid { grid-template-columns: 1fr; }
  .tab-toolbar .el-select { width: 100% !important; }
}
</style>
