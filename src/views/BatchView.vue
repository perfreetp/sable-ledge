<template>
  <div class="page batch-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">
          <el-icon class="title-ico"><Operation /></el-icon>
          批量修订
        </h2>
        <div class="page-sub">
          按片区 / 品种 / 状态 / 异常条件圈定范围，批量设置或按系数调整品种、面积、株数；修订结果先进入本地暂存，再到「核对录入」统一提交
        </div>
      </div>
      <div class="toolbar">
        <el-button @click="router.push('/entry?quick=staged')">
          <el-icon><EditPen /></el-icon> 去核对页检查暂存
        </el-button>
        <el-button type="primary" @click="router.push('/entry')">
          <el-icon><Promotion /></el-icon> 前往提交
        </el-button>
      </div>
    </div>

    <div v-if="!store.canEdit" class="role-notice">
      <el-icon><InfoFilled /></el-icon>
      当前为「{{ store.roleMeta.label }}」视角，批量修订仅测绘员可执行。
      <el-button link type="primary" size="small" @click="store.setRole('surveyor')">切换为测绘员 →</el-button>
    </div>

    <div class="batch-layout">
      <!-- 左侧: 修订规则 -->
      <div class="panel form-panel">
        <div class="panel-title"><el-icon><Filter /></el-icon> 第一步：圈定修订范围</div>
        <el-form label-position="top" class="batch-form">
          <div class="form-grid">
            <el-form-item label="片区（可多选，不选为全部）">
              <el-select v-model="scope.districts" multiple collapse-tags collapse-tags-tooltip placeholder="全部片区"
                size="small" class="full">
                <el-option v-for="d in DISTRICTS" :key="d" :label="d" :value="d" />
              </el-select>
            </el-form-item>
            <el-form-item label="品种代码">
              <el-select v-model="scope.variety" clearable placeholder="全部品种" size="small" class="full">
                <el-option v-for="v in VARIETY_REGISTRY" :key="v.code" :label="`${v.code} ${v.name}`" :value="v.code" />
                <el-option label="未在册 / 异常代码" value="__invalid__" />
              </el-select>
            </el-form-item>
            <el-form-item label="流程状态">
              <el-select v-model="scope.state" clearable placeholder="全部状态" size="small" class="full">
                <el-option label="待核对" value="pending" />
                <el-option label="已暂存" value="checking" />
                <el-option label="待审核" value="submitted" />
                <el-option label="已锁定（自动跳过）" value="locked" />
              </el-select>
            </el-form-item>
            <el-form-item label="关键字">
              <el-input v-model="scope.kw" placeholder="编号 / 村 / 作业组" size="small" clearable />
            </el-form-item>
          </div>
          <el-checkbox v-model="scope.onlyInvalid">仅圈定当前校验异常的行</el-checkbox>

          <div class="scope-summary">
            命中范围 <b class="mono text-primary">{{ targetRows.length.toLocaleString() }}</b> 行，
            其中已锁定 <b class="mono">{{ lockedInScope }}</b> 行（应用时跳过），
            当前异常 <b class="mono text-danger">{{ invalidInScope }}</b> 行
          </div>

          <div class="panel-title mt"><el-icon><Edit /></el-icon> 第二步：设置修订规则</div>
          <el-radio-group v-model="rule.field" size="small" class="field-radio">
            <el-radio-button value="variety">品种代码</el-radio-button>
            <el-radio-button value="area">核对面积(亩)</el-radio-button>
            <el-radio-button value="trees">核对株数(株)</el-radio-button>
          </el-radio-group>

          <el-radio-group v-model="rule.mode" size="small" class="mode-radio">
            <el-radio value="fixed">设置为固定值</el-radio>
            <el-radio value="factor" :disabled="rule.field === 'variety'">按系数调整（原值 × k）</el-radio>
          </el-radio-group>

          <div class="rule-input">
            <el-select
              v-if="rule.field === 'variety' && rule.mode === 'fixed'"
              v-model="rule.varietyValue"
              filterable
              allow-create
              default-first-option
              placeholder="选择在册品种或输入代码"
              size="default"
              class="full"
            >
              <el-option v-for="v in VARIETY_REGISTRY" :key="v.code" :label="`${v.code} · ${v.name}`" :value="v.code" />
            </el-select>
            <el-input-number
              v-else-if="rule.mode === 'fixed'"
              v-model="rule.numberValue"
              :min="rule.field === 'area' ? 0.1 : 0"
              :step="rule.field === 'area' ? 0.1 : 1"
              :precision="rule.field === 'area' ? 2 : 0"
              controls-position="right"
              class="full"
              :placeholder="rule.field === 'area' ? '如 12.5' : '如 96'"
            />
            <el-input-number
              v-else
              v-model="rule.factor"
              :min="0.1"
              :max="5"
              :step="0.1"
              :precision="2"
              controls-position="right"
              class="full"
            />
            <div class="rule-hint">
              <template v-if="rule.field === 'variety'">将把范围内所有行的品种代码替换为「{{ rule.varietyValue || '—' }}」，不在册将标红</template>
              <template v-else-if="rule.mode === 'fixed'">将把{{ fieldLabel }}统一设置为 {{ rule.numberValue ?? '—' }}</template>
              <template v-else>将把每行{{ fieldLabel }}按原有效值乘以 {{ rule.factor }} 后四舍五入（面积保留 1 位小数，株数取整）</template>
            </div>
          </div>

          <div class="preview-box" :class="preview.badAfter ? 'preview-warn' : 'preview-ok'">
            <div class="preview-title"><el-icon><DataAnalysis /></el-icon> 修订后校验预览</div>
            <div v-if="!ruleReady" class="text-muted">请完整设置修订值</div>
            <template v-else>
              <div>可写入 <b class="mono">{{ preview.writable }}</b> 行（锁定行跳过 {{ preview.lockedSkip }} 行，无法解析原值跳过 {{ preview.unparseable }} 行）</div>
              <div>修订前异常 <b class="mono text-danger">{{ preview.badBefore }}</b> 行 → 修订后预计异常
                <b class="mono" :class="preview.badAfter ? 'text-danger' : 'text-primary'">{{ preview.badAfter }}</b> 行</div>
              <div v-if="preview.sampleReasons.length" class="preview-reasons">
                主要风险：
                <el-tag v-for="(r, i) in preview.sampleReasons" :key="i" size="small" type="danger" effect="plain" class="reason-tag">{{ r }}</el-tag>
              </div>
            </template>
          </div>

          <el-button
            type="primary"
            size="large"
            class="apply-btn"
            :disabled="!store.canEdit || !ruleReady || !preview.writable"
            :loading="applying"
            @click="applyBatch"
          >
            <el-icon><Check /></el-icon>
            应用到本地暂存（{{ preview.writable }} 行）
          </el-button>
        </el-form>
      </div>

      <!-- 右侧: 暂存队列 + 规则 -->
      <div class="right-col">
        <div class="panel queue-panel">
          <div class="panel-title">
            <el-icon><Box /></el-icon> 本地暂存队列
            <el-tag size="small" type="warning" class="queue-count">{{ stagedRows.length }} 行</el-tag>
            <el-button v-if="stagedRows.length && store.canEdit" link type="danger" size="small" @click="clearStaged">
              全部清空
            </el-button>
          </div>
          <el-table :data="stagedRows.slice(0, 100)" size="small" border max-height="380">
            <el-table-column prop="plot.plotNo" label="地块编号" width="160">
              <template #default="{ row }"><span class="mono strong">{{ row.plot.plotNo }}</span></template>
            </el-table-column>
            <el-table-column label="暂存改动" min-width="180">
              <template #default="{ row }">
                <div v-for="(v, f) in row.patch" :key="f" class="patch-line">
                  <el-tag size="small" effect="plain">{{ fieldName(f) }}</el-tag>
                  <span class="mono">{{ v === '' ? '（空）' : v }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="校验" width="80">
              <template #default="{ row }">
                <el-tag v-if="row.errors.length" size="small" type="danger">{{ row.errors.length }} 项</el-tag>
                <el-tag v-else size="small" type="success">通过</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="70">
              <template #default="{ row }">
                <el-button type="danger" link size="small" @click="removeOne(row.plot.id)">撤销</el-button>
              </template>
            </el-table-column>
          </el-table>
          <div v-if="stagedRows.length > 100" class="queue-more">仅预览前 100 行，完整队列请在「核对录入 → 仅看暂存」中查看</div>
          <el-empty v-if="!stagedRows.length" description="暂无暂存改动" :image-size="70" />
        </div>

        <div class="panel rule-panel">
          <div class="panel-title"><el-icon><Reading /></el-icon> 校验与提交流程</div>
          <ol class="rule-list">
            <li>所有批量修订只写入<b>本地暂存</b>，不直接改动台账。</li>
            <li>提交时逐行校验：品种在册、面积为正、株数/面积 ∈ [0.5, 3]。</li>
            <li>合规行组装为一次提交；不合规行留在暂存区，标红并附原因，修正后可重试。</li>
            <li>审核员在「提交记录」确认后，整批地块锁定不可再改。</li>
          </ol>
          <el-button type="primary" plain class="full-btn" @click="router.push('/submissions')">
            查看提交记录
          </el-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePlatform } from '@/store/platform.js'
import { DISTRICTS } from '@/utils/data.js'
import { toNumber, validateTriple, normalizeVarietyCode, VARIETY_REGISTRY } from '@/utils/validation.js'

const router = useRouter()
const store = usePlatform()
const applying = ref(false)

const scope = reactive({ districts: [], variety: '', state: '', kw: '', onlyInvalid: false })
const rule = reactive({
  field: 'variety',
  mode: 'fixed',
  varietyValue: 'CL-04',
  numberValue: 12,
  factor: 1.1
})

const FIELD_LABEL = { variety: '品种代码', area: '核对面积(亩)', trees: '核对株数(株)' }
const fieldLabel = computed(() => FIELD_LABEL[rule.field])
function fieldName(f) {
  return { variety: '品种代码', area: '面积', trees: '株数' }[f] || f
}

const targetRows = computed(() => {
  store.tick
  const kw = scope.kw.trim().toLowerCase()
  return store.plots.filter((p) => {
    if (scope.districts.length && !scope.districts.includes(p.district)) return false
    if (scope.variety) {
      const code = String(store.effective(p).variety ?? '')
      if (scope.variety === '__invalid__') {
        if (VARIETY_REGISTRY.some((v) => v.code === code)) return false
      } else if (code !== scope.variety) return false
    }
    if (scope.state && store.rowState(p) !== scope.state) return false
    if (scope.onlyInvalid && store.errorsOf(p).length === 0) return false
    if (kw && !`${p.plotNo} ${p.village} ${p.team} ${p.district}`.toLowerCase().includes(kw)) return false
    return true
  })
})

const lockedInScope = computed(() => targetRows.value.filter((p) => store.isLocked(p)).length)
const invalidInScope = computed(() => targetRows.value.reduce((n, p) => n + (store.errorsOf(p).length ? 1 : 0), 0))

const ruleReady = computed(() => {
  if (rule.field === 'variety') return rule.mode === 'fixed' && !!String(rule.varietyValue || '').trim()
  if (rule.mode === 'fixed') return rule.numberValue !== null && rule.numberValue !== undefined
  return rule.factor !== null && rule.factor !== undefined && rule.factor > 0
})

/** 计算每行修订后的写入值 (字符串, 与网格暂存口径一致) */
function buildPatches() {
  const patchByPid = {}
  let lockedSkip = 0
  let unparseable = 0
  for (const p of targetRows.value) {
    if (store.isLocked(p)) {
      lockedSkip++
      continue
    }
    const cur = store.effective(p)
    let val
    if (rule.field === 'variety') {
      val = normalizeVarietyCode(rule.varietyValue)
    } else if (rule.mode === 'fixed') {
      val = String(rule.numberValue)
    } else {
      const base = toNumber(cur[rule.field])
      if (base === null) {
        unparseable++
        continue
      }
      const k = rule.factor
      const raw = base * k
      val = rule.field === 'area' ? String(Math.round(raw * 10) / 10) : String(Math.round(raw))
    }
    patchByPid[p.id] = { [rule.field]: val }
  }
  return { patchByPid, lockedSkip, unparseable }
}

const preview = computed(() => {
  store.tick
  if (!ruleReady.value) return { writable: 0, lockedSkip: 0, unparseable: 0, badBefore: 0, badAfter: 0, sampleReasons: [] }
  const { patchByPid, lockedSkip, unparseable } = buildPatches()
  let badBefore = 0
  let badAfter = 0
  const reasonCount = new Map()
  for (const p of targetRows.value) {
    if (store.isLocked(p)) continue
    const before = store.errorsOf(p)
    if (before.length) badBefore++
    const patch = patchByPid[p.id]
    if (!patch) continue
    const projected = { ...store.effective(p), ...patch }
    const errs = validateTriple(projected)
    if (errs.length) {
      badAfter++
      for (const e of errs) reasonCount.set(e.message, (reasonCount.get(e.message) || 0) + 1)
    }
  }
  const sampleReasons = [...reasonCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([msg, n]) => `${msg}（${n} 行）`)
  return {
    writable: Object.keys(patchByPid).length,
    lockedSkip,
    unparseable,
    badBefore,
    badAfter,
    sampleReasons
  }
})

function applyBatch() {
  if (!store.canEdit) {
    ElMessage.warning('请切换到测绘员角色')
    return
  }
  const { patchByPid } = buildPatches()
  const n = Object.keys(patchByPid).length
  if (!n) {
    ElMessage.warning('没有可写入的行')
    return
  }
  applying.value = true
  setTimeout(() => {
    const touched = store.applyPastePatch(patchByPid)
    applying.value = false
    const bad = preview.value.badAfter
    ElMessage.success(
      `已将 ${touched} 行批量修订写入本地暂存` + (bad ? `；修订后仍有 ${bad} 行校验不合规，请在核对页修正` : '，校验预览全部通过')
    )
  }, 250)
}

const stagedRows = computed(() => {
  store.tick
  return Object.keys(store.staged)
    .map((pid) => ({ plot: store.plotById.get(pid), patch: store.staged[pid], errors: [] }))
    .filter((r) => r.plot)
    .map((r) => ({ ...r, errors: store.errorsOf(r.plot) }))
    .sort((a, b) => a.plot.plotNo.localeCompare(b.plot.plotNo))
})

function removeOne(pid) {
  store.discardStaged(pid)
  ElMessage.success('已撤销该行暂存改动')
}

async function clearStaged() {
  try {
    await ElMessageBox.confirm(`确定清空全部 ${stagedRows.value.length} 行暂存改动？`, '清空暂存', {
      type: 'warning',
      confirmButtonText: '清空',
      cancelButtonText: '取消'
    })
    store.clearAllStaged()
  } catch {
    /* cancel */
  }
}
</script>

<style scoped>
.batch-page {
  height: 100%;
  overflow-y: auto;
}
.title-ico {
  font-size: 20px;
  color: var(--yc-primary);
}
.role-notice {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  background: var(--yc-warning-soft);
  border: 1px solid #f0d9a8;
  border-radius: 8px;
  color: var(--yc-warning);
  font-size: 12.5px;
}
.role-notice .el-button {
  margin-left: auto;
}
.batch-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(380px, 1fr);
  gap: 12px;
  align-items: start;
}
.panel {
  padding: 16px 18px;
}
.panel-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 15px;
  font-weight: 700;
  color: var(--yc-primary-dark);
  margin-bottom: 14px;
}
.panel-title.mt {
  margin-top: 20px;
}
.queue-count {
  margin-left: 4px;
}
.queue-panel .el-button {
  margin-left: auto;
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 14px;
}
.full {
  width: 100%;
}
.scope-summary {
  margin-top: 6px;
  padding: 9px 12px;
  background: var(--yc-primary-soft);
  border-radius: 8px;
  font-size: 12.5px;
  color: var(--yc-text-2);
  line-height: 1.7;
}
.scope-summary b {
  font-size: 14px;
}
.field-radio {
  margin-bottom: 12px;
}
.mode-radio {
  margin-bottom: 12px;
}
.rule-input {
  margin: 4px 0 12px;
}
.rule-hint {
  margin-top: 7px;
  font-size: 12px;
  color: var(--yc-text-2);
  line-height: 1.6;
}
.preview-box {
  border-radius: 8px;
  padding: 11px 14px;
  font-size: 12.5px;
  line-height: 1.9;
  margin-bottom: 14px;
}
.preview-ok {
  background: #eef8f1;
  border: 1px solid #bfe3cd;
  color: #236b43;
}
.preview-warn {
  background: var(--yc-danger-soft);
  border: 1px solid #f0c4c4;
  color: #a53030;
}
.preview-title {
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}
.preview-reasons {
  margin-top: 4px;
}
.reason-tag {
  margin: 2px 4px 2px 0;
}
.apply-btn {
  width: 100%;
}
.right-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.queue-more {
  padding: 8px 4px 2px;
  font-size: 12px;
  color: var(--yc-text-2);
  text-align: center;
}
.patch-line {
  display: flex;
  align-items: center;
  gap: 6px;
  line-height: 1.9;
}
.strong {
  font-weight: 700;
}
.rule-panel {
  font-size: 12.5px;
  color: var(--yc-text-2);
}
.rule-list {
  margin: 0 0 12px;
  padding-left: 20px;
  line-height: 2;
}
.rule-list b {
  color: var(--yc-primary-dark);
}
.full-btn {
  width: 100%;
}
@media (max-width: 1100px) {
  .batch-layout {
    grid-template-columns: 1fr;
  }
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
