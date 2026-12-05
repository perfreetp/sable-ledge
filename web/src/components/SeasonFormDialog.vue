<template>
  <el-dialog
    v-model="visible"
    :title="isEdit ? '编辑赛季配置' : '创建赛季活动'"
    width="680px"
    :close-on-click-modal="false"
    destroy-on-close
    class="season-dialog"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top" v-loading="saving">
      <div class="sd-grid">
        <el-form-item label="赛季名称" prop="name" class="sd-col-2">
          <el-input v-model="form.name" placeholder="例如：第八赛季 · 冬焰杯" maxlength="40" show-word-limit />
        </el-form-item>
        <el-form-item label="赛季代号">
          <el-input v-model="form.code" placeholder="例如：S8-WINTER" />
        </el-form-item>
        <el-form-item label="赛季状态">
          <el-select v-model="form.status" style="width:100%">
            <el-option label="未发布（草稿）" value="draft" />
            <el-option label="报名中" value="open" />
            <el-option label="报名截止" value="closed" />
            <el-option label="已结束" value="finished" />
          </el-select>
        </el-form-item>

        <el-form-item label="报名截止时间（队长提交/修改冻结点）" prop="registerDeadline">
          <el-date-picker
            v-model="form.registerDeadline"
            type="datetime"
            placeholder="选择截止日期与时间"
            format="YYYY-MM-DD HH:mm"
            value-format="YYYY-MM-DDTHH:mm"
            :disabled-date="disabledPastDate"
            style="width:100%"
          />
        </el-form-item>
        <el-form-item label="参赛段位门槛">
          <el-select v-model="form.rankMin" style="width:100%">
            <el-option v-for="r in RANK_OPTIONS" :key="r.value" :value="r.value" :label="`${r.label} 及以上`">
              <span class="rank-dot" :style="{ background: r.color }"></span>{{ r.label }} 及以上
            </el-option>
          </el-select>
        </el-form-item>

        <el-form-item label="开赛时间" prop="startAt">
          <el-date-picker v-model="form.startAt" type="datetime" placeholder="选填" format="YYYY-MM-DD HH:mm"
            value-format="YYYY-MM-DDTHH:mm" style="width:100%" />
        </el-form-item>
        <el-form-item label="收官时间">
          <el-date-picker v-model="form.endAt" type="datetime" placeholder="选填" format="YYYY-MM-DD HH:mm"
            value-format="YYYY-MM-DDTHH:mm" style="width:100%" />
        </el-form-item>

        <el-form-item label="分组规则" class="sd-col-2">
          <el-radio-group v-model="form.groupRule" @change="onRuleChange" class="rule-radios">
            <el-radio v-for="g in GROUP_RULE_OPTIONS" :key="g.value" :value="g.value" border size="large">
              {{ g.label }}
            </el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="分组规则说明（展示给队长与队员）" class="sd-col-2">
          <el-input v-model="form.groupRuleLabel" type="textarea" :rows="2" maxlength="120" show-word-limit
            placeholder="例如：按段位区间分组，钻石及以上入 S 组，黄金/铂金入 A 组" />
        </el-form-item>

        <el-form-item label="每队最少人数" prop="minRoster">
          <el-input-number v-model="form.minRoster" :min="3" :max="12" :step="1" controls-position="right" style="width:100%" />
        </el-form-item>
        <el-form-item label="每队最多人数" prop="maxRoster">
          <el-input-number v-model="form.maxRoster" :min="3" :max="12" :step="1" controls-position="right" style="width:100%" />
        </el-form-item>
        <el-form-item label="奖金池（元）">
          <el-input-number v-model="form.prizePool" :min="0" :step="5000" controls-position="right" style="width:100%" />
        </el-form-item>
        <el-form-item label="主题色">
          <div class="color-swatches">
            <button
              v-for="c in COVER_COLORS"
              :key="c"
              type="button"
              class="color-swatch"
              :class="{ 'is-active': form.coverColor === c }"
              :style="{ background: c }"
              @click="form.coverColor = c"
            >
              <el-icon v-if="form.coverColor === c"><Check /></el-icon>
            </button>
          </div>
        </el-form-item>

        <el-form-item label="赛季简介" class="sd-col-2">
          <el-input v-model="form.description" type="textarea" :rows="3" maxlength="300" show-word-limit
            placeholder="赛制、奖励、注意事项等" />
        </el-form-item>
      </div>
    </el-form>

    <template #footer>
      <div class="dialog-foot">
        <el-button @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">
          {{ isEdit ? '保存配置' : '创建赛季' }}
        </el-button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Check } from '@element-plus/icons-vue'
import { api } from '../api'
import { RANK_OPTIONS, GROUP_RULE_OPTIONS, toLocalInput } from '../constants/meta'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  season: { type: Object, default: null }, // 非 null 为编辑
})
const emit = defineEmits(['update:modelValue', 'saved'])

const COVER_COLORS = ['#7c6cff', '#4aa8ff', '#36cfa0', '#ffc24a', '#ff6b4a', '#ff7ac6', '#9b7cff']

const visible = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v),
})
const isEdit = computed(() => !!props.season)
const formRef = ref(null)
const saving = ref(false)

function defaultForm() {
  return {
    name: '', code: '', status: 'open',
    registerDeadline: '', startAt: '', endAt: '',
    rankMin: 'gold', groupRule: 'rank_band',
    groupRuleLabel: GROUP_RULE_OPTIONS[0].hint,
    minRoster: 5, maxRoster: 8, prizePool: 50000,
    coverColor: '#7c6cff', description: '',
  }
}
const form = reactive(defaultForm())

const rules = {
  name: [{ required: true, message: '请填写赛季名称', trigger: 'blur' }],
  registerDeadline: [{ required: true, message: '请配置报名截止时间', trigger: 'change' }],
  minRoster: [{ type: 'number', min: 3, message: '最少人数需 ≥ 3', trigger: 'change' }],
  maxRoster: [{ type: 'number', max: 12, message: '最多人数需 ≤ 12', trigger: 'change' }],
}

function disabledPastDate(date) {
  // 允许选择今天（不限制具体时分），仅禁用早于今天的日期
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return date.getTime() < today.getTime()
}

function onRuleChange(value) {
  const opt = GROUP_RULE_OPTIONS.find((g) => g.value === value)
  if (opt) form.groupRuleLabel = opt.hint
}

function init() {
  Object.assign(form, defaultForm())
  if (props.season) {
    const s = props.season
    Object.assign(form, {
      name: s.name || '',
      code: s.code || '',
      status: s.status || 'open',
      registerDeadline: toLocalInput(s.registerDeadline),
      startAt: toLocalInput(s.startAt),
      endAt: toLocalInput(s.endAt),
      rankMin: s.rankMin || 'gold',
      groupRule: s.groupRule || 'rank_band',
      groupRuleLabel: s.groupRuleLabel || '',
      minRoster: s.minRoster || 5,
      maxRoster: s.maxRoster || 8,
      prizePool: s.prizePool || 0,
      coverColor: s.coverColor || '#7c6cff',
      description: s.description || '',
    })
  }
}

watch(() => props.modelValue, (open) => { if (open) init() }, { immediate: true })

async function submit() {
  if (!formRef.value) return
  try {
    await formRef.value.validate()
  } catch {
    ElMessage.warning('请检查表单中标红的配置项')
    return
  }
  if (form.minRoster > form.maxRoster) {
    ElMessage.error('每队最少人数不能大于最多人数')
    return
  }
  const payload = {
    name: form.name.trim(),
    code: form.code.trim(),
    status: form.status,
    registerDeadline: form.registerDeadline,
    startAt: form.startAt || '',
    endAt: form.endAt || '',
    rankMin: form.rankMin,
    groupRule: form.groupRule,
    groupRuleLabel: form.groupRuleLabel.trim(),
    minRoster: Number(form.minRoster),
    maxRoster: Number(form.maxRoster),
    prizePool: Number(form.prizePool || 0),
    coverColor: form.coverColor,
    description: form.description.trim(),
  }
  saving.value = true
  try {
    const saved = isEdit.value
      ? await api.updateSeason(props.season.id, payload)
      : await api.createSeason(payload)
    ElMessage.success(isEdit.value ? '赛季配置已更新' : `赛季「${saved.name}」已创建，报名通道已开放`)
    emit('saved', saved)
    visible.value = false
  } catch {
    /* 全局拦截器已提示（如非运营 403） */
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.sd-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 var(--space-4); }
.sd-col-2 { grid-column: 1 / -1; }
@media (max-width: 640px) { .sd-grid { grid-template-columns: 1fr; } }
.rule-radios { display: flex; flex-wrap: wrap; gap: 8px; width: 100%; }
.rule-radios :deep(.el-radio) { margin-right: 0; }
.rule-radios :deep(.el-radio__label) { padding-left: 8px; }
.rank-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; }
.color-swatches { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.color-swatch {
  width: 34px; height: 34px; border-radius: var(--radius-sm);
  border: 2px solid transparent; cursor: pointer; color: #fff;
  display: grid; place-items: center; font-size: 16px;
  transition: transform var(--dur-fast) ease, border-color var(--dur-fast) ease;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.2);
}
.color-swatch:hover { transform: translateY(-2px); }
.color-swatch.is-active { border-color: var(--text-1); outline: 2px solid var(--brand); outline-offset: 2px; }
.dialog-foot { display: flex; justify-content: flex-end; gap: var(--space-3); }
</style>
