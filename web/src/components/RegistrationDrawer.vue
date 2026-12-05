<template>
  <el-drawer
    v-model="visible"
    :size="bp.isMobile.value ? '100%' : '640px'"
    :title="drawerTitle"
    destroy-on-close
    class="reg-drawer"
  >
    <div class="drawer-body" v-if="season">
      <!-- 赛季规则提示 -->
      <div class="rule-hint">
        <el-icon><InfoFilled /></el-icon>
        <div>
          <strong>{{ season.name }}</strong>
          <span>报名截止 {{ fmtDateTime(season.registerDeadline) }} ｜ 段位门槛 {{ season.rankMinLabel }} 及以上 ｜
            名单 {{ season.minRoster }}–{{ season.maxRoster }} 人 ｜ {{ season.groupRuleLabel }}</span>
        </div>
      </div>

      <!-- ============ 可编辑表单（队长本人 / 运营） ============ -->
      <template v-if="editable">
        <el-form label-position="top" :model="form" class="reg-form">
          <div class="form-grid-2">
            <el-form-item label="分组" required>
              <el-select v-model="form.groupName" filterable allow-create default-first-option placeholder="选择或输入分组">
                <el-option v-for="g in groupOptions" :key="g" :label="g" :value="g" />
              </el-select>
            </el-form-item>
            <el-form-item label="报名状态（仅运营可改）" v-if="identity.isOperator && !createMode">
              <el-select v-model="form.status">
                <el-option v-for="(meta, key) in STATUS_META" :key="key" :label="meta.label" :value="key" />
              </el-select>
            </el-form-item>
            <el-form-item label="联系人">
              <el-input v-model="form.contact" placeholder="队长 / 联系人姓名" />
            </el-form-item>
            <el-form-item label="联系电话 / 即时通讯">
              <el-input v-model="form.contactPhone" placeholder="选填" />
            </el-form-item>
          </div>

          <el-form-item label="备注">
            <el-input v-model="form.remark" type="textarea" :rows="2" placeholder="选填：战队目标、特殊情况等" />
          </el-form-item>

          <div class="roster-head">
            <span class="section-title"><span class="title-bar"></span>队员名单</span>
            <div class="roster-head-right">
              <span class="count-pill" :class="gap > 0 ? 'text-warning' : 'text-success'">
                {{ namedCount }}/{{ season.minRoster }} 人
              </span>
              <el-button type="primary" plain size="small" :icon="Plus" @click="addRow">添加队员</el-button>
            </div>
          </div>

          <div v-if="gap > 0" class="gap-tip">
            <el-icon><WarningFilled /></el-icon>
            当前名单 {{ namedCount }} 人，距赛季最低 {{ season.minRoster }} 人还差
            <strong>{{ gap }} 人</strong>，保存后列表将标出缺口人数。
          </div>
          <div v-else-if="namedCount > season.maxRoster" class="gap-tip is-over">
            <el-icon><WarningFilled /></el-icon>
            当前 {{ namedCount }} 人，超过上限 {{ season.maxRoster }} 人，请删减。
          </div>
          <div v-else class="full-tip">
            <el-icon><CircleCheckFilled /></el-icon>
            名单人数满足赛季要求。队员可在「个人中心」确认参战。
          </div>

          <div class="roster-editor">
            <div v-for="(row, idx) in form.roster" :key="row._key" class="roster-row">
              <el-input v-model="row.playerName" placeholder="队员昵称 *" size="default" />
              <el-input v-model="row.gameId" placeholder="游戏 ID" size="default" />
              <el-select v-model="row.rank" placeholder="段位" size="default">
                <el-option v-for="r in RANK_OPTIONS" :key="r.value" :label="r.label" :value="r.value">
                  <span class="rank-dot" :style="{ background: r.color }"></span>{{ r.label }}
                </el-option>
              </el-select>
              <el-select v-model="row.position" placeholder="位置" size="default">
                <el-option v-for="p in POSITION_OPTIONS" :key="p.value" :label="p.label" :value="p.value" />
              </el-select>
              <el-button
                class="roster-del"
                type="danger"
                text
                :icon="Delete"
                :disabled="form.roster.length <= 1"
                @click="removeRow(idx)"
              />
            </div>
          </div>
        </el-form>
      </template>

      <!-- ============ 只读名单（其他队长 / 队员查看） ============ -->
      <template v-else-if="registration">
        <div class="readonly-meta">
          <div class="rm-item"><span>分组</span><el-tag size="small">{{ registration.groupName || '未分组' }}</el-tag></div>
          <div class="rm-item"><span>状态</span><StatusTag :status="registration.status" /></div>
          <div class="rm-item"><span>联系人</span><b>{{ registration.contact || '—' }}</b></div>
          <div class="rm-item"><span>名单人数</span>
            <b class="count-pill">{{ registration.rosterSize }}/{{ registration.minRoster }}</b>
            <GapBadge v-if="registration.gapCount > 0" :gap="registration.gapCount" />
            <span v-else class="full-badge"><el-icon><CircleCheckFilled /></el-icon>满编</span>
          </div>
        </div>
        <el-input v-model="registration.remark" type="textarea" :rows="2" readonly class="remark-readonly" />

        <div class="roster-head">
          <span class="section-title"><span class="title-bar"></span>队员名单（{{ registration.roster.length }}）</span>
          <span class="text-3" style="font-size:12px">参战确认 {{ registration.confirmedCount }}/{{ registration.rosterSize }}</span>
        </div>
        <div class="roster-readonly">
          <div v-for="m in registration.roster" :key="m.id" class="roster-readonly-item">
            <span class="team-logo is-sm" :style="{ background: rankColor(m.rank) }">{{ m.playerName.slice(0, 1) }}</span>
            <span class="rr-main">
              <span class="rr-name">{{ m.playerName }}
                <span class="rank-chip" :style="{ color: rankColor(m.rank), borderColor: rankColor(m.rank) + '55' }">{{ m.rankLabel }}</span>
                <span class="pos-chip">{{ m.positionLabel }}</span>
              </span>
              <span class="rr-sub">{{ m.gameId || '未填写游戏 ID' }}</span>
            </span>
            <span class="confirm-dot" :class="m.confirmed ? 'yes' : 'no'">
              <el-icon><component :is="m.confirmed ? 'CircleCheckFilled' : 'Clock'" /></el-icon>
              {{ m.confirmed ? '已确认' : '待确认' }}
            </span>
          </div>
        </div>

        <!-- 越权演示：当前队长不是该战队队长，真实调用会被服务端 403 拒绝并弹提示 -->
        <div v-if="identity.isCaptain && !editable" class="demo-403-hint">
          <el-icon><Lock /></el-icon>
          <div>
            当前身份是 <b>{{ identity.current?.name }}（{{ identity.current?.team?.name }}）</b>，
            无权修改「{{ registration.team?.name }}」的报名。
            <el-button link type="warning" size="small" :loading="demoLoading" @click="runForbiddenDemo">
              点此发起一次越权保存（接口将返回 403 并弹出提示）
            </el-button>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <div class="drawer-foot">
        <el-button @click="visible = false">关闭</el-button>
        <template v-if="editable">
          <el-button :loading="saving" @click="save('draft')" v-if="createMode || form.status === 'draft'">
            保存草稿
          </el-button>
          <el-button type="primary" :loading="saving" @click="save(form.status || 'submitted')">
            {{ createMode ? '提交报名' : '保存修改' }}
          </el-button>
        </template>
      </div>
    </template>
  </el-drawer>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus, Delete } from '@element-plus/icons-vue'
import { useBreakpoint } from '../composables/useBreakpoint'
import { useIdentityStore } from '../stores/identity'
import { api } from '../api'
import {
  RANK_OPTIONS, POSITION_OPTIONS, REG_STATUS_META as STATUS_META,
  fmtDateTime, rankColor,
} from '../constants/meta'
import StatusTag from './StatusTag.vue'
import GapBadge from './GapBadge.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  season: { type: Object, default: null },
  registration: { type: Object, default: null },
  createMode: { type: Boolean, default: false },
  groupOptions: { type: Array, default: () => ['S组', 'A组', 'B组'] },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const bp = useBreakpoint()
const identity = useIdentityStore()

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
})

const saving = ref(false)
const demoLoading = ref(false)
const form = reactive({ groupName: '', contact: '', contactPhone: '', remark: '', status: 'submitted', roster: [] })
let rowSeq = 0

const editable = computed(() => {
  if (props.createMode) return identity.isCaptain && !!identity.current?.team
  if (!props.registration) return false
  return identity.canManageRegistration(props.registration)
})

const drawerTitle = computed(() => {
  if (props.createMode) return '战队报名 · 提交队员名单'
  return props.registration ? `报名详情 · ${props.registration.team?.name || ''}` : '报名详情'
})

const namedCount = computed(() => form.roster.filter((r) => (r.playerName || '').trim()).length)
const gap = computed(() => Math.max(0, (props.season?.minRoster || 5) - namedCount.value))

function blankRow(rank) {
  rowSeq += 1
  return { _key: `r${rowSeq}`, id: null, userId: null, playerName: '', gameId: '', rank: rank || props.season?.rankMin || 'gold', position: 'sub', confirmed: false }
}
function addRow() {
  if (form.roster.length >= (props.season?.maxRoster || 8)) {
    ElMessage.warning(`单队名单上限 ${props.season?.maxRoster || 8} 人`)
    return
  }
  form.roster.push(blankRow())
}
function removeRow(idx) {
  form.roster.splice(idx, 1)
}

function initForm() {
  if (props.createMode) {
    form.groupName = props.groupOptions[0] || 'A组'
    form.contact = identity.current?.name || ''
    form.contactPhone = ''
    form.remark = ''
    form.status = 'submitted'
    form.roster = Array.from({ length: props.season?.minRoster || 5 }, () => blankRow())
  } else if (props.registration) {
    const r = props.registration
    form.groupName = r.groupName || ''
    form.contact = r.contact || ''
    form.contactPhone = r.contactPhone || ''
    form.remark = r.remark || ''
    form.status = r.status || 'submitted'
    form.roster = (r.roster || []).map((m) => ({
      _key: `e${m.id}`, id: m.id, userId: m.userId, playerName: m.playerName, gameId: m.gameId,
      rank: m.rank, position: m.position, confirmed: m.confirmed,
    }))
  }
}

watch(() => props.modelValue, (open) => {
  if (open) initForm()
}, { immediate: true })
watch(() => props.registration, () => { if (props.modelValue && !props.createMode) initForm() })

function buildPayload(status) {
  const roster = form.roster
    .filter((r) => (r.playerName || '').trim())
    .map((r) => ({
      id: r.id || undefined,
      userId: r.userId || undefined,
      playerName: r.playerName.trim(),
      gameId: (r.gameId || '').trim(),
      rank: r.rank,
      position: r.position,
      confirmed: !!r.confirmed,
    }))
  const payload = {
    groupName: form.groupName,
    contact: form.contact,
    contactPhone: form.contactPhone,
    remark: form.remark,
    roster,
  }
  if (status) payload.status = status
  return payload
}

async function save(status) {
  if (!form.groupName?.trim()) { ElMessage.warning('请选择或填写分组'); return }
  const payload = buildPayload(status)
  if (!payload.roster.length) { ElMessage.warning('请至少填写一名队员（昵称必填）'); return }
  saving.value = true
  try {
    let saved
    if (props.createMode) {
      saved = await api.createRegistration({ seasonId: props.season.id, ...payload })
      ElMessage.success('报名已提交，可在报名中心查看审核状态')
    } else {
      saved = await api.updateRegistration(props.registration.id, payload)
      ElMessage.success('报名与名单已保存')
    }
    emit('saved', saved)
    visible.value = false
  } catch {
    // 403/400 等错误已由 axios 拦截器统一弹提示
  } finally {
    saving.value = false
  }
}

async function runForbiddenDemo() {
  demoLoading.value = true
  try {
    // 以当前（非归属队长）身份调用真实更新接口；服务端返回 403，拦截器弹出提示
    await api.updateRegistration(props.registration.id, { remark: '越权演示尝试' })
  } catch {
    /* 提示已由全局拦截器展示 */
  } finally {
    demoLoading.value = false
  }
}
</script>

<style scoped>
.drawer-body { display: flex; flex-direction: column; gap: var(--space-4); }
.rule-hint {
  display: flex; gap: 10px; align-items: flex-start;
  padding: 12px 14px; border-radius: var(--radius-md);
  background: var(--brand-gradient-soft);
  border: 1px solid var(--brand-soft-strong);
  color: var(--text-2); font-size: var(--fs-xs); line-height: 1.7;
}
.rule-hint .el-icon { color: var(--brand); font-size: 18px; margin-top: 2px; flex: none; }
.rule-hint strong { color: var(--text-1); display: block; font-size: var(--fs-sm); }
.form-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 var(--space-3); }
@media (max-width: 640px) { .form-grid-2 { grid-template-columns: 1fr; } }
.reg-form :deep(.el-form-item) { margin-bottom: var(--space-4); }
.roster-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin: var(--space-2) 0 var(--space-3); }
.roster-head-right { display: flex; align-items: center; gap: var(--space-3); }
.gap-tip {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  padding: 10px 14px; border-radius: var(--radius-md);
  background: var(--warning-soft); color: var(--warning);
  font-size: var(--fs-sm); font-weight: 600;
}
.gap-tip.is-over { background: var(--danger-soft); color: var(--danger); }
.full-tip {
  display: flex; align-items: center; gap: 6px;
  padding: 10px 14px; border-radius: var(--radius-md);
  background: var(--success-soft); color: var(--success);
  font-size: var(--fs-sm); font-weight: 600;
}
.rank-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; }
.readonly-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 16px; padding: 14px; border: 1px solid var(--border-color); border-radius: var(--radius-md); background: var(--bg-surface-2); }
.rm-item { display: flex; align-items: center; gap: 8px; font-size: var(--fs-sm); color: var(--text-2); flex-wrap: wrap; }
.rm-item span:first-child { color: var(--text-3); flex: none; }
.remark-readonly :deep(.el-textarea__inner) { color: var(--text-2); background: var(--bg-surface-2); }
.rank-chip, .pos-chip {
  font-size: 10px; font-weight: 700; padding: 1px 7px; border-radius: var(--radius-pill);
  border: 1px solid; margin-left: 6px; vertical-align: 1px;
}
.pos-chip { color: var(--text-2); border-color: var(--border-color-strong); }
.drawer-foot { width: 100%; }
</style>
