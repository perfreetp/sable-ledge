<template>
  <div class="season-home" v-loading="loading">
    <!-- 页面头：标题 + 赛季切换 -->
    <div class="page-head">
      <div>
        <h1 class="page-title">
          <span class="title-icon"><el-icon><Trophy /></el-icon></span>
          赛季主页
        </h1>
        <p class="page-desc">公会赛季活动总览：报名配置、战队积分榜与报名缺口一目了然。</p>
      </div>
      <div class="page-head-actions">
        <el-select
          :model-value="view.homeSeasonId"
          class="season-switch"
          @update:model-value="onSwitchSeason"
        >
          <el-option v-for="s in seasonStore.seasons" :key="s.id" :value="s.id" :label="`${s.name}（${s.code}）`">
            <span>{{ s.name }}</span>
            <StatusTag :status="s.status" kind="season" style="float:right" />
          </el-option>
        </el-select>
        <el-button type="primary" :icon="ArrowRight" @click="goRegistrations()">进入报名中心</el-button>
      </div>
    </div>

    <template v-if="season">
      <!-- ============ 赛季 Hero ============ -->
      <section class="season-hero" :style="heroStyle">
        <div class="hero-code">
          <el-icon><Medal /></el-icon>
          {{ season.code }} · {{ season.groupRuleLabel.includes('段位') ? 'RANK TIER SEASON' : 'GUILD SEASON' }}
          <StatusTag :status="season.status" kind="season" effect="dark" />
        </div>
        <h2 class="hero-title">{{ season.name }}</h2>
        <p class="hero-desc">{{ season.description }}</p>

        <div v-if="cd && !cd.ended" class="hero-countdown">
          <div class="count-unit"><span class="count-num">{{ cd.days }}</span><span class="count-label">天</span></div>
          <div class="count-unit"><span class="count-num">{{ String(cd.hours).padStart(2, '0') }}</span><span class="count-label">时</span></div>
          <div class="count-unit"><span class="count-num">{{ String(cd.minutes).padStart(2, '0') }}</span><span class="count-label">分</span></div>
          <div class="count-unit"><span class="count-num">{{ String(cd.seconds).padStart(2, '0') }}</span><span class="count-label">秒</span></div>
          <div class="count-unit countdown-text"><span class="count-num" style="font-size:13px;padding-top:6px">{{ cd.text }}</span></div>
        </div>
        <div v-else class="hero-countdown">
          <div class="count-unit"><span class="count-num" style="font-size:16px;padding:4px 8px">报名已截止</span></div>
        </div>

        <div class="hero-chips">
          <div class="hero-chip">
            <el-icon :size="20"><Calendar /></el-icon>
            <span><span class="chip-label">报名截止</span><span class="chip-value">{{ fmtDateTime(season.registerDeadline) }}</span></span>
          </div>
          <div class="hero-chip">
            <el-icon :size="20"><Rank /></el-icon>
            <span><span class="chip-label">段位门槛</span><span class="chip-value">{{ season.rankMinLabel }} 及以上</span></span>
          </div>
          <div class="hero-chip">
            <el-icon :size="20"><UserFilled /></el-icon>
            <span><span class="chip-label">名单人数</span><span class="chip-value">{{ season.minRoster }}–{{ season.maxRoster }} 人/队</span></span>
          </div>
          <div class="hero-chip">
            <el-icon :size="20"><GoldMedal /></el-icon>
            <span><span class="chip-label">奖金池</span><span class="chip-value">¥ {{ season.prizePool.toLocaleString() }}</span></span>
          </div>
        </div>

        <div class="hero-actions">
          <button class="hero-btn-light" @click="scrollToStandings">查看战队积分榜</button>
          <button class="hero-btn-ghost" @click="goRegistrations()">查看报名表 / 报名</button>
        </div>
      </section>

      <!-- ============ 指标卡 ============ -->
      <div class="stat-grid">
        <div class="surface-card stat-card">
          <span class="stat-icon" style="background:var(--brand-soft);color:var(--brand)"><el-icon><Flag /></el-icon></span>
          <div><div class="stat-value">{{ season.teamCount || regs.length }}</div><div class="stat-label">参赛战队（已报名）</div></div>
        </div>
        <div class="surface-card stat-card">
          <span class="stat-icon" style="background:var(--info-soft);color:var(--info)"><el-icon><UserFilled /></el-icon></span>
          <div><div class="stat-value">{{ totalMembers }}</div><div class="stat-label">报名队员人次</div></div>
        </div>
        <div class="surface-card stat-card">
          <span class="stat-icon" style="background:var(--warning-soft);color:var(--warning)"><el-icon><Clock /></el-icon></span>
          <div><div class="stat-value">{{ unconfirmedCount }}</div><div class="stat-label">待确认参战队员</div></div>
        </div>
        <div class="surface-card stat-card">
          <span class="stat-icon" style="background:var(--success-soft);color:var(--success)"><el-icon><Money /></el-icon></span>
          <div><div class="stat-value">¥{{ (season.prizePool / 10000).toFixed(1) }}万</div><div class="stat-label">赛季奖金池</div></div>
        </div>
      </div>

      <!-- ============ 两栏：积分榜 + 侧栏 ============ -->
      <div class="home-grid">
        <!-- 积分榜 -->
        <section class="surface-card section-card" id="standings-panel" ref="standingsRef">
          <div class="section-head">
            <div>
              <div class="section-title"><span class="title-bar"></span>战队积分榜</div>
              <div class="section-sub">{{ season.name }} · 积分 = 胜场 × 3，排名按积分/胜负</div>
            </div>
            <el-button text type="primary" @click="goRegistrations()">报名情况 <el-icon><ArrowRight /></el-icon></el-button>
          </div>

          <!-- 桌面 / 平板：完整表格，窄于容器时横向滚动 -->
          <div class="table-scroll" v-if="!bp.isMobile.value">
            <el-table :data="standings" stripe :show-overflow-tooltip="false" v-loading="standingsLoading">
              <el-table-column label="排名" width="72" align="center">
                <template #default="{ row }">
                  <span class="rank-badge" :class="`rank-${row.rankNo}`">{{ row.rankNo }}</span>
                </template>
              </el-table-column>
              <el-table-column label="战队" min-width="220">
                <template #default="{ row }">
                  <div class="team-cell">
                    <span class="team-logo" :style="{ background: row.team?.logoColor || 'var(--brand-gradient)' }">{{ row.team?.tag }}</span>
                    <div class="team-meta">
                      <div class="team-name">{{ row.team?.name }}</div>
                      <div class="team-tag">{{ row.team?.tag }} · {{ row.team?.motto }}</div>
                    </div>
                  </div>
                </template>
              </el-table-column>
              <el-table-column prop="points" label="积分" width="86" align="center">
                <template #default="{ row }"><span class="points-num">{{ row.points }}</span></template>
              </el-table-column>
              <el-table-column prop="wins" label="胜" width="64" align="center" />
              <el-table-column prop="losses" label="负" width="64" align="center" />
              <el-table-column label="胜率" min-width="130">
                <template #default="{ row }">
                  <div class="winrate-cell">
                    <el-progress :percentage="row.winRate" :stroke-width="7" :show-text="false" color="var(--brand)" />
                    <span class="t-num">{{ row.winRate }}%</span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="连胜/负" width="104" align="center">
                <template #default="{ row }">
                  <span v-if="row.streak > 0" class="streak-up">{{ row.streak }} 连胜</span>
                  <span v-else-if="row.streak < 0" class="streak-down">{{ -row.streak }} 连负</span>
                  <span v-else class="text-3">—</span>
                </template>
              </el-table-column>
              <el-table-column label="净胜" width="80" align="center">
                <template #default="{ row }">
                  <span :class="row.goalsFor - row.goalsAgainst >= 0 ? 'text-success' : 'text-danger'">
                    {{ row.goalsFor - row.goalsAgainst > 0 ? '+' : '' }}{{ row.goalsFor - row.goalsAgainst }}
                  </span>
                </template>
              </el-table-column>
            </el-table>
            <el-empty v-if="!standingsLoading && !standings.length" description="本赛季暂无积分榜数据" />
          </div>

          <!-- 手机：两列卡片 -->
          <div class="standings-cards" v-else v-loading="standingsLoading">
            <div v-for="s in standings" :key="s.teamId" class="stand-card" :class="`is-top${s.rankNo}`">
              <span class="stand-rank">{{ s.rankNo }}</span>
              <div class="stand-team">
                <span class="team-logo is-sm" :style="{ background: s.team?.logoColor || 'var(--brand-gradient)' }">{{ s.team?.tag }}</span>
                <span class="team-name">{{ s.team?.name }}</span>
              </div>
              <div class="stand-points">
                <span class="num">{{ s.points }}</span><span class="unit">积分</span>
              </div>
              <div class="stand-meta">
                <span>{{ s.wins }}胜 {{ s.losses }}负</span>
                <span v-if="s.streak > 0" class="streak-up">{{ s.streak }}连胜</span>
                <span v-else-if="s.streak < 0" class="streak-down">{{ -s.streak }}连负</span>
              </div>
            </div>
            <el-empty v-if="!standingsLoading && !standings.length" description="暂无积分榜" :image-size="80" />
          </div>
        </section>

        <!-- 右侧栏 -->
        <aside class="home-side">
          <!-- 我的参战 -->
          <section class="surface-card section-card my-card">
            <div class="section-head" style="margin-bottom:var(--space-4)">
              <div class="section-title"><span class="title-bar"></span>我的参战</div>
              <span class="identity-pill">{{ identity.current?.name }} · {{ roleLabel }}</span>
            </div>

            <!-- 运营 -->
            <div v-if="identity.isOperator" class="my-panel">
              <p class="text-2" style="font-size:13px;margin-bottom:14px">你当前以公会运营身份查看，可创建赛季、配置截止时间/段位门槛/分组规则并审核报名。</p>
              <el-button type="primary" style="width:100%" @click="router.push('/admin')">进入运营台</el-button>
            </div>

            <!-- 队长 -->
            <div v-else-if="identity.isCaptain" class="my-panel">
              <template v-if="myReg">
                <div class="my-reg-team">
                  <span class="team-logo is-lg" :style="{ background: myReg.team?.logoColor }">{{ myReg.team?.tag }}</span>
                  <div>
                    <div class="team-name" style="font-size:16px">{{ myReg.team?.name }}</div>
                    <div class="team-tag">{{ myReg.groupName }} · <StatusTag :status="myReg.status" /></div>
                  </div>
                </div>
                <div class="my-progress">
                  <div class="mp-row"><span>名单人数</span><b class="count-pill">{{ myReg.rosterSize }}/{{ myReg.minRoster }}</b>
                    <GapBadge v-if="myReg.gapCount > 0" :gap="myReg.gapCount" /></div>
                  <div class="mp-row"><span>队员确认</span><b class="count-pill">{{ myReg.confirmedCount }}/{{ myReg.rosterSize }}</b></div>
                </div>
                <el-button type="primary" style="width:100%" @click="manageMyReg">管理报名与名单</el-button>
              </template>
              <template v-else>
                <p class="text-2" style="font-size:13px;margin-bottom:14px">你的战队「{{ identity.current?.team?.name || '未绑定' }}」尚未报名本赛季。</p>
                <el-button type="primary" style="width:100%" @click="goRegistrations()">前往报名</el-button>
              </template>
            </div>

            <!-- 队员 -->
            <div v-else-if="identity.isMember" class="my-panel">
              <template v-if="myMembership">
                <div class="my-reg-team">
                  <span class="team-logo is-lg" :style="{ background: myMembership.team?.logoColor }">{{ myMembership.team?.tag }}</span>
                  <div>
                    <div class="team-name" style="font-size:16px">{{ myMembership.team?.name }}</div>
                    <div class="team-tag">{{ myMembership.groupName }} · {{ myMembership.member.positionLabel }} · {{ myMembership.member.rankLabel }}</div>
                  </div>
                </div>
                <div style="margin:12px 0">
                  <el-tag :type="myMembership.member.confirmed ? 'success' : 'warning'" size="large" effect="light">
                    {{ myMembership.member.confirmed ? '✓ 你已确认参战' : '你尚未确认参战' }}
                  </el-tag>
                </div>
                <el-button type="primary" style="width:100%" @click="router.push('/me')">前往个人页确认</el-button>
              </template>
              <template v-else>
                <p class="text-2" style="font-size:13px;margin-bottom:14px">暂未在本赛季名单中找到你，请联系队长将你加入名单。</p>
                <el-button style="width:100%" @click="router.push('/me')">打开个人中心</el-button>
              </template>
            </div>
          </section>

          <!-- 赛季配置 -->
          <section class="surface-card section-card">
            <div class="section-head" style="margin-bottom:var(--space-2)">
              <div class="section-title"><span class="title-bar"></span>赛季配置</div>
            </div>
            <div class="config-list">
              <div class="config-row"><span class="cfg-label">报名截止</span><span class="cfg-value">{{ fmtDateTime(season.registerDeadline) }}</span></div>
              <div class="config-row"><span class="cfg-label">赛季周期</span><span class="cfg-value">{{ fmtDate(season.startAt) }} ~ {{ fmtDate(season.endAt) }}</span></div>
              <div class="config-row"><span class="cfg-label">段位门槛</span><span class="cfg-value">{{ season.rankMinLabel }} 及以上</span></div>
              <div class="config-row"><span class="cfg-label">分组规则</span><span class="cfg-value">{{ season.groupRuleLabel }}</span></div>
              <div class="config-row"><span class="cfg-label">名单规模</span><span class="cfg-value">{{ season.minRoster }}–{{ season.maxRoster }} 人/队</span></div>
              <div class="config-row"><span class="cfg-label">奖金池</span><span class="cfg-value text-brand">¥ {{ season.prizePool.toLocaleString() }}</span></div>
            </div>
          </section>

          <!-- 报名缺口提醒 -->
          <section class="surface-card section-card">
            <div class="section-head" style="margin-bottom:var(--space-3)">
              <div class="section-title"><span class="title-bar"></span>报名缺口提醒</div>
              <el-button text type="primary" @click="goRegistrations({ gapOnly: true })">全部</el-button>
            </div>
            <div v-if="gapTeams.length" class="gap-list">
              <div v-for="r in gapTeams" :key="r.id" class="gap-list-item" @click="openReg(r)">
                <span class="team-logo is-sm" :style="{ background: r.team?.logoColor }">{{ r.team?.tag }}</span>
                <span class="gap-team-name">{{ r.team?.name }}</span>
                <GapBadge :gap="r.gapCount" :warn="r.gapCount === 1" />
              </div>
            </div>
            <el-empty v-else description="所有战队名单均已满编" :image-size="72" />
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onActivated, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight } from '@element-plus/icons-vue'
import { useBreakpoint } from '../composables/useBreakpoint'
import { useSeasonStore } from '../stores/season'
import { useViewStore } from '../stores/view'
import { useIdentityStore } from '../stores/identity'
import { api } from '../api'
import { countdown, fmtDateTime, fmtDate, ROLE_META } from '../constants/meta'
import StatusTag from '../components/StatusTag.vue'
import GapBadge from '../components/GapBadge.vue'

defineOptions({ name: 'SeasonHome' })

const router = useRouter()
const bp = useBreakpoint()
const seasonStore = useSeasonStore()
const view = useViewStore()
const identity = useIdentityStore()

const loading = ref(false)
const standingsLoading = ref(false)
const standings = ref([])
const regs = ref([])
const overview = ref(null)
const standingsRef = ref(null)
const tick = ref(Date.now())
let timer = null

const season = computed(() => seasonStore.seasons.find((s) => s.id === view.homeSeasonId) || seasonStore.current)
const cd = computed(() => season.value ? countdown(season.value.registerDeadline, tick.value) : null)
const roleLabel = computed(() => ROLE_META[identity.role]?.label || '')

const heroStyle = computed(() => {
  const c = season.value?.coverColor || '#7c6cff'
  return { '--hero-bg': `linear-gradient(135deg, ${c} 0%, color-mix(in srgb, ${c} 52%, #14162e) 100%)` }
})

const totalMembers = computed(() => regs.value.reduce((sum, r) => sum + r.rosterSize, 0))
const unconfirmedCount = computed(() => regs.value.reduce((sum, r) => sum + (r.rosterSize - r.confirmedCount), 0))
const gapTeams = computed(() => regs.value.filter((r) => r.gapCount > 0).sort((a, b) => b.gapCount - a.gapCount).slice(0, 5))

const myReg = computed(() => {
  if (!identity.isCaptain) return null
  return regs.value.find((r) => r.captainId === identity.currentId || r.teamId === identity.current?.team?.id) || null
})
const myMembership = computed(() => {
  if (!identity.isMember || !overview.value) return null
  return overview.value.memberships.find((m) => m.seasonId === view.homeSeasonId) || null
})

async function loadAll() {
  loading.value = true
  try {
    await seasonStore.fetchSeasons()
    if (!seasonStore.seasons.some((s) => s.id === view.homeSeasonId)) {
      view.homeSeasonId = seasonStore.openSeason?.id || seasonStore.seasons[0]?.id || ''
    }
    const sid = view.homeSeasonId
    if (!sid) return
    standingsLoading.value = true
    const [st, rg] = await Promise.allSettled([
      api.standings(sid),
      api.registrations({ seasonId: sid }),
    ])
    if (st.status === 'fulfilled') standings.value = st.value
    if (rg.status === 'fulfilled') regs.value = rg.value
    if (identity.isMember) {
      api.myOverview().then((ov) => { overview.value = ov; view.pendingConfirmCount = ov.pendingConfirmCount }).catch(() => {})
    } else {
      overview.value = null
    }
  } finally {
    loading.value = false
    standingsLoading.value = false
  }
}

function onSwitchSeason(id) {
  view.homeSeasonId = id
  seasonStore.setCurrent(id)
}

function goRegistrations(patch = {}) {
  view.setRegFilter({ seasonId: view.homeSeasonId, ...patch })
  router.push('/registrations')
}

function openReg(r) {
  view.setRegFilter({ seasonId: view.homeSeasonId })
  view.requestOpenDrawer(r.id)
  router.push('/registrations')
}

function manageMyReg() {
  if (myReg.value) {
    view.setRegFilter({ seasonId: view.homeSeasonId })
    view.requestOpenDrawer(myReg.value.id)
    router.push('/registrations')
  } else {
    goRegistrations()
  }
}

function scrollToStandings() {
  standingsRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

onActivated(loadAll)
watch(() => view.homeSeasonId, loadAll)
watch(() => identity.currentId, loadAll)

timer = setInterval(() => { tick.value = Date.now() }, 1000)
onUnmounted(() => clearInterval(timer))
</script>

<style scoped>
.title-icon {
  width: 38px; height: 38px; border-radius: var(--radius-md);
  display: inline-grid; place-items: center;
  background: var(--brand-gradient); color: #fff; font-size: 20px;
  box-shadow: var(--shadow-brand);
}
.season-switch { width: 300px; }
@media (max-width: 640px) { .season-switch { width: 100%; } .page-head-actions { width: 100%; } .page-head-actions .el-button { flex: 1; } }

.rank-badge {
  display: inline-grid; place-items: center;
  width: 30px; height: 30px; border-radius: var(--radius-sm);
  font-family: var(--font-family-num); font-weight: 800; font-size: var(--fs-md);
  background: var(--bg-surface-2); color: var(--text-2);
}
.rank-badge.rank-1 { background: linear-gradient(135deg, #ffd66b, #f5a623); color: #4a2c00; box-shadow: 0 6px 16px -6px rgba(245, 166, 35, .7); }
.rank-badge.rank-2 { background: linear-gradient(135deg, #e6ebff, #b9c4e8); color: #33406b; }
.rank-badge.rank-3 { background: linear-gradient(135deg, #f0b48a, #d97b3f); color: #4a2410; }
.points-num { font-size: var(--fs-lg); font-weight: 800; font-family: var(--font-family-num); color: var(--brand); }
.team-cell { display: flex; align-items: center; gap: 12px; min-width: 0; }
.winrate-cell { display: flex; align-items: center; gap: 10px; }
.winrate-cell .el-progress { flex: 1; min-width: 60px; }
.winrate-cell .t-num { font-size: var(--fs-xs); color: var(--text-2); width: 40px; text-align: right; }

.my-panel :deep(.el-button) { margin-top: 4px; }
.my-reg-team { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; }
.my-progress { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
.mp-row { display: flex; align-items: center; gap: 10px; font-size: var(--fs-sm); color: var(--text-2); }
.mp-row b { margin-left: auto; }
.gap-list { display: flex; flex-direction: column; gap: 4px; }
.gap-list-item {
  display: flex; align-items: center; gap: 10px;
  padding: 8px 10px; border-radius: var(--radius-md); cursor: pointer;
  transition: background var(--dur-fast) ease;
}
.gap-list-item:hover { background: var(--bg-hover); }
.gap-team-name { font-size: var(--fs-sm); font-weight: 700; color: var(--text-1); flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.countdown-text { display: flex; align-items: center; }
.countdown-text .count-num { font-size: 12px !important; font-family: var(--font-family-num); white-space: nowrap; }
/* 手机端数字倒计时盒已足够，隐藏冗余文字芯片，避免被 Hero overflow 裁切 */
@media (max-width: 767.98px) {
  .countdown-text { display: none !important; }
  .hero-countdown .count-unit { flex: 1; min-width: 0; }
}
:deep(.el-table) { font-size: var(--fs-sm); }
</style>
