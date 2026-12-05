<template>
  <div class="player-center">
    <div class="page-head">
      <div>
        <h1 class="page-title">
          <span class="title-icon"><el-icon><User /></el-icon></span>
          个人中心
        </h1>
        <p class="page-desc">按当前身份呈现不同工作台：队员确认参战、队长管理战队报名、运营查看全局。</p>
      </div>
    </div>

    <!-- ============ 身份档案卡 ============ -->
    <section class="surface-card profile-hero">
      <span class="profile-avatar" :style="{ background: avatarBg }">{{ avatarInitial(identity.current?.name) }}</span>
      <div class="profile-info">
        <div class="profile-name-row">
          <span class="profile-name">{{ identity.current?.name || '未选择身份' }}</span>
          <span class="role-tag" :class="identity.current?.role">{{ roleLabel }}</span>
          <StatusTag v-if="identity.isMember && pendingCount > 0" status="submitted" />
        </div>
        <div class="profile-title">{{ identity.current?.title || '请在下方切换模拟身份' }}</div>
        <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
          <span class="identity-pill"><el-icon><Key /></el-icon>X-User-Id: {{ identity.currentId }}</span>
          <span v-if="identity.current?.team" class="identity-pill" style="background:var(--info-soft);color:var(--info)">
            <el-icon><Flag /></el-icon>{{ identity.current.team.name }}（{{ identity.current.team.tag }}）
          </span>
        </div>
      </div>
      <div class="profile-switch">
        <IdentitySwitcher />
      </div>
    </section>

    <div v-loading="loading">
      <!-- ============ 队员：参战确认 ============ -->
      <template v-if="identity.isMember">
        <el-alert
          v-if="pendingCount > 0"
          type="warning" show-icon :closable="false" class="mb-5"
          :title="`你有 ${pendingCount} 个赛季的参赛名额尚未确认，确认后队长名单与积分榜将同步更新。`"
        />
        <el-alert
          v-else-if="memberships.length"
          type="success" show-icon :closable="false" class="mb-5"
          title="你在所有赛季的参战状态均已确认，祝比赛顺利！"
        />

        <h2 class="block-title"><span class="title-bar"></span>我的参赛名额（{{ memberships.length }}）</h2>

        <div v-if="memberships.length">
          <article
            v-for="m in memberships"
            :key="`${m.registrationId}-${m.member.id}`"
            class="surface-card member-card"
            :class="{ 'is-confirmed': m.member.confirmed }"
          >
            <span class="team-logo is-lg" :style="{ background: m.team.logoColor }">{{ m.team.tag }}</span>
            <div class="member-main">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <b style="font-size:var(--fs-lg)">{{ m.seasonName }}</b>
                <StatusTag :status="m.seasonStatus" kind="season" />
                <el-tag size="small" round effect="plain">{{ m.groupName }}</el-tag>
              </div>
              <div class="member-tags">
                <span class="info-chip"><el-icon><UserFilled /></el-icon>{{ m.member.playerName }} · {{ m.member.positionLabel }}</span>
                <span class="info-chip"><el-icon><Monitor /></el-icon>{{ m.member.gameId || '未填写游戏 ID' }}</span>
                <span class="info-chip" :style="{ color: rankColor(m.member.rank), borderColor: rankColor(m.member.rank) + '66' }">
                  <span class="rank-dot" :style="{ background: rankColor(m.member.rank) }"></span>{{ m.member.rankLabel }}
                </span>
              </div>
              <div class="confirm-line">
                <span class="confirm-dot" :class="m.member.confirmed ? 'yes' : 'no'" style="font-size:13px">
                  <el-icon><component :is="m.member.confirmed ? 'CircleCheckFilled' : 'Clock'" /></el-icon>
                  {{ m.member.confirmed ? `已于 ${fmtDateTime(m.member.confirmedAt)} 确认参战` : '待你确认参战' }}
                </span>
              </div>
            </div>
            <div class="member-action">
              <el-button
                v-if="!m.member.confirmed"
                type="primary" size="large" :loading="confirmingId === m.member.id"
                @click="confirm(m)"
              >确认参战</el-button>
              <template v-else>
                <el-button type="success" size="large" disabled><el-icon><Check /></el-icon>已确认</el-button>
                <el-button text type="info" :loading="confirmingId === m.member.id" @click="unconfirm(m)">撤回确认</el-button>
              </template>
            </div>
          </article>
        </div>
        <el-empty v-else description="名单中还没有你的参赛条目，请联系战队队长将你加入报名名单" />
      </template>

      <!-- ============ 队长：我的战队报名 ============ -->
      <template v-else-if="identity.isCaptain">
        <h2 class="block-title"><span class="title-bar"></span>我的战队报名（{{ myRegistrations.length }}）</h2>
        <div v-if="myRegistrations.length" class="cap-reg-list">
          <article v-for="r in myRegistrations" :key="r.id" class="surface-card cap-reg-card">
            <div class="cap-reg-top">
              <span class="team-logo is-lg" :style="{ background: r.team?.logoColor }">{{ r.team?.tag }}</span>
              <div class="team-meta" style="flex:1">
                <div class="team-name" style="font-size:var(--fs-lg)">{{ r.team?.name }}</div>
                <div class="team-tag">{{ r.seasonName }} · {{ r.groupName }}</div>
              </div>
              <StatusTag :status="r.status" />
            </div>
            <div class="cap-reg-stats">
              <div class="crs-item"><span>名单人数</span><b class="count-pill" :class="r.gapCount > 0 ? 'text-warning' : 'text-success'">{{ r.rosterSize }}/{{ r.minRoster }}</b></div>
              <div class="crs-item"><span>队员确认</span><b class="count-pill">{{ r.confirmedCount }}/{{ r.rosterSize }}</b></div>
              <div class="crs-item">
                <span>缺口</span>
                <GapBadge v-if="r.gapCount > 0" :gap="r.gapCount" :warn="r.gapCount === 1" />
                <span v-else class="full-badge"><el-icon><CircleCheckFilled /></el-icon>已满编</span>
              </div>
            </div>
            <el-progress :percentage="r.rosterSize ? Math.round((r.confirmedCount / r.rosterSize) * 100) : 0" :stroke-width="8" />
            <div class="cap-reg-foot">
              <el-button type="primary" :icon="Edit" @click="editRegistration(r)">编辑报名与名单</el-button>
              <el-button @click="goRegs(r.seasonId)">查看报名列表</el-button>
            </div>
          </article>
        </div>
        <el-empty v-else description="你的战队还没有任何报名记录">
          <el-button type="primary" @click="router.push('/registrations')">前往报名中心</el-button>
        </el-empty>
      </template>

      <!-- ============ 运营：全局概览 ============ -->
      <template v-else-if="identity.isOperator">
        <div class="stat-grid">
          <div class="surface-card stat-card">
            <span class="stat-icon" style="background:var(--brand-soft);color:var(--brand)"><el-icon><Trophy /></el-icon></span>
            <div><div class="stat-value">{{ seasonStore.seasons.length }}</div><div class="stat-label">赛季活动</div></div>
          </div>
          <div class="surface-card stat-card">
            <span class="stat-icon" style="background:var(--info-soft);color:var(--info)"><el-icon><Tickets /></el-icon></span>
            <div><div class="stat-value">{{ allRegistrations.length }}</div><div class="stat-label">报名记录</div></div>
          </div>
          <div class="surface-card stat-card">
            <span class="stat-icon" style="background:var(--warning-soft);color:var(--warning)"><el-icon><Bell /></el-icon></span>
            <div><div class="stat-value">{{ pendingReview }}</div><div class="stat-label">待审核</div></div>
          </div>
          <div class="surface-card stat-card">
            <span class="stat-icon" style="background:var(--danger-soft);color:var(--danger)"><el-icon><WarningFilled /></el-icon></span>
            <div><div class="stat-value text-danger">{{ gapTeams }}</div><div class="stat-label">缺口战队</div></div>
          </div>
        </div>
        <section class="surface-card section-card quick-ops">
          <h2 class="block-title" style="margin-top:0"><span class="title-bar"></span>运营快捷操作</h2>
          <div class="quick-grid">
            <button class="quick-item" @click="goAdmin('season')">
              <span class="qi-icon" style="background:var(--brand-soft);color:var(--brand)"><el-icon><Plus /></el-icon></span>
              <span><b>创建 / 配置赛季</b><small>截止时间 · 段位门槛 · 分组规则</small></span>
              <el-icon class="qi-arrow"><ArrowRight /></el-icon>
            </button>
            <button class="quick-item" @click="goAdmin('review')">
              <span class="qi-icon" style="background:var(--success-soft);color:var(--success)"><el-icon><CircleCheck /></el-icon></span>
              <span><b>审核战队报名</b><small>通过 / 驳回，查看名单与缺口</small></span>
              <el-icon class="qi-arrow"><ArrowRight /></el-icon>
            </button>
            <button class="quick-item" @click="goAdmin('logs')">
              <span class="qi-icon" style="background:var(--warning-soft);color:var(--warning)"><el-icon><Document /></el-icon></span>
              <span><b>查看权限审计日志</b><small>越权 403 拦截均有记录</small></span>
              <el-icon class="qi-arrow"><ArrowRight /></el-icon>
            </button>
            <button class="quick-item" @click="router.push('/')">
              <span class="qi-icon" style="background:var(--info-soft);color:var(--info)"><el-icon><DataAnalysis /></el-icon></span>
              <span><b>查看赛季主页</b><small>积分榜与报名总览</small></span>
              <el-icon class="qi-arrow"><ArrowRight /></el-icon>
            </button>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onActivated, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Check, Edit, ArrowRight } from '@element-plus/icons-vue'
import { useIdentityStore } from '../stores/identity'
import { useViewStore } from '../stores/view'
import { useSeasonStore } from '../stores/season'
import { api } from '../api'
import { fmtDateTime, rankColor, avatarInitial, ROLE_META } from '../constants/meta'
import StatusTag from '../components/StatusTag.vue'
import GapBadge from '../components/GapBadge.vue'
import IdentitySwitcher from '../components/IdentitySwitcher.vue'

defineOptions({ name: 'PlayerCenter' })

const router = useRouter()
const identity = useIdentityStore()
const view = useViewStore()
const seasonStore = useSeasonStore()

const loading = ref(false)
const overview = ref(null)
const allRegistrations = ref([])
const confirmingId = ref(null)

const roleLabel = computed(() => ROLE_META[identity.role]?.label || '')
const avatarBg = computed(() => {
  const c = identity.current?.avatarColor
  return c ? `linear-gradient(135deg, ${c}, ${c}aa)` : 'var(--brand-gradient)'
})
const memberships = computed(() => overview.value?.memberships || [])
const myRegistrations = computed(() => overview.value?.registrations || [])
const pendingCount = computed(() => overview.value?.pendingConfirmCount ?? 0)
const pendingReview = computed(() => allRegistrations.value.filter((r) => r.status === 'submitted').length)
const gapTeams = computed(() => allRegistrations.value.filter((r) => r.gapCount > 0).length)

async function load() {
  loading.value = true
  try {
    if (!identity.loaded) await identity.fetchUsers().catch(() => {})
    overview.value = await api.myOverview()
    view.pendingConfirmCount = overview.value.pendingConfirmCount || 0
    if (identity.isOperator) {
      await seasonStore.fetchSeasons().catch(() => {})
      allRegistrations.value = await api.registrations()
    }
  } catch {
    /* 全局拦截器已提示 */
  } finally {
    loading.value = false
  }
}

async function confirm(m) {
  confirmingId.value = m.member.id
  try {
    await api.confirmMember(m.member.id)
    ElMessage.success(`「${m.member.playerName}」已确认参战，祝比赛顺利！`)
    await load()
  } catch { /* 403 等已提示 */ } finally {
    confirmingId.value = null
  }
}

async function unconfirm(m) {
  confirmingId.value = m.member.id
  try {
    await api.unconfirmMember(m.member.id)
    ElMessage.info('已撤回参战确认，可重新确认')
    await load()
  } catch { /* 已提示 */ } finally {
    confirmingId.value = null
  }
}

function editRegistration(r) {
  view.setRegFilter({ seasonId: r.seasonId })
  view.requestOpenDrawer(r.id)
  router.push('/registrations')
}
function goRegs(seasonId) {
  view.setRegFilter({ seasonId })
  router.push('/registrations')
}
function goAdmin(tab) {
  view.adminTab = tab
  router.push('/admin')
}

onMounted(load)
onActivated(load)
watch(() => identity.currentId, load)
</script>

<style scoped>
.title-icon {
  width: 38px; height: 38px; border-radius: var(--radius-md);
  display: inline-grid; place-items: center;
  background: var(--brand-gradient); color: #fff; font-size: 20px;
  box-shadow: var(--shadow-brand);
}
.profile-switch { width: 260px; flex: none; }
@media (max-width: 767px) { .profile-switch { width: 100%; } }
.mb-5 { margin-bottom: var(--space-5); }
.block-title {
  font-size: var(--fs-lg); font-weight: 800; margin: var(--space-6) 0 var(--space-4);
  display: flex; align-items: center; gap: 10px;
}
.title-bar { width: 4px; height: 18px; border-radius: var(--radius-pill); background: var(--brand-gradient); }
.info-chip {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 5px 12px; border-radius: var(--radius-pill);
  border: 1px solid var(--border-color); background: var(--bg-surface-2);
  font-size: var(--fs-xs); font-weight: 600; color: var(--text-2);
}
.rank-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.confirm-line { margin-top: 14px; }
.member-action { display: flex; flex-direction: column; align-items: stretch; gap: 8px; flex: none; min-width: 132px; }
@media (max-width: 640px) {
  .member-action { width: 100%; flex-direction: row; }
  .member-action .el-button { flex: 1; }
}
.cap-reg-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: var(--space-5); }
.cap-reg-card { padding: var(--space-5); display: flex; flex-direction: column; gap: var(--space-4); }
.cap-reg-top { display: flex; align-items: center; gap: 14px; }
.cap-reg-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.crs-item { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border-radius: var(--radius-md); background: var(--bg-surface-2); font-size: var(--fs-xs); color: var(--text-3); }
.crs-item b { font-size: var(--fs-md); }
.cap-reg-foot { display: flex; gap: var(--space-3); }
.cap-reg-foot .el-button { flex: 1; }
.quick-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: var(--space-3); }
.quick-item {
  display: flex; align-items: center; gap: 14px; text-align: left;
  padding: var(--space-4); border-radius: var(--radius-md);
  border: 1px solid var(--border-color); background: var(--bg-surface-2);
  cursor: pointer; color: var(--text-1);
  transition: border-color var(--dur-fast) ease, transform var(--dur-fast) ease;
}
.quick-item:hover { border-color: var(--brand); transform: translateY(-2px); }
.qi-icon { width: 44px; height: 44px; border-radius: var(--radius-md); display: grid; place-items: center; font-size: 22px; flex: none; }
.quick-item b { display: block; font-size: var(--fs-md); }
.quick-item small { color: var(--text-3); font-size: var(--fs-xs); display: block; margin-top: 2px; }
.qi-arrow { margin-left: auto; color: var(--text-3); }
@media (max-width: 640px) {
  .cap-reg-list { grid-template-columns: 1fr; }
  .quick-grid { grid-template-columns: 1fr; }
  .cap-reg-stats { grid-template-columns: 1fr 1fr; }
}
</style>
