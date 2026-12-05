<template>
  <div class="page entry-page">
    <div class="page-head">
      <div>
        <h2 class="page-title">
          <el-icon class="title-ico"><EditPen /></el-icon>
          核对录入
          <el-tag size="small" :type="roleTagType" effect="plain">{{ store.roleMeta.label }} · {{ store.roleMeta.user }}</el-tag>
        </h2>
        <div class="page-sub">
          双击单元格核对品种 / 面积 / 株数；按住鼠标拖选一片单元格可批量填值；从 Excel 复制区域后在选中格上按
          <kbd>Ctrl</kbd>+<kbd>V</kbd> 粘贴，系统自动校验
        </div>
      </div>
      <div class="toolbar">
        <el-tooltip v-if="!store.canEdit" content="切换到「测绘员」角色后可编辑与提交" placement="bottom">
          <el-button type="primary" disabled>
            <el-icon><Promotion /></el-icon> 统一提交（{{ store.stagedCount }} 行暂存）
          </el-button>
        </el-tooltip>
        <template v-else>
          <el-button @click="onClearStaged" :disabled="!store.stagedCount">
            <el-icon><Delete /></el-icon> 清空暂存
          </el-button>
          <el-button type="primary" :loading="submitting" @click="doSubmit" :disabled="!store.stagedCount">
            <el-icon><Promotion /></el-icon>
            统一提交（{{ store.stagedCount }} 行暂存）
          </el-button>
        </template>
      </div>
    </div>

    <div class="panel filter-bar">
      <el-input
        v-model="filters.kw"
        placeholder="搜索地块编号 / 村 / 作业组"
        clearable
        size="small"
        class="f-kw"
        :prefix-icon="Search"
      />
      <el-select v-model="filters.district" placeholder="全部片区" clearable size="small" class="f-sel">
        <el-option v-for="d in DISTRICTS" :key="d" :label="d" :value="d" />
      </el-select>
      <el-select v-model="filters.variety" placeholder="全部品种" clearable size="small" class="f-sel-wide">
        <el-option v-for="v in VARIETY_REGISTRY" :key="v.code" :label="`${v.code} ${v.name}`" :value="v.code" />
        <el-option label="未在册 / 异常代码" value="__invalid__" />
      </el-select>
      <el-select v-model="filters.state" placeholder="全部状态" clearable size="small" class="f-sel">
        <el-option label="待核对" value="pending" />
        <el-option label="已暂存" value="checking" />
        <el-option label="待审核" value="submitted" />
        <el-option label="已锁定" value="locked" />
      </el-select>
      <el-checkbox-group v-model="quickFilters" size="small" class="f-checks">
        <el-checkbox-button value="invalid">仅看异常</el-checkbox-button>
        <el-checkbox-button value="staged">仅看暂存</el-checkbox-button>
        <el-checkbox-button value="spot">主管已抽查</el-checkbox-button>
      </el-checkbox-group>
      <div class="spacer" />
      <div class="result-count">
        共 <b class="mono text-primary">{{ rows.length.toLocaleString() }}</b> /
        {{ store.plots.length.toLocaleString() }} 行
        <span v-if="invalidInView" class="text-danger">· 异常 {{ invalidInView }} 行</span>
      </div>
    </div>

    <div v-if="!store.canEdit" class="role-notice">
      <el-icon><InfoFilled /></el-icon>
      当前为「{{ store.roleMeta.label }}」视角，网格只读。主管可点击「批注 / 星标」进行抽查；审核员请到「提交记录」确认批次。
      <el-button link type="primary" size="small" @click="store.setRole('surveyor')">切换为测绘员去核对 →</el-button>
    </div>

    <PlotGrid ref="gridRef" :rows="rows" :editable="true" :filter-key="filterKey" />

    <SubmissionDetailDialog v-model="resultVisible" :record="lastRecord" @locate="locateFailed" />
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import { usePlatform } from '@/store/platform.js'
import { DISTRICTS } from '@/utils/data.js'
import { VARIETY_REGISTRY } from '@/utils/validation.js'
import PlotGrid from '@/components/PlotGrid.vue'
import SubmissionDetailDialog from '@/components/SubmissionDetailDialog.vue'

const route = useRoute()
const store = usePlatform()
const gridRef = ref(null)

const filters = reactive({ kw: '', district: '', variety: '', state: '' })
const quickFilters = ref([])

const submitting = ref(false)
const resultVisible = ref(false)
const lastRecord = ref(null)

const roleTagType = computed(() => ({ surveyor: 'success', supervisor: 'warning', auditor: 'primary' }[store.role]))

const rows = computed(() => {
  store.tick
  const kw = filters.kw.trim().toLowerCase()
  const onlyInvalid = quickFilters.value.includes('invalid')
  const onlyStaged = quickFilters.value.includes('staged')
  const onlySpot = quickFilters.value.includes('spot')
  return store.plots.filter((p) => {
    if (filters.district && p.district !== filters.district) return false
    if (filters.variety) {
      const code = String(store.effective(p).variety ?? '')
      if (filters.variety === '__invalid__') {
        if (VARIETY_REGISTRY.some((v) => v.code === code)) return false
      } else if (code !== filters.variety) return false
    }
    if (filters.state && store.rowState(p) !== filters.state) return false
    if (onlyInvalid && store.errorsOf(p).length === 0) return false
    if (onlyStaged && !store.staged[p.id]) return false
    if (onlySpot && !store.comments[p.id]?.spotChecked) return false
    if (kw) {
      const hay = `${p.plotNo} ${p.village} ${p.team} ${p.district}`.toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })
})

const invalidInView = computed(() => {
  store.tick
  return rows.value.reduce((n, p) => n + (store.errorsOf(p).length ? 1 : 0), 0)
})

const filterKey = computed(() =>
  JSON.stringify([
    filters.kw.trim(),
    filters.district,
    filters.variety,
    filters.state,
    [...quickFilters.value].sort().join(',')
  ])
)

async function onClearStaged() {
  try {
    await ElMessageBox.confirm(
      `确定清空全部 ${store.stagedCount} 行本地暂存改动吗？此操作不可撤销（已提交的批次不受影响）。`,
      '清空暂存',
      { type: 'warning', confirmButtonText: '清空', cancelButtonText: '取消' }
    )
    store.clearAllStaged()
    ElMessage.success('已清空本地暂存')
  } catch {
    /* 取消 */
  }
}

async function doSubmit() {
  if (!store.stagedCount) return
  try {
    await ElMessageBox.confirm(
      `本次将把 ${store.stagedCount} 行暂存改动组装为一次提交，系统逐行校验品种代码、面积正数与株面比。不合规的行将保留在暂存区。`,
      '统一提交核对结果',
      { type: 'info', confirmButtonText: '组装并提交', cancelButtonText: '再检查一下' }
    )
  } catch {
    return
  }
  submitting.value = true
  await new Promise((r) => setTimeout(r, 650))
  const record = store.submitStaged()
  submitting.value = false
  if (!record) return
  lastRecord.value = record
  resultVisible.value = true
}

function locateFailed(pid) {
  resultVisible.value = false
  quickFilters.value = ['invalid', 'staged']
  filters.state = ''
  filters.kw = ''
  filters.district = ''
  filters.variety = ''
  nextTick(() => {
    if (pid) gridRef.value?.scrollToPlot(pid)
    else {
      const first = lastRecord.value?.failed?.[0]?.plotId
      if (first) gridRef.value?.scrollToPlot(first)
    }
  })
}

function applyRouteFocus() {
  if (route.query.quick === 'staged' && !quickFilters.value.includes('staged')) {
    quickFilters.value = ['staged']
  }
  const pid = route.query.plot || store.focusPlotId
  if (pid) {
    nextTick(() => {
      if (!gridRef.value?.scrollToPlot(String(pid))) {
        requestAnimationFrame(() => gridRef.value?.scrollToPlot(String(pid)))
      }
    })
  }
}

onMounted(applyRouteFocus)
watch(
  () => route.query.plot,
  () => applyRouteFocus()
)
</script>

<style scoped>
.entry-page {
  height: 100%;
}
.title-ico {
  font-size: 20px;
  color: var(--yc-primary);
}
.filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  flex-wrap: wrap;
  flex: none;
}
.f-kw {
  width: 210px;
}
.f-sel {
  width: 132px;
}
.f-sel-wide {
  width: 178px;
}
.f-checks {
  display: flex;
  align-items: center;
}
.f-checks :deep(.el-checkbox-button__inner) {
  padding: 6px 12px;
}
.result-count {
  font-size: 12.5px;
  color: var(--yc-text-2);
  white-space: nowrap;
}
.result-count b {
  font-size: 14px;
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
kbd {
  background: #fff;
  border: 1px solid var(--yc-border);
  border-bottom-width: 2px;
  border-radius: 4px;
  padding: 0 5px;
  font-size: 11px;
  font-family: inherit;
}
</style>
